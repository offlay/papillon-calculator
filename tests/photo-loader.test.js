import test from 'node:test';import assert from 'node:assert/strict';import {loadPhotoBlob} from '../photo-loader.js';
test('Зависшее фото повторяется с новым адресом',async()=>{
 const original=globalThis.fetch;let calls=[];
 globalThis.fetch=async(url,{signal})=>{calls.push(url);if(calls.length===1)return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))));return new Response(new Blob(['photo'],{type:'image/jpeg'}));};
 try{const blob=await loadPhotoBlob('https://files.test/photo.jpg',{timeout:10});assert.equal(blob.size,5);assert.equal(calls.length,2);assert.ok(calls[1].includes('retry='));}finally{globalThis.fetch=original;}
});
test('Повтор закрытого фото получает свежую подписанную ссылку',async()=>{
 const original=globalThis.fetch;let calls=0,refreshed=0;
 globalThis.fetch=async url=>{calls++;if(calls===1)return new Response('',{status:403});assert.equal(url,'https://files.test/new');return new Response('photo');};
 try{await loadPhotoBlob('https://files.test/expired',{refresh:async()=>{refreshed++;return 'https://files.test/new';}});assert.equal(refreshed,1);}finally{globalThis.fetch=original;}
});
