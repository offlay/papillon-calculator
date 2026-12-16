import jpeg from '../supabase/functions/submissions/vendor/jpeg-js/index.js';
import {processPhoto} from '../supabase/functions/submissions/media.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

const source=stripTypeScriptTypes(fs.readFileSync(new URL('../supabase/functions/submissions/index.ts',import.meta.url),'utf8'),{mode:'transform'}).replace(/^import .*;$/gm,'');
const origin='https://example.test';
const uid='12345678-1234-4123-a123-123456789012';
function setup(responder){
  let handler;const calls=[];
  const env={SUPABASE_URL:'https://database.test',SUPABASE_SERVICE_ROLE_KEY:'server-only',ALLOWED_ORIGINS:origin,UPLOAD_RATE_SALT:'test-salt'};
  const context={Deno:{env:{get:key=>env[key]},serve:fn=>handler=fn},fetch:async(url,options={})=>{calls.push({url,options});if(url.endsWith('/rpc/start_media_review'))return response(uid);if(url.endsWith('/rpc/end_media_review')||url.endsWith('/rpc/prepare_public_photo_copy')||url.endsWith('/rpc/retry_public_photo_cleanup'))return response(null);return responder(url,options);},processPhoto,Request,Response,URL,FormData,File,Blob,Uint8Array,TextEncoder,crypto,console:{error(){}},JSON,Set,Error};
  vm.runInNewContext(source,context);return {call:handler,calls};
}
const response=(data,status=200)=>new Response(data===null?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
function action(data,auth=true){return new Request(origin,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Authorization:'Bearer session'}:{})},body:JSON.stringify(data)});}
function submission(valid=true,credit){const data=new FormData();for(const [key,value] of Object.entries({color_id:'dy',mask:'1',dog_name:'Тест',owner_name:'Владелец',contact_email:'owner@example.test',consent:'on',puppy_age:'3 месяца',evidence:'verified'}))data.set(key,value);if(credit!==undefined)data.set('photo_credit',credit);const bytes=valid?jpeg.encode({width:1,height:1,data:new Uint8Array([100,90,80,255])},80).data:new Uint8Array(30);data.set('puppy',new File([bytes],'photo.jpg',{type:'image/jpeg'}));return new Request(origin,{method:'POST',headers:{Origin:origin},body:data});}

test('Неизвестный origin и отсутствие JWT не дают доступа к модерации',async()=>{
  const env=setup(()=>{throw new Error('Не должно быть серверных запросов');});
  const foreign=new Request('https://evil.test',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:'{}'});
  assert.equal((await env.call(foreign)).status,403);
  assert.equal((await env.call(action({action:'invite'},false))).status,401);assert.equal(env.calls.length,0);
});
test('Авторизованный пользователь без роли не видит тест',async()=>{
  const env=setup(url=>url.includes('/auth/v1/user')?response({id:uid}):response([]));
  assert.equal((await env.call(action({action:'preview',id:uid,kind:'test'}))).status,403);
  assert.equal(env.calls.length,2);
});
test('Публичная заявка сохраняется закрыто и не может сама назначить подтверждение',async()=>{
  let inserted;
  const env=setup((url,options)=>{
    if(url.includes('consume_upload_limit'))return response(true);
    if(url.includes('/storage/v1/object/incoming-photos/'))return response({Key:'ok'});
    if(url.endsWith('/rest/v1/examples')){inserted=JSON.parse(options.body);return response(null,201);}
    throw new Error('Неожиданный путь '+url);
  });
  const result=await env.call(submission());assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
  assert.equal(inserted.status,'pending');assert.equal(inserted.evidence,'owner');assert.equal(inserted.mask,true);
  assert.ok(inserted.puppy_path);assert.ok(!env.calls.some(c=>c.url.includes('public-photos')));
});
test('Проверка сигнатуры блокирует поддельную картинку до загрузки в хранилище',async()=>{
  const env=setup(url=>{assert.ok(url.includes('consume_upload_limit'));return response(true);});
  assert.equal((await env.call(submission(false))).status,400);assert.equal(env.calls.length,1);
});
test('Лимит отправок применяется на сервере',async()=>{
  const env=setup(()=>response(false));assert.equal((await env.call(submission())).status,429);assert.equal(env.calls.length,1);
});
test('Модератор получает ограниченную по времени ссылку на тест и не приглашает коллег',async()=>{
  let expires;
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'moderator@example.test',role:'moderator'}]);
    if(url.includes('/rest/v1/examples?'))return response([{id:uid,test_path:uid+'/test.pdf'}]);
    if(url.includes('/storage/v1/object/sign/genetic-tests/')){expires=JSON.parse(options.body).expiresIn;return response({signedURL:'/object/sign/genetic-tests/test?token=temporary'});}
    throw new Error('Неожиданный запрос');
  });
  const preview=await env.call(action({action:'preview',id:uid,kind:'test'}));assert.equal(preview.status,200);assert.equal(expires,300);assert.match((await preview.json()).url,/storage\/v1\/object\/sign\/genetic-tests/);
  assert.equal((await env.call(action({action:'invite',email:'new@example.test'}))).status,403);
});
test('При ошибке базы загруженное фото удаляется, ложного успеха нет',async()=>{
  let removed=false;
  const env=setup((url,options)=>{
    if(url.includes('consume_upload_limit'))return response(true);
    if(url.includes('/storage/v1/object/incoming-photos/')&&options.method==='POST')return response({Key:'ok'});
    if(url.endsWith('/rest/v1/examples'))return response({message:'database down'},500);
    if(url.endsWith('/storage/v1/object/incoming-photos')&&options.method==='DELETE'){removed=true;return response([]);}
    throw new Error('Неожиданный запрос');
  });
  assert.equal((await env.call(submission())).status,502);assert.equal(removed,true);
});

