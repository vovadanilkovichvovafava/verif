// A number is for display, never an access key. Only the authenticated account
// identifies a row. Nickname, project, article and image stay in the browser.
export async function ticketRegistry(DB){
 const q=(sql,...args)=>DB.prepare(sql).bind(...args);
 await DB.batch([
  ...(DB.dialect==='postgres'?[q('SELECT pg_advisory_xact_lock(77866878)')]:[]),
  q('CREATE TABLE IF NOT EXISTS murr_vibe_tickets (user_id TEXT PRIMARY KEY REFERENCES murr_users(id) ON DELETE CASCADE,folio TEXT NOT NULL,created TEXT NOT NULL)')
 ]);
 return async function handle({method,body,type,user}){
  const ok=(registered,number='')=>({status:200,body:{registered,number}});
  const error=(status,message)=>({status,body:{error:message}});
  if(!['GET','POST'].includes(method))return error(405,'Метод не поддерживается.');
  if(!user?.id)return method==='GET'?ok(false):error(403,'Войдите в Murr.');
  const session='SELECT user_id FROM murr_sessions WHERE token=? AND user_id=? AND expires>?';
  const keys=[user.key,user.id,Date.now()];
  if(method==='POST'){
   if(type?.split(';')[0].trim().toLowerCase()!=='application/json')return error(415,'Нужен JSON.');
   let data;
   try{data=JSON.parse(body.toString('utf8'))}catch{}
   if(typeof data?.number!=='string'||!/^[1-9][0-9]{5}$/.test(data.number)||Object.keys(data).length!==1)
    return error(400,'Проверьте номер талона.');
   const [valid]=await DB.batch([
    q(session,...keys),
    q('INSERT INTO murr_vibe_tickets(user_id,folio,created) SELECT ?,?,? WHERE EXISTS('+session+') '+
      'ON CONFLICT(user_id) DO UPDATE SET folio=excluded.folio,created=excluded.created WHERE murr_vibe_tickets.folio<>excluded.folio',
      user.id,data.number,new Date().toISOString(),...keys)
   ]);
   return valid.results.length?ok(true,data.number):error(403,'Войдите ещё раз.');
  }
  const [found]=await DB.batch([q('SELECT t.folio FROM ('+session+') s LEFT JOIN murr_vibe_tickets t ON t.user_id=s.user_id',...keys)]);
  return found.results.length?ok(true,found.results[0].folio||''):ok(false);
 };
}
