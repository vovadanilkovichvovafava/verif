// Isolated contract checks. The key pair is ephemeral and the token endpoint
// is a local stub for every exchange.
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,verify} from 'node:crypto';
import {parseService,googleAccess,googleFlow} from '../app/seo-auth.mjs';

const scope='https://www.googleapis.com/auth/webmasters.readonly';
const redirect='https://murr.ac/admin/seo/google/callback';
const endpoint='https://oauth2.googleapis.com/token';
const web={client_id:'123-abc.apps.googleusercontent.com',client_secret:'private-fixture',redirect_uris:[redirect],
 auth_uri:'https://example.invalid/',token_uri:'https://example.invalid/'};
const input=JSON.stringify({web}),session='owner-session',code='fixture-code';
const refresh={client_id:web.client_id,client_secret:web.client_secret,refresh_token:'fixture-refresh'};
const access_token='fixture-access';
const denied=e=>e.code==='AUTH'&&!e.cause&&!/private-fixture|fixture-|PRIVATE KEY/.test(e.stack);
const failure=e=>!e.code&&!e.cause&&!/private-fixture|fixture-|PRIVATE KEY/.test(e.stack);
const good=async data=>({ok:true,status:200,json:async()=>data});
let recorded=[];
const mock=async(url,init)=>{
 recorded.push({url,init,form:Object.fromEntries(new URLSearchParams(init.body))});
 return good({access_token,refresh_token:refresh.refresh_token,scope,ignored:true});
};
const request=()=>{
 const {url,init,form}=recorded.at(-1);
 assert.equal(url,endpoint);
 assert.equal(init.redirect,'error');
 assert.equal(init.method,'POST');
 assert.equal(init.headers['Content-Type'],'application/x-www-form-urlencoded');
 assert(init.signal instanceof AbortSignal);
 return form;
};
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const svc={type:'service_account',client_email:'test@unit-test.iam.gserviceaccount.com',
 private_key:privateKey.export({format:'pem',type:'pkcs8'}),token_uri:web.token_uri,project_id:'ignored'};
const saved=parseService(JSON.stringify(svc));
assert.deepEqual(saved,{client_email:svc.client_email,private_key:svc.private_key});
for(const invalid of ['private-fixture',input,'null',JSON.stringify({...svc,type:'installed'}),
 JSON.stringify({...svc,client_email:'test@example.com'}),JSON.stringify({...svc,private_key:'private-fixture'})])
 assert.throws(()=>parseService(invalid),failure);
assert.equal(await googleAccess(saved,mock),access_token);
const jwt=request();
assert.deepEqual(Object.keys(jwt).sort(),['assertion','grant_type']);
assert.equal(jwt.grant_type,'urn:ietf:params:oauth:grant-type:jwt-bearer');
const [h,p,sig]=jwt.assertion.split('.');
const decode=s=>JSON.parse(Buffer.from(s,'base64url'));
assert.deepEqual(decode(h),{alg:'RS256',typ:'JWT'});
assert(verify('RSA-SHA256',Buffer.from(h+'.'+p),publicKey,Buffer.from(sig,'base64url')));
const claims=decode(p);
assert(Math.abs(claims.iat-Math.floor(Date.now()/1000))<30);
assert.deepEqual(claims,{iss:svc.client_email,scope,aud:endpoint,iat:claims.iat,exp:claims.iat+3600});
assert.equal(await googleAccess({...refresh,token_uri:web.token_uri},mock),access_token);
assert.deepEqual(request(),{...refresh,grant_type:'refresh_token'});

const flow=googleFlow(mock);
for(const invalid of ['null',JSON.stringify(web),JSON.stringify({web:{...web,redirect_uris:['https://example.invalid']}}),'{'])
 assert.throws(()=>flow.begin(invalid,session),failure);
assert.throws(()=>flow.begin(input,''),denied);
const begin=(flowInstance=flow)=>new URL(flowInstance.begin(input,session).url);
const url=begin();
assert.equal(url.origin+url.pathname,'https://accounts.google.com/o/oauth2/v2/auth');
assert(!url.href.includes('private-fixture')&&!url.href.includes(session));
const args=Object.fromEntries(url.searchParams);
const {state,code_challenge}=args;
assert.match(state,/^[\w-]{43}$/);
assert.match(code_challenge,/^[\w-]{43}$/);
assert.deepEqual(args,{client_id:web.client_id,redirect_uri:redirect,response_type:'code',scope,
 access_type:'offline',prompt:'consent',state,code_challenge,code_challenge_method:'S256'});
await assert.rejects(flow.finish({state,code},'another-session'),denied);
await assert.rejects(flow.finish({state:'mismatch',code},session),denied);
assert.equal(recorded.length,2);
const done=flow.finish({state,code},session);
await assert.rejects(flow.finish({state,code},session),denied);
assert.deepEqual(await done,refresh);
const form=request();
assert.deepEqual(form,{code,grant_type:'authorization_code',code_verifier:form.code_verifier,
 client_id:web.client_id,client_secret:web.client_secret,redirect_uri:redirect});
assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'),code_challenge);
assert(!url.href.includes(form.code_verifier));
const cancelled=begin().searchParams.get('state');
await assert.rejects(flow.finish({state:cancelled,code:''},session),denied);
await assert.rejects(flow.finish({state:cancelled,code},session),denied);
const expired=begin().searchParams.get('state');
const realNow=Date.now;
try{
 Date.now=()=>realNow()+601000;
 await assert.rejects(flow.finish({state:expired,code},session),denied);
}finally{Date.now=realNow}
const oldest=begin().searchParams.get('state');
for(let i=0;i<16;i++)assert.notEqual(begin().searchParams.get('state'),oldest);
await assert.rejects(flow.finish({state:oldest,code},session),denied);
assert.equal(recorded.length,3);
const noRefresh=googleFlow(async()=>good({access_token}));
await assert.rejects(noRefresh.finish({code,state:begin(noRefresh).searchParams.get('state')},session),denied);
for(const [status,error,check] of [[400,'invalid_grant',denied],[401,'private-fixture',denied],
 [403,'private-fixture',denied],[429,'private-fixture',failure],[500,'private-fixture',failure]]){
 await assert.rejects(googleAccess(refresh,async()=>({ok:false,status,json:async()=>({error,error_description:web.client_secret})})),check);
}
await assert.rejects(googleAccess(refresh,async()=>good({access_token,scope:'https://www.googleapis.com/auth/webmasters'})),denied);
await assert.rejects(googleAccess(refresh,async()=>{throw Error(web.client_secret)}),failure);
await assert.rejects(googleAccess(refresh,async()=>({ok:true,json:async()=>{throw Error(access_token)}})),failure);
console.log('PASS isolated Google service account JWT, offline consent, state, PKCE, refresh and sanitized errors');
