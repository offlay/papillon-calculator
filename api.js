import {config} from './config.js?v=31';
export const connected = Boolean(config.supabaseUrl && config.supabaseAnonKey);
const base = config.supabaseUrl.replace(/\/$/,'');
const sessionKey='palette-moderator-session';
const photoLinks=new Map();
export function getSession(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||'null');}catch{return null;}}
function saveSession(value){if(value)sessionStorage.setItem(sessionKey,JSON.stringify(value));else sessionStorage.removeItem(sessionKey);}
async function request(path,options={},authenticated=false){
  if(!connected)throw new Error('База ещё не подключена. Отправка станет доступна после настройки Supabase.');
  let session=getSession();
  if(authenticated && session && session.expires_at < Date.now()/1000+60){
    const response=await fetch(base+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:config.supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.refresh_token})});
    if(!response.ok){saveSession(null);throw new Error('Сессия завершилась. Войдите снова.');}
    session=await response.json();session.expires_at=Date.now()/1000+session.expires_in;saveSession(session);
  }
  if(authenticated && !session)throw new Error('Войдите в аккаунт модератора.');
  const headers={apikey:config.supabaseAnonKey,...options.headers};
  if(authenticated)headers.Authorization='Bearer '+session.access_token;
  const response=await fetch(base+path,{...options,headers});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.error || data?.msg || data?.message || 'Не удалось выполнить запрос. Попробуйте ещё раз.');
  return data;
}
export async function gallery({offset=0,limit=13,color='',mask='',evidence='',age=''}={}){
  if(!connected)return [];
  const query=new URLSearchParams({select:'id,color_id,mask,dog_name,owner_name,photo_credit,puppy_path,puppy_age,adult_path,adult_age,evidence,created_at',status:'eq.approved',order:'created_at.desc,id.desc',offset:String(offset),limit:String(limit)});
  if(color)query.set('color_id','eq.'+color);
  if(mask!=='')query.set('mask','eq.'+(mask==='1'));
  if(evidence)query.set('evidence','eq.'+evidence);
  if(age==='puppy'||age==='both')query.set('puppy_path','not.is.null');
  if(age==='adult'||age==='both')query.set('adult_path','not.is.null');
  return request('/rest/v1/examples?'+query);
}
export function publicImage(path){return base+'/storage/v1/object/public/public-photos/'+path.split('/').map(encodeURIComponent).join('/');}
export async function submitExample(formData){return request('/functions/v1/submissions',{method:'POST',body:formData});}
export async function login(email,password){
  const session=await request('/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  session.expires_at=Date.now()/1000+session.expires_in;saveSession(session);
  try{await role();}catch(error){saveSession(null);throw error;}
}
export async function logout(){photoLinks.clear();try{if(getSession())await request('/auth/v1/logout',{method:'POST'},true);}finally{saveSession(null);}}
export async function role(){const session=getSession();if(!session)throw new Error('Сначала войдите.');const rows=await request('/rest/v1/moderators?select=role&user_id=eq.'+encodeURIComponent(session.user.id),{},true);if(!rows.length)throw new Error('У аккаунта нет доступа к модерации.');return rows[0].role;}
export async function queue(status='pending'){return request('/rest/v1/examples?select=*&status=eq.'+status+'&order=created_at.asc&limit=100',{},true);}
export async function moderate(action,id,extra={}){return request('/functions/v1/submissions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,...extra})},true);}
export async function privateImage(id,kind){const data=await moderate('preview',id,{kind});return data.url;}
export async function privatePhotos(row){
  const key=JSON.stringify([row.id,row.puppy_path,row.adult_path]);
  const cached=photoLinks.get(key);if(cached&&cached.expires>Date.now())return cached.promise;
  const entry={expires:Date.now()+240000,promise:moderate('preview-photos',row.id).then(data=>data.urls)};
  photoLinks.set(key,entry);
  try{return await entry.promise;}catch(error){photoLinks.delete(key);throw error;}
}
export async function inviteModerator(email){return moderate('invite',null,{email,redirectTo:location.origin+location.pathname});}
export async function listModerators(){return request('/rest/v1/moderators?select=user_id,email,role,created_at&order=created_at',{},true);}
export async function removeModerator(id){return moderate('remove-moderator',id);}
export function consumeAuthCallback(){
  const params=new URLSearchParams(location.hash.slice(1));
  if(!params.has('access_token'))return false;
  const access_token=params.get('access_token'),refresh_token=params.get('refresh_token');
  saveSession({access_token,refresh_token,expires_at:Date.now()/1000+Number(params.get('expires_in')||3600),user:{id:''}});
  history.replaceState(null,'',location.pathname+'#/set-password');return true;
}
export async function setPassword(password){const user=await request('/auth/v1/user',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})},true);const session=getSession();session.user=user;saveSession(session);await role();}
export async function compressPhoto(file){
  if(!file)return null;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Для фото выберите JPG, PNG или WebP.');
  if(file.size>12*1024*1024)throw new Error('Фото должно быть не больше 12 МБ.');
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width*bitmap.height>80_000_000)throw new Error('Изображение слишком большое. Уменьшите его перед загрузкой.');
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
    if(!blob)throw new Error('Не удалось обработать фото.');
    return new File([blob],'photo.jpg',{type:'image/jpeg'});
  }finally{bitmap.close();}
}
