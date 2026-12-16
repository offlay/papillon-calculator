import {processPhoto} from './media.js';
// Supabase Edge Function. Service role остаётся только на сервере.
const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')['default'] || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ALLOWED = (Deno.env.get('ALLOWED_ORIGINS') || 'https://offlay.github.io').split(',').map(s=>s.trim()).filter(Boolean);
const SALT = Deno.env.get('UPLOAD_RATE_SALT') || SERVICE_KEY;
const IDS = new Set(['dy','sy','bs','at','red','dominant-black','recessive-black']);
const MASK_IDS = new Set(['dy','sy','bs','at']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class RequestError extends Error { constructor(message:string, public status=400){super(message);} }
const serviceHeaders = SERVICE_KEY.startsWith('sb_secret_') ? {apikey:SERVICE_KEY} : {apikey:SERVICE_KEY,Authorization:'Bearer '+SERVICE_KEY};
async function service(path:string,options:RequestInit={}) {
  const response=await fetch(URL_BASE+path,{...options,headers:{...serviceHeaders,...options.headers}});
  if(!response.ok) {console.error('Supabase request failed',path.split('?')[0],response.status);const detail=await response.json().catch(()=>null);if(detail?.message?.includes('Карточка уже обрабатывается'))throw new RequestError('Карточка уже обрабатывается. Повторите действие позже.',409);throw new RequestError('Не удалось сохранить данные. Попробуйте ещё раз.',502);}
  const body=await response.text();
  return body ? JSON.parse(body) : null;
}
const jsonPost=(value:unknown):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
function text(value:unknown,max:number,required=true){const result=typeof value==='string'?value.trim():'';if((required&&!result)||result.length>max)throw new RequestError('Проверьте обязательные поля и длину подписей.');return result;}
function objectPath(path:string){return path.split('/').map(encodeURIComponent).join('/');}
async function upload(bucket:string,path:string,file:File|Blob){
  const response=await fetch(`${URL_BASE}/storage/v1/object/${bucket}/${objectPath(path)}`,{method:'POST',headers:{...serviceHeaders,'Content-Type':file.type,'x-upsert':'true'},body:file});
  if(!response.ok)throw new RequestError('Не удалось загрузить файл. Попробуйте ещё раз.',502);
}
async function remove(bucket:string,paths:string[]){if(paths.length)await service('/storage/v1/object/'+bucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:paths})});}
async function validateFile(file:File,test=false){
  const allowed=['image/jpeg','image/png','image/webp',...(test?['application/pdf']:[])];
  if(!allowed.includes(file.type)||file.size>(test?10:3)*1024*1024||file.size<12)throw new RequestError('Неподдерживаемый формат или размер файла.');
  const b=new Uint8Array(await file.slice(0,16).arrayBuffer());const ascii=(from:number,to:number)=>String.fromCharCode(...b.slice(from,to));
  const valid=file.type==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:file.type==='image/png'?b[0]===137&&ascii(1,4)==='PNG':file.type==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP':ascii(0,5)==='%PDF-';
  if(!valid)throw new RequestError('Содержимое файла не соответствует его формату.');
}
async function signed(bucket:string,path:string){const result=await service(`/storage/v1/object/sign/${bucket}/${objectPath(path)}`,jsonPost({expiresIn:300}));return URL_BASE+'/storage/v1'+result.signedURL;}
async function actor(req:Request){
  const auth=req.headers.get('authorization');if(!auth?.startsWith('Bearer '))throw new RequestError('Требуется вход.',401);
  const response=await fetch(URL_BASE+'/auth/v1/user',{headers:{apikey:SERVICE_KEY,Authorization:auth}});
  if(!response.ok)throw new RequestError('Сессия завершилась. Войдите снова.',401);
  const user=await response.json();const rows=await service('/rest/v1/moderators?select=user_id,email,role&user_id=eq.'+user.id);
  if(!rows.length)throw new RequestError('Нет доступа к модерации.',403);
  return rows[0];
}
async function boundedBody(req:Request,max:number){
 const reader=req.body?.getReader();if(!reader)throw new RequestError('Пустой запрос.');
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>max){await reader.cancel();throw new RequestError('Слишком большой запрос.',413);}chunks.push(part.value);}
 return new Blob(chunks);
}
async function submit(req:Request){
  if(!SALT)throw new RequestError('Приём заявок ещё не настроен.',503);
  if(Number(req.headers.get('content-length'))>17*1024*1024)throw new RequestError('Слишком большой запрос.',413);
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(SALT+ip)))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const allowed=await service('/rest/v1/rpc/consume_upload_limit',jsonPost({p_hash:hash}));
  if(!allowed)throw new RequestError('Слишком много отправок. Попробуйте позже.',429);
  const body=await boundedBody(req,17*1024*1024);
  const data=await new Response(body,{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData();
  if(data.get('website'))throw new RequestError('Заявка не принята.');
  if(data.get('consent')!=='on')throw new RequestError('Нужно согласие на публикацию.');
  const color_id=text(data.get('color_id'),30);if(!IDS.has(color_id))throw new RequestError('Неизвестный окрас.');
  const contact_email=text(data.get('contact_email'),254);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email))throw new RequestError('Проверьте email.');
  const row:Record<string,unknown>={id:crypto.randomUUID(),color_id,mask:data.get('mask')==='1'&&MASK_IDS.has(color_id),dog_name:text(data.get('dog_name'),100),owner_name:text(data.get('owner_name'),100),photo_credit:text(data.get('photo_credit'),150,false),contact_email,comment:text(data.get('comment'),2000,false),status:'pending',evidence:'owner'};
  const files:Array<{bucket:string,path:string,file:File}>=[];
  for(const kind of ['puppy','adult','test']){
    const file=data.get(kind);if(!(file instanceof File)||!file.size)continue;
    await validateFile(file,kind==='test');
    let prepared=null;if(kind!=='test')try{prepared=await processPhoto(file);}catch(error){throw new RequestError(error.message);}
    const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'} as Record<string,string>)[file.type];
    const path=`${row.id}/${kind}.${ext}`;row[kind+'_path']=path;
    if(kind!=='test')row[kind+'_age']=text(data.get(kind+'_age'),60);
    files.push({bucket:kind==='test'?'genetic-tests':'incoming-photos',path,file:prepared?.full||file});
    if(prepared){const previewPath=`${row.id}/${kind}-preview.jpg`;row[kind+'_preview_path']=previewPath;files.push({bucket:'incoming-photos',path:previewPath,file:prepared.preview});}
  }
  if(!row.puppy_path&&!row.adult_path)throw new RequestError('Добавьте хотя бы одно фото.');
  const uploaded:Array<{bucket:string,path:string}>=[];
  try{
    const results=await Promise.allSettled(files.map(async f=>{await upload(f.bucket,f.path,f.file);uploaded.push(f);}));
    const failed=results.find(result=>result.status==='rejected');if(failed&&failed.status==='rejected')throw failed.reason;
    await service('/rest/v1/examples',jsonPost(row));
  }
  catch(error){for(const f of uploaded)try{await remove(f.bucket,[f.path]);}catch{}throw error;}
  return {ok:true,id:row.id};
}
async function cleanupMedia(actorId:string){
  const jobs=await service('/rest/v1/rpc/pending_media_cleanup',jsonPost({}));
  for(const job of jobs){
    let operation:string|null=null;
    try{
      if(job.example_id)operation=await service('/rest/v1/rpc/start_media_review',jsonPost({p_id:job.example_id,p_actor:actorId}));
      let protectedPaths:string[]=[];
      if(job.preserve_approved){const current=await service('/rest/v1/examples?select=status,puppy_path,adult_path,puppy_preview_path,adult_preview_path&id=eq.'+job.example_id);if(current[0]?.status==='approved')protectedPaths=[current[0].puppy_path,current[0].adult_path,current[0].puppy_preview_path,current[0].adult_preview_path].filter(Boolean);}
      for(const [bucket,paths] of Object.entries(job.files)){
        const removePaths=(paths as string[]).filter(path=>bucket!=='public-photos'||!protectedPaths.includes(path));
        if(removePaths.length)await remove(bucket,removePaths);
      }
      await service('/rest/v1/rpc/complete_media_cleanup',jsonPost({p_id:job.id}));
    }catch{ /* The durable job remains for the next retry. */ }
    finally{if(operation)try{await service('/rest/v1/rpc/end_media_review',jsonPost({p_id:job.example_id,p_operation:operation}));}catch{}}
  }
  const remaining=await service('/rest/v1/rpc/pending_media_cleanup',jsonPost({}));return {pending:remaining.length};
}
async function moderation(req:Request){
  const mod=await actor(req);const data=await new Response(await boundedBody(req,65536)).json();
  const changing=['approve','reject','set-evidence','delete-media'].includes(data.action);
  if(changing&&!uuid.test(data.id||''))throw new RequestError('Неверный идентификатор.');
  const operation=changing?await service('/rest/v1/rpc/start_media_review',jsonPost({p_id:data.id,p_actor:mod.user_id})):null;
  try{return await moderationAction(mod,data,operation);}
  finally{if(operation)try{await service('/rest/v1/rpc/end_media_review',jsonPost({p_id:data.id,p_operation:operation}));}catch{}
    if(['approve','reject'].includes(data.action)){const task=cleanupMedia(mod.user_id).catch(()=>{});if(typeof EdgeRuntime!=='undefined')EdgeRuntime.waitUntil(task);else await task;}
  }
}
async function moderationAction(mod:any,data:any,operation:string|null){
  if(data.action==='generate-previews'){
    if(mod.role!=='admin')throw new RequestError('Только для администратора.',403);
    return generatePreviews(mod.user_id);
  }
  if(data.action==='storage-usage'){
    if(mod.role!=='admin')throw new RequestError('Только для администратора.',403);
    const usage=await service('/rest/v1/rpc/photo_storage_usage',jsonPost({p_actor:mod.user_id}));
    return {...usage,referenceBytes:1000000000};
  }
  if(data.action==='cleanup')return cleanupMedia(mod.user_id);
  if(data.action==='delete-media'){
    if(!uuid.test(data.id||'')||!['puppy','adult','example'].includes(data.kind))throw new RequestError('Неверный запрос удаления.');
    await service('/rest/v1/rpc/delete_example_media',jsonPost({p_id:data.id,p_actor:mod.user_id,p_kind:data.kind}));
    const result=await cleanupMedia(mod.user_id);return {ok:true,cleanupPending:result.pending>0};
  }
  if(data.action==='invite'){
    if(mod.role!=='admin')throw new RequestError('Только для администратора.',403);
    const email=text(data.email,254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new RequestError('Проверьте email.');
    const redirect=new URL(text(data.redirectTo,1000));if(!ALLOWED.includes(redirect.origin))throw new RequestError('Недопустимый адрес приглашения.');
    const current=await service('/rest/v1/moderators?select=user_id&email=eq.'+encodeURIComponent(email));if(current.length)throw new RequestError('Этот пользователь уже имеет доступ.');
    const invited=await service('/auth/v1/invite?redirect_to='+encodeURIComponent(redirect.href),jsonPost({email}));
    await service('/rest/v1/moderators',jsonPost({user_id:invited.id,email,role:'moderator'}));
    await service('/rest/v1/review_history',jsonPost({actor_id:mod.user_id,actor_email:mod.email,action:'invite-moderator',reason:email}));
    return {ok:true};
  }
  if(!uuid.test(data.id||''))throw new RequestError('Неверный идентификатор.');
  if(data.action==='remove-moderator'){
    if(mod.role!=='admin')throw new RequestError('Только для администратора.',403);
    const target=await service('/rest/v1/moderators?select=role,email&user_id=eq.'+data.id);if(!target.length||target[0].role==='admin')throw new RequestError('Администратора нельзя отключить этим действием.');
    await service('/rest/v1/moderators?user_id=eq.'+data.id,{method:'DELETE'});
    await service('/rest/v1/review_history',jsonPost({actor_id:mod.user_id,actor_email:mod.email,action:'remove-moderator',reason:target[0].email}));
    return {ok:true};
  }
  if(data.action==='set-evidence'){
    if(!['owner','verified'].includes(data.evidence))throw new RequestError('Выберите основание.');
    await service('/rest/v1/rpc/set_example_evidence',jsonPost({p_id:data.id,p_actor:mod.user_id,p_evidence:data.evidence}));
    return {ok:true};
  }
  if(data.action==='history')return service('/rest/v1/review_history?select=actor_email,action,reason,created_at&example_id=eq.'+data.id+'&order=created_at.desc');
  const rows=await service('/rest/v1/examples?select=*&id=eq.'+data.id);if(!rows.length)throw new RequestError('Заявка не найдена.',404);const row=rows[0];
  if(data.action==='preview-photos'){
    const entries=await Promise.all(['puppy','adult'].filter(kind=>row[kind+'_path']).map(async kind=>[kind,await signed('incoming-photos',row[kind+'_path'])]));
    return {urls:Object.fromEntries(entries)};
  }
  if(data.action==='preview'){
    if(!['puppy','adult','test'].includes(data.kind))throw new RequestError('Неизвестный файл.');
    const path=row[data.kind+'_path'];if(!path)throw new RequestError('Файл не найден.',404);
    return {url:await signed(data.kind==='test'?'genetic-tests':'incoming-photos',path)};
  }
  if(!['approve','reject'].includes(data.action))throw new RequestError('Неизвестное действие.');
  const reason=text(data.reason,1000,false)||(data.action==='reject'?'Отклонено модератором':'');
  const color_id=text(data.color_id,30);if(!IDS.has(color_id))throw new RequestError('Неизвестный окрас.');
  const changes={color_id,mask:Boolean(data.mask)&&MASK_IDS.has(color_id),dog_name:text(data.dog_name,100),owner_name:text(data.owner_name,100),...(data.photo_credit!==undefined?{photo_credit:text(data.photo_credit,150,false)}:{}),puppy_age:row.puppy_path?text(data.puppy_age,60):null,adult_age:row.adult_path?text(data.adult_age,60):null,verified:Boolean(data.verified)};
  const paths=[row.puppy_path,row.adult_path,row.puppy_preview_path,row.adult_preview_path].filter(Boolean);
  const copying=data.action==='approve'&&row.status!=='approved';
  if(copying)await service('/rest/v1/rpc/prepare_public_photo_copy',jsonPost({p_id:row.id,p_actor:mod.user_id,p_operation:operation}));
  try{
    if(copying)for(const path of paths){const response=await fetch(`${URL_BASE}/storage/v1/object/authenticated/incoming-photos/${objectPath(path)}`,{headers:serviceHeaders});if(!response.ok)throw new RequestError('Не удалось прочитать фото.',502);await upload('public-photos',path,await response.blob());}
    await service('/rest/v1/rpc/review_example',jsonPost({p_id:row.id,p_actor:mod.user_id,p_action:data.action,p_reason:reason,p_changes:changes,p_operation:operation}));
  }catch(error){
    if(copying)try{await service('/rest/v1/rpc/retry_public_photo_cleanup',jsonPost({p_operation:operation}));}catch{}
    throw error;
  }

  return {ok:true};
}
async function generatePreviews(actorId:string){
 const rows=await service('/rest/v1/examples?select=id,status,puppy_path,adult_path,puppy_preview_path,adult_preview_path&or=(and(puppy_path.not.is.null,puppy_preview_path.is.null),and(adult_path.not.is.null,adult_preview_path.is.null))&limit=1');
 if(!rows.length)return {done:true};const row=rows[0],patch:Record<string,unknown>={};
 const operation=await service('/rest/v1/rpc/start_media_review',jsonPost({p_id:row.id,p_actor:actorId}));
 try{await service('/rest/v1/rpc/prepare_public_photo_copy',jsonPost({p_id:row.id,p_actor:actorId,p_operation:operation}));
 for(const kind of ['puppy','adult'])if(row[kind+'_path']&&!row[kind+'_preview_path']){
   const response=await fetch(`${URL_BASE}/storage/v1/object/authenticated/incoming-photos/${objectPath(row[kind+'_path'])}`,{headers:serviceHeaders});
   if(!response.ok)throw new RequestError('Не удалось прочитать фото.',502);
   const prepared=await processPhoto(new File([await response.blob()],kind+'.jpg',{type:'image/jpeg'}));
   const path=`${row.id}/${kind}-preview.jpg`;await upload('incoming-photos',path,prepared.preview);
   if(row.status==='approved')await upload('public-photos',path,prepared.preview);
   patch[kind+'_preview_path']=path;
 }
 await service('/rest/v1/examples?id=eq.'+row.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});
 await service('/rest/v1/rpc/complete_media_cleanup',jsonPost({p_id:operation}));return {done:false};
 }catch(error){try{await service('/rest/v1/rpc/retry_public_photo_cleanup',jsonPost({p_operation:operation}));}catch{}throw error;}
 finally{try{await service('/rest/v1/rpc/end_media_review',jsonPost({p_id:row.id,p_operation:operation}));}catch{}}
}
declare const EdgeRuntime:{waitUntil(task:Promise<unknown>):void};
Deno.serve(async req=>{
  const origin=req.headers.get('origin')||'';
  const headers:Record<string,string>={'Content-Type':'application/json','Vary':'Origin','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
  if(ALLOWED.includes(origin))headers['Access-Control-Allow-Origin']=origin;
  if(req.method==='OPTIONS')return new Response(null,{status:ALLOWED.includes(origin)?204:403,headers});
  if(origin&&!ALLOWED.includes(origin))return new Response(JSON.stringify({error:'Этот адрес сайта не разрешён.'}),{status:403,headers});
  if(req.method!=='POST')return new Response(JSON.stringify({error:'Метод не поддерживается.'}),{status:405,headers});
  try{const type=req.headers.get('content-type')||'';const result=type.includes('multipart/form-data')?await submit(req):type.includes('application/json')?await moderation(req):(()=>{throw new RequestError('Неизвестный формат запроса.');})();return new Response(JSON.stringify(result),{status:200,headers});}
  catch(error){const known=error instanceof RequestError;console.error(known?'Request rejected':'Unexpected request failure');return new Response(JSON.stringify({error:known?error.message:'Временная ошибка сервера. Попробуйте позже.'}),{status:known?error.status:500,headers});}
});
