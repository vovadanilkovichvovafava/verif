// The shop's catalog: products, sections and product pictures. The owner edits them in the admin.
import {randomBytes} from 'node:crypto';

export const productFields='id,name,note,body,features,price_cents,available,section,period,min_qty,max_qty,image,brand';
export const productList='SELECT '+productFields+' FROM murr_products ORDER BY position,id';
export const sectionList='SELECT id,name FROM murr_sections ORDER BY position,id';
// A stored row as the pages see it. Text is plain and is escaped where it is shown.
export const productOf=row=>({
  id:row.id,name:row.name,note:row.note,body:row.body,features:JSON.parse(row.features),
  price:Number(row.price_cents)/100,available:Number(row.available)===1,section:row.section,period:row.period,
  min:Number(row.min_qty),max:Number(row.max_qty),image:row.image?'/img/'+row.image:'',brand:row.brand
});

const PRODUCTS=200,SECTIONS=20,DAY=24*3600*1000;
const PICTURE=/^[a-f0-9]{32}\.(webp|jpg|png)$/;
const mimes={webp:'image/webp',jpg:'image/jpeg',png:'image/png'};
export const pictureLimit=1536*1024;

const paths=new Set(['/api/admin/product','/api/admin/product/delete','/api/admin/section','/api/admin/section/delete',
  '/api/admin/arrange','/api/admin/image']);