test('Модератор вручную подтверждает генетический тест без приложенного файла',async()=>{
  let verified;
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.includes('/rest/v1/examples?'))return response([{id:uid,puppy_path:'example/puppy.jpg',puppy_age:'3 месяца',test_path:null}]);
    if(url.includes('/storage/v1/object/authenticated/'))return new Response(new Blob(['photo'],{type:'image/jpeg'}));
    if(url.includes('/storage/v1/object/public-photos/'))return response({Key:'ok'});
    if(url.endsWith('/rest/v1/rpc/review_example')){verified=JSON.parse(options.body).p_changes.verified;return response(null,204);}
    throw new Error('Неожиданный запрос '+url);
  });
  const data={action:'approve',id:uid,color_id:'dy',dog_name:'Тест',owner_name:'Владелец',puppy_age:'3 месяца',verified:true};
  assert.equal((await env.call(action(data))).status,200);assert.equal(verified,true);
  assert.equal((await env.call(action({...data,verified:false}))).status,200);assert.equal(verified,false);
});

test('Удаление примера очищает обе копии фотографий и закрытый тест',async()=>{
  let removed=false;const buckets=[];
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.endsWith('/rest/v1/rpc/delete_example_media'))return response(null,204);
    if(url.endsWith('/rest/v1/rpc/pending_media_cleanup'))return response(removed?[]:[{id:uid,files:{'public-photos':['a.jpg'],'incoming-photos':['a.jpg'],'genetic-tests':['t.pdf']}}]);
    if(url.includes('/storage/v1/object/')&&options.method==='DELETE'){buckets.push(url.split('/').at(-1));return response([]);}
    if(url.endsWith('/rest/v1/rpc/complete_media_cleanup')){removed=true;return response(null,204);}
    throw new Error('Неожиданный запрос '+url);
  });
  const result=await env.call(action({action:'delete-media',id:uid,kind:'example'}));assert.equal(result.status,200);assert.deepEqual(await result.json(),{ok:true,cleanupPending:false});assert.deepEqual(buckets,['public-photos','incoming-photos','genetic-tests']);
});

