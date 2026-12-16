import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const pager=source.slice(source.indexOf('function photoPager('),source.indexOf('function gallery()'));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(gallery){
 const shown=[],requests=[];let button=null;
 const target={innerHTML:'',insertAdjacentHTML(){button={addEventListener(type,fn){this.click=fn;},remove(){button=null;}};}};
 const context={routeVersion:1,photoPages:new WeakMap(),api:{gallery:opts=>{requests.push(opts);return gallery(opts);}},$:()=>button,renderPhotos:(target,rows,append)=>{if(!append)shown.length=0;shown.push(...rows);}};
 vm.runInNewContext(pager,context);
 return {start:filters=>context.photoPager(target,filters),shown,requests,button:()=>button};
}
test('Галерея показывает по 12 и следующая порция дополняет список',async()=>{
 const rows=Array.from({length:25},(_,id)=>({id}));
 const env=setup(async({offset,limit})=>rows.slice(offset,offset+limit));
 env.start({color:'dy'});await flush();assert.equal(env.shown.length,12);assert.deepEqual(env.requests.map(r=>r.offset),[0]);
 await env.button().click();assert.equal(env.shown.length,24);
 await env.button().click();assert.equal(env.shown.length,25);assert.equal(env.button(),null);
 assert.equal(new Set(env.shown.map(r=>r.id)).size,25);assert.deepEqual(env.requests.map(r=>r.offset),[0,12,24]);
 assert.ok(env.requests.every(r=>r.limit===13&&r.color==='dy'));
});
test('Смена фильтра игнорирует запоздавший ответ прежнего запроса',async()=>{
 let oldResolve;
 const env=setup(({color})=>color==='dy'?new Promise(resolve=>oldResolve=resolve):Promise.resolve([{id:'new'}]));
 env.start({color:'dy'});env.start({color:'red'});await flush();oldResolve([{id:'old'}]);await flush();assert.deepEqual(env.shown.map(r=>r.id),['new']);
});
