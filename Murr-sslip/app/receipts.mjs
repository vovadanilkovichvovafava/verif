// Payment receipts in PDF. A buyer adds them in the profile. The owner adds one that came in person.
// Only that buyer and the owner can open a receipt.
import {randomBytes} from 'node:crypto';
import {cleanName} from './catalog.mjs';

export const receiptLimit=5*1024*1024;
const PER_BUYER=50,TOTAL=2*1024*1024*1024;
const ok=body=>({status:200,body});
const fail=(status,error)=>({status,body:{error}});

export function createReceipts({DB,notifier=null}){
  const q=(sql,...args)=>DB.prepare(sql).bind(...args);
  const run=(...statements)=>DB.batch(statements);

  async function buyer(login){
    const [found]=await run(q('SELECT id,login FROM murr_users WHERE login=?',String(login||'').trim().toLowerCase()));
    return found.results[0]||null;
  }
  async function list(id,owner=false){
    const [found]=await run(q('SELECT id,author,name,size,created,seen FROM murr_receipts WHERE user_id=? ORDER BY created DESC,id',id),
      ...(owner?[q('UPDATE murr_receipts SET seen=1 WHERE user_id=? AND seen=0',id)]:[]));
    return ok({receipts:found.results.map(row=>({id:row.id,author:row.author,name:row.name,size:Number(row.size),created:row.created,
      ...(owner?{fresh:!Number(row.seen)}:{})}))});
  }
  async function add(user,author,given,bytes){
    if(!bytes.length)return fail(400,'Файл пустой.');
    if(bytes.length>receiptLimit)return fail(413,'Чек должен быть не больше 5 МБ.');
    // The type comes from the file itself, never from its name or the request.
    if(!bytes.subarray(0,1024).includes('%PDF-'))return fail(415,'Это не PDF. Сохраните чек в банке как PDF и загрузите ещё раз.');
    const base=cleanName(given).replace(/\.pdf$/i,'').slice(0,110).trim()||'Чек';
    const [mine,all]=await run(q('SELECT COUNT(*) AS n FROM murr_receipts WHERE user_id=?',user.id),
      q('SELECT CAST(COALESCE(SUM(size),0) AS BIGINT) AS size FROM murr_receipts'));
    if(Number(mine.results[0].n)>=PER_BUYER)return fail(409,'В аккаунте уже '+PER_BUYER+' чеков. Напишите в поддержку, и мы удалим старые.');
    if(Number(all.results[0].size)+bytes.length>TOTAL)return fail(507,'Место для чеков закончилось. Отправьте чек в поддержку.');
    await run(q('INSERT INTO murr_receipts (id,user_id,author,name,size,created,seen,data) VALUES (?,?,?,?,?,?,?,?)',
      randomBytes(16).toString('hex'),user.id,author,base+'.pdf',bytes.length,new Date().toISOString(),author==='shop'?1:0,bytes));
    // The team learns who sent a receipt. The file and its name stay on the site.
    if(author==='user')notifier?.receipt?.(user.login);
    return list(user.id,author==='shop');
  }
  async function download(id,user,owner){
    if(!/^[a-f0-9]{32}$/.test(id))return null;
    const [found]=await run(q('SELECT name,data FROM murr_receipts WHERE id=? AND (1=? OR user_id=?)',id,owner?1:0,user));
    const row=found.results[0];
    return row?{name:row.name,bytes:Buffer.from(row.data)}:null;
  }
  async function remove(id){
    if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return fail(400,'Чек не найден.');
    const [found,gone]=await run(q('SELECT user_id FROM murr_receipts WHERE id=?',id),q('DELETE FROM murr_receipts WHERE id=?',id));
    return gone.meta.changes===1?list(found.results[0].user_id,true):fail(404,'Чек уже удалён.');
  }
  return {buyer,list,add,download,remove};
}
