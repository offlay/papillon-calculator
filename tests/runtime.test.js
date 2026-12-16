import test from 'node:test';import assert from 'node:assert/strict';
import {withTimeout,fetchJSON} from '../runtime.js';
const values=new Map();globalThis.sessionStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
const api=await import('../api.js');
test('Зависшая операция возвращает понятную ошибку',async()=>{await assert.rejects(withTimeout(new Promise(()=>{}),10,'Время вышло'),/Время вышло/);});
test('Параллельные запросы обновляют сессию один раз',async()=>{
 const original=globalThis.fetch;let refreshes=0;
 sessionStorage.setItem('palette-moderator-session',JSON.stringify({access_token:'expired',refresh_token:'r',expires_at:0,user:{id:'test'}}));
 globalThis.fetch=async url=>{if(url.includes('grant_type=refresh_token')){refreshes++;await new Promise(r=>setTimeout(r,10));return Response.json({access_token:'new',refresh_token:'next',expires_in:3600,user:{id:'test'}});}return Response.json([]);};
 try{await Promise.all([api.queue(),api.moderate('storage-usage',null)]);assert.equal(refreshes,1);}finally{globalThis.fetch=original;}
});
test('Запрос прерывается при истечении времени ожидания',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))));
 try{await assert.rejects(fetchJSON('https://example.test',{},10),/долго не отвечает/);}finally{globalThis.fetch=original;}
});
