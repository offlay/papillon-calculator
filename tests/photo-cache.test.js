import test from 'node:test';
import assert from 'node:assert/strict';
const values=new Map();globalThis.sessionStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
const api=await import('../api.js');
const session=()=>sessionStorage.setItem('palette-moderator-session',JSON.stringify({access_token:'session',refresh_token:'refresh',expires_at:Date.now()/1000+3600,user:{id:'moderator'}}));
test('Ссылки фото повторно используются, обновляются по сроку и очищаются при выходе',async()=>{
  const originalFetch=globalThis.fetch,originalNow=Date.now;let calls=0,clock=originalNow();Date.now=()=>clock;
  globalThis.fetch=async(url)=>{if(url.endsWith('/auth/v1/logout'))return new Response(null,{status:204});calls++;return Response.json({urls:{puppy:'https://files.test/photo?token='+calls}});};
  try{
    session();const row={id:'photo-example',puppy_path:'p.jpg',adult_path:null};
    const [a,b]=await Promise.all([api.privatePhotos(row),api.privatePhotos(row)]);assert.deepEqual(a,b);assert.equal(calls,1);
    await api.privatePhotos(row);assert.equal(calls,1);
    clock+=241000;await api.privatePhotos(row);assert.equal(calls,2);
    await api.privatePhotos({...row,puppy_path:'other.jpg'});assert.equal(calls,3);
    await api.logout();session();await api.privatePhotos(row);assert.equal(calls,4);
  }finally{globalThis.fetch=originalFetch;Date.now=originalNow;}
});