test('Сбой удаления файлов сохраняет задание для повторной очистки',async()=>{
  let completed=false;
  const env=setup(url=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.endsWith('/rest/v1/rpc/delete_example_media'))return response(null,204);
    if(url.endsWith('/rest/v1/rpc/pending_media_cleanup'))return response([{id:uid,files:{'public-photos':['a.jpg']}}]);
    if(url.includes('/storage/v1/object/'))return response({},503);
    if(url.endsWith('/rest/v1/rpc/complete_media_cleanup')){completed=true;return response(null,204);}
    throw new Error('Неожиданный запрос');
  });
  const result=await env.call(action({action:'delete-media',id:uid,kind:'puppy'}));assert.equal((await result.json()).cleanupPending,true);assert.equal(completed,false);
});

test('Пользователь без роли не может менять метки или удалять файлы',async()=>{
  const env=setup(url=>url.endsWith('/auth/v1/user')?response({id:uid}):response([]));
  for(const payload of [{action:'delete-media',id:uid,kind:'example'},{action:'cleanup'},{action:'approve',id:uid,verified:true}])assert.equal((await env.call(action(payload))).status,403);
  assert.ok(!env.calls.some(c=>c.url.includes('/rpc/')||c.url.includes('/storage/')));
});

test('Основание сохраняется отдельно без публикации и работы с файлами',async()=>{
  let saved;
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.endsWith('/rest/v1/rpc/set_example_evidence')){saved=JSON.parse(options.body);return response(null,204);}
    throw new Error('Неожиданный запрос '+url);
  });
  for(const evidence of ['verified','owner']){assert.equal((await env.call(action({action:'set-evidence',id:uid,evidence}))).status,200);assert.equal(saved.p_evidence,evidence);}
  assert.equal((await env.call(action({action:'set-evidence',id:uid,evidence:'invalid'}))).status,400);
  assert.ok(!env.calls.some(c=>c.url.includes('review_example')||c.url.includes('/storage/')));
});

test('Отклонение не требует ввода причины',async()=>{
  let reason;
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.includes('/rest/v1/examples?'))return response([{id:uid,puppy_path:'example/puppy.jpg'}]);
    if(url.endsWith('/rest/v1/rpc/review_example')){reason=JSON.parse(options.body).p_reason;return response(null,204);}
    if(url.includes('/storage/v1/object/public-photos'))return response([]);
    throw new Error('Неожиданный запрос '+url);
  });
  assert.equal((await env.call(action({action:'reject',id:uid,color_id:'dy',dog_name:'Тест',owner_name:'Тест',puppy_age:'3 месяца'}))).status,200);
  assert.equal(reason,'Отклонено модератором');
});

test('Два фото получают ссылки за один запрос с одной проверкой роли',async()=>{
  const env=setup(url=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.includes('/rest/v1/examples?'))return response([{id:uid,puppy_path:'qa/puppy.jpg',adult_path:'qa/adult.jpg'}]);
    if(url.includes('/storage/v1/object/sign/'))return response({signedURL:'/object/sign/'+url.split('/sign/')[1]+'?token=temporary'});
    throw new Error('Неожиданный запрос');
  });
  const result=await env.call(action({action:'preview-photos',id:uid}));assert.equal(result.status,200);
  const data=await result.json();assert.ok(data.urls.puppy);assert.ok(data.urls.adult);
  assert.equal(env.calls.filter(c=>c.url.endsWith('/auth/v1/user')).length,1);
});

test('Правка опубликованной карточки не копирует фотографии заново',async()=>{
  const env=setup(url=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
    if(url.includes('/rest/v1/examples?'))return response([{id:uid,status:'approved',puppy_path:'qa/puppy.jpg'}]);
    if(url.endsWith('/rest/v1/rpc/review_example'))return response(null,204);
    throw new Error('Неожиданный запрос '+url);
  });
  const result=await env.call(action({action:'approve',id:uid,color_id:'dy',dog_name:'Тест',owner_name:'Тест',puppy_age:'3 месяца',verified:true}));assert.equal(result.status,200);assert.ok(!env.calls.some(c=>c.url.includes('/storage/')));
});

