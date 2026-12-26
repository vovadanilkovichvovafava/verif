// Wrap scaled copies of the existing brand asset in a standard multi-size ICO.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const work=mkdtempSync(join(tmpdir(),'murr-ico-'));
try{
 const sizes=[16,32,48,64,96,192],head=Buffer.alloc(6+16*sizes.length);
 head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4);
 let offset=head.length;
 const images=sizes.map((size,i)=>{
  const src=fileURLToPath(new URL('../app/icon-192.png',import.meta.url));
  const dest=join(work,size+'.png');
  execFileSync('sips',['-z',String(size),String(size),src,'--out',dest]);
  const buf=readFileSync(dest),at=6+i*16;
  head[at]=head[at+1]=size;head.writeUInt16LE(1,at+4);head.writeUInt16LE(32,at+6);
  head.writeUInt32LE(buf.length,at+8);head.writeUInt32LE(offset,at+12);offset+=buf.length;return buf;
 });
 writeFileSync(new URL('../app/favicon.ico',import.meta.url),Buffer.concat([head,...images]));
}finally{rmSync(work,{recursive:true,force:true})}
