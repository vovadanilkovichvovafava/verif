// Browser notifications (Web Push): message encryption by RFC 8291 and the sender's signature by RFC 8292.
// Only node:crypto is used. A push service of the browser vendor carries the message and cannot read it.
import {createCipheriv,createECDH,createPrivateKey,generateKeyPairSync,hkdfSync,randomBytes,sign} from 'node:crypto';

const b64=value=>Buffer.from(value).toString('base64url');
const derive=(key,salt,info,size)=>Buffer.from(hkdfSync('sha256',key,salt,info,size));

// A subscription names the address the server will call, so only the browser vendors' own services are accepted.
const SERVICES=/^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;
export function trusted(address,local=false){
  let url;try{url=new URL(address)}catch{return false}
  if(url.username||url.password||address.length>1000)return false;
  if(local&&url.protocol==='http:'&&url.hostname==='127.0.0.1')return true;
  return url.protocol==='https:'&&!url.port&&SERVICES.test(url.hostname);
}
// The browser's public key is a point on the curve and its secret is 16 bytes. Anything else would only fail later.
export function sound({p256dh,auth}){
  try{
    const point=Buffer.from(String(p256dh),'base64url');
    if(point.length!==65||point[0]!==4||Buffer.from(String(auth),'base64url').length!==16)return false;
    const probe=createECDH('prime256v1');probe.generateKeys();probe.computeSecret(point);
    return true;
  }catch{return false}
}

// The shop's own key pair, kept as JSON. The browser remembers the public half, so the pair must never change.
export const newKeys=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'});
export const publicKey=jwk=>b64(Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]));

// fixed holds the salt and the one-time key, for the published test vector only.
export function encrypt(text,{p256dh,auth},fixed=null){
  const browser=Buffer.from(p256dh,'base64url'),once=createECDH('prime256v1');
  if(fixed)once.setPrivateKey(Buffer.from(fixed.key,'base64url'));else once.generateKeys();
  const mine=once.getPublicKey(),salt=fixed?Buffer.from(fixed.salt,'base64url'):randomBytes(16);
  const secret=derive(once.computeSecret(browser),Buffer.from(auth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),browser,mine]),32);
  const cipher=createCipheriv('aes-128-gcm',derive(secret,salt,'Content-Encoding: aes128gcm\0',16),derive(secret,salt,'Content-Encoding: nonce\0',12));
  const head=Buffer.alloc(5);head.writeUInt32BE(4096,0);head[4]=mine.length;
  return Buffer.concat([salt,head,mine,cipher.update(Buffer.concat([Buffer.from(text),Buffer.from([2])])),cipher.final(),cipher.getAuthTag()]);
}
function signature(endpoint,jwk,contact){
  const body=b64(JSON.stringify({typ:'JWT',alg:'ES256'}))+'.'+b64(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+12*3600,sub:contact}));
  return body+'.'+b64(sign('sha256',Buffer.from(body),{key:createPrivateKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'}));
}
// Returns the push service's status. 404 and 410 mean the subscription no longer exists.
export async function deliver(sub,message,jwk,contact){
  const res=await fetch(sub.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:encrypt(JSON.stringify(message),sub),
    headers:{authorization:'vapid t='+signature(sub.endpoint,jwk,contact)+', k='+publicKey(jwk),'content-encoding':'aes128gcm',
      'content-type':'application/octet-stream',ttl:'259200',urgency:'high'}});
  await res.body?.cancel().catch(()=>{});
  return res.status;
}