test('Авторство фото необязательно, обрезается по краям и ограничено длиной',async()=>{
  let inserted;
  const env=setup((url,options)=>{
    if(url.includes('consume_upload_limit'))return response(true);
    if(url.includes('/storage/v1/object/incoming-photos/'))return response({Key:'ok'});
    if(url.endsWith('/rest/v1/examples')){inserted=JSON.parse(options.body);return response(null,201);}
    throw new Error('Неожиданный путь');
  });
  assert.equal((await env.call(submission(true,'  Фото: Анна / питомник  '))).status,200);
  assert.equal(inserted.photo_credit,'Фото: Анна / питомник');
  assert.equal((await env.call(submission(true,''))).status,200);assert.equal(inserted.photo_credit,'');
  assert.equal((await env.call(submission(true,'x'.repeat(151)))).status,400);
});

test('Размер хранилища виден только администратору и содержит агрегаты',async()=>{
  let role='moderator',rpcCalls=0;
  const env=setup((url,options)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:uid});
    if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'admin@example.test',role}]);
    if(url.endsWith('/rpc/photo_storage_usage')){rpcCalls++;assert.equal(JSON.parse(options.body).p_actor,uid);return response({bytes:123,files:2,buckets:[{id:'incoming-photos',bytes:123,files:2}],checkedAt:'2026-12-16T12:00:00Z'});}
    throw new Error('Неожиданный запрос');
  });
  assert.equal((await env.call(action({action:'storage-usage'}))).status,403);assert.equal(rpcCalls,0);
  role='admin';const result=await env.call(action({action:'storage-usage'}));assert.equal(result.status,200);
  const data=await result.json();assert.equal(data.bytes,123);assert.equal(data.referenceBytes,1e9);assert.equal(rpcCalls,1);
  assert.equal((await env.call(action({action:'storage-usage'},false))).status,401);
});

test('Сбой публикации сохраняет задание очистки и освобождает карточку',async()=>{
 const env=setup((url,options)=>{
  if(url.endsWith('/auth/v1/user'))return response({id:uid});
  if(url.includes('/rest/v1/moderators?'))return response([{user_id:uid,email:'mod@example.test',role:'moderator'}]);
  if(url.includes('/rest/v1/examples?'))return response([{id:uid,status:'pending',puppy_path:uid+'/puppy.jpg',puppy_age:'3 месяца'}]);
  if(url.includes('/object/authenticated/'))return new Response(new Blob(['photo'],{type:'image/jpeg'}));
  if(url.includes('/object/public-photos/')&&options.method==='POST')return response({});
  if(url.endsWith('/rpc/review_example'))return response({message:'db failed'},500);
  if(url.endsWith('/rpc/pending_media_cleanup'))return response([]);
  throw new Error('Неожиданный запрос '+url);
 });
 assert.equal((await env.call(action({action:'approve',id:uid,color_id:'dy',dog_name:'Тест',owner_name:'Тест',puppy_age:'3 месяца'}))).status,502);
 const names=env.calls.map(c=>c.url);
 assert.ok(names.findIndex(u=>u.endsWith('/rpc/prepare_public_photo_copy'))<names.findIndex(u=>u.includes('/object/public-photos/')));
 assert.ok(names.some(u=>u.endsWith('/rpc/retry_public_photo_cleanup')));assert.ok(names.some(u=>u.endsWith('/rpc/end_media_review')));
});
test('Пустой комментарий явно сохраняется пустой строкой',async()=>{
 let saved;
 const env=setup((url,options)=>{
  if(url.includes('consume_upload_limit'))return response(true);
  if(url.includes('/storage/'))return response({});
  if(url.endsWith('/rest/v1/examples')){saved=JSON.parse(options.body);return response(null,201);}
  throw new Error('Неожиданный запрос');
 });
 const data=await submission().formData();data.set('comment','');const req=new Request(origin,{method:'POST',headers:{Origin:origin},body:data});
 assert.equal((await env.call(req)).status,200);assert.equal(saved.comment,'');assert.ok(saved.puppy_preview_path);
});
test('Фактический размер тела ограничен и без Content-Length',async()=>{
 const env=setup(()=>response(true));const req=new Request(origin,{method:'POST',headers:{Origin:origin,'Content-Type':'multipart/form-data; boundary=x'},body:new Uint8Array(18*1024*1024)});
 assert.equal(req.headers.get('content-length'),null);assert.equal((await env.call(req)).status,413);
});