const ok=body=>({status:200,body});
const fail=(status,error)=>({status,body:{error}});
const text=(value,limit,multiline=false)=>{
  if(typeof value!=='string')return null;
  const clean=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
  return clean.length>limit||(multiline?/[\u0000-\u0009\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(clean)?null:clean;
};
const whole=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
// The type comes from the file's own first bytes, never from its name or the request. SVG is not accepted: it can carry scripts.
function kindOf(bytes){
  if(bytes.length>12&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
  if(bytes.length>12&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpg';
  if(bytes.length>12&&bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='WEBP')return 'webp';
  return '';
}

export function createCatalog({DB}){
  const q=(sql,...args)=>args.length?DB.prepare(sql).bind(...args):DB.prepare(sql);
  const run=(...statements)=>DB.batch(statements);

  // Pictures never change under the same name, so recent ones are served from memory.
  const cache=new Map();
  let held=0;
  function keep(name,bytes){
    if(cache.has(name))return;
    cache.set(name,bytes);held+=bytes.length;
    while(held>32*1024*1024&&cache.size>1){const [oldest,data]=cache.entries().next().value;cache.delete(oldest);held-=data.length}
  }
  // allow() is asked only when the database has to be read.
  async function picture(name,allow){
    if(!PICTURE.test(name))return null;
    let bytes=cache.get(name);
    if(!bytes){
      if(!allow())return null;
      const [found]=await run(q('SELECT data FROM murr_images WHERE id=?',name));
      if(!found.results.length)return null;
      bytes=Buffer.from(found.results[0].data,'base64');keep(name,bytes);
    }
    return {bytes,type:mimes[name.split('.')[1]]};
  }
  // Pictures no product uses are dropped after a day. The delay leaves time to finish an edit.
  const tidy=()=>q("DELETE FROM murr_images WHERE created<? AND NOT EXISTS (SELECT 1 FROM murr_products p WHERE p.image=murr_images.id)",
    new Date(Date.now()-DAY).toISOString());

  async function upload(bytes){
    const kind=kindOf(bytes);
    if(!kind)return fail(415,'Подойдут картинки PNG, JPG или WebP.');
    const name=randomBytes(16).toString('hex')+'.'+kind;
    await run(q('INSERT INTO murr_images (id,data,created) VALUES (?,?,?)',name,bytes.toString('base64'),new Date().toISOString()),tidy());
    return ok({image:'/img/'+name});
  }

  async function saveProduct(body){
    const name=text(body.name,80),note=text(body.note??'',160),long=text(body.body??'',3000,true);
    if(!name)return fail(400,'Укажите название до 80 знаков.');
    if(note===null)return fail(400,'Короткое описание: до 160 знаков, без переносов строк.');
    if(long===null)return fail(400,'Полное описание: до 3000 знаков.');
    if(!Array.isArray(body.features)||body.features.length>12)return fail(400,'Список «Что входит»: до 12 строк.');
    const features=body.features.map(item=>text(item,120));
    if(features.some(item=>!item))return fail(400,'Строка в списке «Что входит»: от 1 до 120 знаков.');
    const cents=typeof body.price==='number'?Math.round(body.price*100):NaN;
    if(!whole(cents,1,9999999)||Math.abs(body.price*100-cents)>1e-6)return fail(400,'Цена: от 0,01 до 99 999,99 USDT, с точностью до цента.');
    if(typeof body.available!=='boolean'||!['month','once'].includes(body.period))return fail(400,'Проверьте период оплаты и видимость товара.');
    if(!whole(body.max,1,1000)||!whole(body.min,1,body.max))return fail(400,'Количество в заказе: от 1 до 1000, минимум не больше максимума.');
    const section=body.section??'',image=body.image?String(body.image).replace(/^\/img\//,''):'';
    if(typeof section!=='string'||(image&&!PICTURE.test(image)))return fail(400,'Проверьте раздел и картинку.');
    const [sections,images]=await run(q('SELECT id FROM murr_sections WHERE id=?',section),q('SELECT id FROM murr_images WHERE id=?',image));
    if(section&&!sections.results.length)return fail(400,'Такого раздела больше нет. Выберите другой.');
    if(image&&!images.results.length)return fail(400,'Картинка не найдена. Загрузите её ещё раз.');
    const now=new Date().toISOString(),values=[name,note,long,JSON.stringify(features),cents,Number(body.available),section,body.period,body.min,body.max,image,now];
    if(body.id!==undefined){
      if(typeof body.id!=='string')return fail(400,'Товар не найден.');
      const [done]=await run(q('UPDATE murr_products SET name=?,note=?,body=?,features=?,price_cents=?,available=?,section=?,period=?,min_qty=?,max_qty=?,image=?,updated=? WHERE id=?',
        ...values,body.id),tidy());
      return done.meta.changes===1?ok({id:body.id}):fail(404,'Товар не найден. Возможно, его уже удалили.');
    }
    const id='p'+randomBytes(8).toString('hex');
    const [made]=await run(q('INSERT INTO murr_products (name,note,body,features,price_cents,available,section,period,min_qty,max_qty,image,updated,id,position) '+
      'SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(position),0)+1 FROM murr_products) WHERE (SELECT COUNT(*) FROM murr_products)<'+PRODUCTS,...values,id));
    return made.meta.changes===1?ok({id}):fail(400,'В каталоге уже '+PRODUCTS+' товаров. Удалите лишние.');
  }
  // Orders keep their own copy of the name and price, so removing a product leaves them intact.
  async function removeProduct(body){
    const [done]=await run(q('DELETE FROM murr_products WHERE id=?',String(body.id??'')),tidy());
    return done.meta.changes===1?ok({}):fail(404,'Товар не найден. Возможно, его уже удалили.');
  }

  async function saveSection(body){
    const name=text(body.name,40);
    if(!name)return fail(400,'Укажите название раздела до 40 знаков.');
    if(body.id!==undefined){
      const [done]=await run(q('UPDATE murr_sections SET name=? WHERE id=?',name,String(body.id)));
      return done.meta.changes===1?ok({id:body.id}):fail(404,'Раздел не найден. Возможно, его уже удалили.');
    }
    const id='s'+randomBytes(8).toString('hex');
    const [made]=await run(q('INSERT INTO murr_sections (id,name,position) SELECT ?,?,(SELECT COALESCE(MAX(position),0)+1 FROM murr_sections) '+
      'WHERE (SELECT COUNT(*) FROM murr_sections)<'+SECTIONS,id,name));
    return made.meta.changes===1?ok({id}):fail(400,'Разделов уже '+SECTIONS+'. Удалите лишние.');
  }
  // Products of a removed section stay in the catalog without a section.
  async function removeSection(body){
    const id=String(body.id??'');
    if(!id)return fail(404,'Раздел не найден.');
    const [done]=await run(q('DELETE FROM murr_sections WHERE id=?',id),q("UPDATE murr_products SET section='' WHERE section=?",id));
    return done.meta.changes===1?ok({}):fail(404,'Раздел не найден. Возможно, его уже удалили.');
  }

  async function arrange(body){
    const table={products:'murr_products',sections:'murr_sections'}[body.kind];
    if(!table||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>PRODUCTS||
      body.ids.some(id=>typeof id!=='string')||new Set(body.ids).size!==body.ids.length)return fail(400,'Не удалось изменить порядок. Обновите страницу.');
    await run(...body.ids.map((id,index)=>q('UPDATE '+table+' SET position=? WHERE id=?',index+1,id)));
    return ok({});
  }

  async function handle({path,method,owner,type,bytes}){
    if(!owner)return fail(401,'Войдите в Murr ещё раз.');
    if(method!=='POST')return fail(405,'Метод не поддерживается.');
    if(path==='/api/admin/image')return upload(bytes);
    if((type||'').split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'Отправьте данные в формате JSON.');
    let body;try{body=JSON.parse(bytes.toString('utf8'))}catch{}
    if(!body||typeof body!=='object'||Array.isArray(body))return fail(400,'Не удалось прочитать данные запроса.');
    if(path==='/api/admin/product')return saveProduct(body);
    if(path==='/api/admin/product/delete')return removeProduct(body);
    if(path==='/api/admin/section')return saveSection(body);
    if(path==='/api/admin/section/delete')return removeSection(body);
    return arrange(body);
  }
  return {owns:path=>paths.has(path),handle,picture};
}
