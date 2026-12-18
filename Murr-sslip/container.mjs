// Container entry point for hosted deploys. A mounted data volume may belong to root, so it is handed
// to the unprivileged node user (uid 1000 in the official image) and root is dropped before the server starts.
import {chownSync,lchownSync,mkdirSync,readdirSync} from 'node:fs';
import {join} from 'node:path';

if(process.getuid()===0){
  const data=process.env.DATA_DIR||'/data',uid=1000;
  mkdirSync(data,{recursive:true,mode:0o700});
  chownSync(data,uid,uid);
  for(const name of readdirSync(data))lchownSync(join(data,name),uid,uid);
  process.setgroups([uid]);process.setgid(uid);process.setuid(uid);
}
await import('./app/server.mjs');
