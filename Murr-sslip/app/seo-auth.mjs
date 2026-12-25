// Server-side Google Search Console authentication. Never accept endpoints,
// scopes or callback addresses from the downloaded credentials file.
import {createHash,createPrivateKey,randomBytes,sign} from 'node:crypto';

const scope='https://www.googleapis.com/auth/webmasters.readonly';
const tokenUrl='https://oauth2.googleapis.com/token';
const redirect='https://murr.ac/admin/seo/google/callback';
const ttl=10*60*1000,maxFlows=16;
const secret=s=>typeof s==='string'&&s.length>0&&s.length<=8192&&/^[!-~]+$/.test(s);
const auth=msg=>Object.assign(new Error(msg),{code:'AUTH'});
const badKey=()=>new Error('Проверьте файл ключа сервисного аккаунта Google.');
const badWeb=()=>new Error('Нужен JSON веб-клиента Google с адресом возврата '+redirect);
const badState=()=>auth('Срок подключения истёк или изменилась сессия. Начните подключение заново.');
const webCredentials=c=>secret(c?.client_id)&&/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(c.client_id)&&secret(c.client_secret);

function parse(value){
 if(typeof value==='string'&&value.length<=32768){
  try{return JSON.parse(value)}catch{}
 }
 return null;
}

function serviceKey(c){
 if(typeof c?.client_email!=='string'||c.client_email.length>254||
    !/^[a-z0-9._+-]+@[a-z0-9.-]+\.gserviceaccount\.com$/i.test(c.client_email)||
    typeof c.private_key!=='string'||c.private_key.length>16384||
    !/^-----BEGIN PRIVATE KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PRIVATE KEY-----$/.test(c.private_key.trim()))throw badKey();
 try{
  const key=createPrivateKey(c.private_key);
  if(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails?.modulusLength>=2048)return key;
 }catch{}
 throw badKey();
}

export function parseService(value){
 const c=parse(value);
 if(c?.type!=='service_account')throw badKey();
 serviceKey(c);
 return {client_email:c.client_email,private_key:c.private_key};
}

const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function assertion(c){
 const key=serviceKey(c),iat=Math.floor(Date.now()/1000);
 const header=encode({alg:'RS256',typ:'JWT'});
 const claims=encode({iss:c.client_email,scope,aud:tokenUrl,iat,exp:iat+3600});
 const payload=header+'.'+claims;
 try{return payload+'.'+sign('RSA-SHA256',Buffer.from(payload),key).toString('base64url')}
 catch{throw badKey()}
}

// Only static errors leave the token exchange. Avoid response bodies,
// provider-controlled error descriptions, and original exception causes.
async function exchange(fields,fetchImpl){
 const signal=AbortSignal.timeout(12000);
 let response,data;
 try{
  response=await fetchImpl(tokenUrl,{method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString()});
 }catch{
  throw Error(signal.aborted?'Google не ответил вовремя. Повторите попытку позже.':'Не удалось подключиться к сервису авторизации Google.');
 }
 try{data=await response.json()}catch{}
 if(response?.status===401||response?.status===403||
    ['access_denied','invalid_client','unauthorized_client','invalid_grant','invalid_scope','org_internal','admin_policy_enforced'].includes(data?.error))
  throw auth('Google отклонил авторизацию. Проверьте доступ и подключите Search Console заново.');
 if(!response?.ok||data?.error||!secret(data?.access_token))
  throw Error('Google не выдал токен доступа. Повторите попытку позже.');
 if(data.scope!==undefined&&data.scope!==scope)
  throw auth('Google выдал другой набор разрешений. Подключите только чтение Search Console.');
 return data;
}

export async function googleAccess(credentials,fetchImpl=fetch){
 let fields;
 if(credentials?.private_key!==undefined){
  fields={grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion(credentials)};
 }else{
  if(!webCredentials(credentials)||!secret(credentials.refresh_token))throw badWeb();
  const {client_id,client_secret,refresh_token}=credentials;
  fields={grant_type:'refresh_token',client_id,client_secret,refresh_token};
 }
 return (await exchange(fields,fetchImpl)).access_token;
}

// Use a single instance per server. A restart intentionally cancels any
// unfinished sign-in. Credentials stay in memory pending the owner's return.
export function googleFlow(fetchImpl=fetch){
 const pending=new Map();
 function discard(state){
  const entry=pending.get(state);
  if(entry){clearTimeout(entry.timer);pending.delete(state)}
 }
 function begin(value,sessionKey){
  if(!secret(sessionKey))throw badState();
  const client=parse(value)?.web;
  if(!webCredentials(client)||(client.redirect_uris!==undefined&&
     (!Array.isArray(client.redirect_uris)||!client.redirect_uris.includes(redirect))))throw badWeb();
  const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  const {client_id,client_secret}=client;
  if(pending.size>=maxFlows)discard(pending.keys().next().value);
  const timer=setTimeout(()=>discard(state),ttl);
  timer.unref();
  pending.set(state,{sessionKey,client_id,client_secret,verifier,expires:Date.now()+ttl,timer});
  const args=new URLSearchParams({client_id,redirect_uri:redirect,response_type:'code',scope,
   access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});
  return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+args};
 }
 async function finish({code,state}={},sessionKey){
  const entry=pending.get(state);
  if(!entry||entry.sessionKey!==sessionKey)throw badState();
  discard(state); // Consume before the first await to prevent replay.
  if(entry.expires<=Date.now())throw badState();
  if(!secret(code))throw auth('Google не подтвердил согласие на подключение Search Console.');
  const {client_id,client_secret,verifier}=entry;
  const data=await exchange({grant_type:'authorization_code',code,code_verifier:verifier,
   client_id,client_secret,redirect_uri:redirect},fetchImpl);
  if(!secret(data.refresh_token))throw auth('Google не выдал доступ для фонового обновления. Подключите Search Console заново.');
  return {client_id,client_secret,refresh_token:data.refresh_token};
 }
 return {begin,finish};
}
