import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {colors,allGenotypes,cross,crossByColor,candidates,phenotype,phenotypeKey,phenotypeInfo,gametes,possibleColors} from '../genetics.js';

// Исполняем неизменённый исходный JS с минимальным DOM, а не его пересказ.
const source=fs.readFileSync(new URL('./original-calculator.js',import.meta.url),'utf8');
const nodes=new Map();
function node(id){if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',src:'',children:[],innerHTML:'',addEventListener(type,fn){this[type]=fn;},appendChild(child){this.children.push(child);}});return nodes.get(id);}
const document={addEventListener(type,fn){fn();},getElementById:node,querySelectorAll(){return [];},createElement(){return node(Symbol());},createTextNode(value){return value;}};
const context={document};
vm.runInNewContext(source.replace('// === Иерархии аллелей для сортировки и определения доминантности ===','globalThis.originalPhenotype = getPhenotype;\n// === Иерархии аллелей для сортировки и определения доминантности ==='),context);
function originalCross(m,f){
  for(const [prefix,g] of [['mother',m],['father',f]])for(const locus of ['A','E','K'])for(let i=0;i<2;i++)node(`${prefix}_${locus.toLowerCase()}_${i+1}`).value=g[locus][i];
  node('results-list').children=[];node('calculate-button').click();
  return node('results-list').children.map(li=>{const line=li.children[1],match=line.match(/: ([\d.]+)%$/);return {label:line.slice(0,match.index),probability:Number(match[1])};});
}
function originalLabel(p){
  const c=colors.find(c=>c.id===p.id),mask=p.mask?' с маской':'';
  const names={dy:`Доминантный рыжий${mask} (Рыжий бело-соболиный)`,sy:`Зачерненный рыжий${mask} (Бело-соболиный)`,bs:`Чепрачный${mask} (Хаунд-триколор)`,at:`Черно-подпалый${mask} (Классический триколор)`,red:'Рецессивный рыжий (Бело-рыжий)','dominant-black':'Доминантный черный (Бело-черный)','recessive-black':'Рецессивный черный (Бело-черный)'};
  assert.ok(c);return names[p.id];
}
test('Фенотипы всех 270 генотипов совпадают с исходным кодом',()=>{
  assert.equal(allGenotypes.length,270);
  for(const g of allGenotypes)assert.equal(originalLabel(phenotype(g)),context.originalPhenotype(g.A,g.E,g.K));
});
test('600 скрещиваний совпадают с оригиналом, включая гомозиготы',()=>{
  let state=1927;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%allGenotypes.length;};
  for(let i=0;i<600;i++){
    const m=allGenotypes[rand()],f=allGenotypes[rand()];
    const expected=originalCross(m,f).sort((a,b)=>a.label.localeCompare(b.label));
    const actual=cross(m,f).map(r=>({label:originalLabel(phenotypeInfo(r.key)),probability:Number(r.probability.toFixed(2))})).sort((a,b)=>a.label.localeCompare(b.label));
    assert.deepEqual(actual,expected);
    assert.ok(Math.abs(cross(m,f).reduce((sum,r)=>sum+r.probability,0)-100)<1e-9);
  }
});
test('Полное перебирание 64 событий даёт те же вероятности, что уникальные гаметы',()=>{
  for(let i=0;i<270;i+=7)for(let j=0;j<270;j+=11){
    const m=allGenotypes[i],f=allGenotypes[j],counts=new Map();
    for(const ma of m.A)for(const me of m.E)for(const mk of m.K)for(const fa of f.A)for(const fe of f.E)for(const fk of f.K){const key=phenotypeKey(phenotype({A:[ma,fa],E:[me,fe],K:[mk,fk]}));counts.set(key,(counts.get(key)||0)+1);}
    assert.deepEqual(Object.fromEntries(cross(m,f).map(r=>[r.key,r.probability])),Object.fromEntries([...counts].map(([key,n])=>[key,n/64*100])));
  }
});
test('Контрольное скрещивание E/e Kb/k даёт 56,25 / 25 / 18,75%',()=>{
  const g={A:['at','at'],E:['E','e'],K:['Kb','k']};
  assert.deepEqual(cross(g,g),[{key:'dominant-black:0',probability:56.25},{key:'red:0',probability:25},{key:'at:0',probability:18.75}]);
});
test('e/e перекрывает Kb; порядок родителей и аллелей не меняет результат',()=>{
  const a={A:['DY','at'],E:['e','e'],K:['Kb','k']};assert.equal(phenotype(a).id,'red');
  for(let i=0;i<270;i+=13){const g=allGenotypes[i];assert.deepEqual(phenotype(g),phenotype(Object.fromEntries(Object.entries(g).map(([k,v])=>[k,[...v].reverse()]))));const b=allGenotypes[(i+31)%270];const normalize=rows=>Object.fromEntries(rows.map(r=>[r.key,r.probability]));assert.deepEqual(normalize(cross(g,b)),normalize(cross(b,g)));}
});
test('Простой режим показывает отдельные раскладки, объединяя одинаковые результаты',()=>{
  const red=crossByColor({id:'red',mask:false},{id:'red',mask:false});
  assert.deepEqual(red.variants,[{results:[{key:'red:0',probability:100}]}]);
  const dy=crossByColor({id:'dy',mask:false},{id:'dy',mask:false});
  assert.ok(dy.variants.some(v=>v.results.length===1&&v.results[0].key==='dy:0'&&v.results[0].probability===100));
  assert.ok(dy.variants.some(v=>v.results.length===2&&v.results.some(r=>r.key==='dy:0'&&r.probability===75)&&v.results.some(r=>r.key==='red:0'&&r.probability===25)));
  const signatures=dy.variants.map(v=>JSON.stringify(v.results));
  assert.equal(new Set(signatures).size,signatures.length);
  assert.ok(dy.variants.every(v=>Math.abs(v.results.reduce((n,r)=>n+r.probability,0)-100)<1e-9));
});
test('Варианты раскладок точно покрывают реальные скрещивания без выдуманных комбинаций',()=>{
  const canonical=rows=>JSON.stringify([...rows].sort((a,b)=>a.key.localeCompare(b.key)));
  const mother={id:'sy',mask:true},father={id:'at',mask:false};
  const expected=new Set();
  for(const m of candidates(mother.id,mother.mask))for(const f of candidates(father.id,father.mask))expected.add(canonical(cross(m,f)));
  const actual=new Set(crossByColor(mother,father).variants.map(v=>canonical(v.results)));
  assert.deepEqual(actual,expected);
});
test('Простой режим охватывает каждую категорию и не допускает невидимую маску',()=>{
  for(const c of colors){assert.ok(candidates(c.id,false).length>0);if(c.masked)assert.ok(candidates(c.id,true).length>0);else assert.equal(candidates(c.id,true).length,0);}
  assert.throws(()=>crossByColor({id:'red',mask:true},{id:'dy',mask:false}));
  assert.throws(()=>gametes({A:['','DY'],E:['E','E'],K:['k','k']}));
});

test('Список по окрасам не разделяет маску и охватывает оба варианта родителей',()=>{
  const expected=new Set();
  for(const maskM of [false,true])for(const maskF of [false,true])
    for(const variant of crossByColor({id:'sy',mask:maskM},{id:'at',mask:maskF}).variants)
      for(const row of variant.results)expected.add(row.key.split(':')[0]);
  const result=possibleColors('sy','at');
  assert.deepEqual(new Set(result),expected);
  assert.equal(result.length,new Set(result).size);
  assert.deepEqual(possibleColors('red','red'),['red']);
  assert.throws(()=>possibleColors('','red'));
});
