// Иерархии и порядок эпистаза сохранены из исходного калькулятора.
export const loci = {
  A: ['DY', 'SY', 'BS', 'at', 'a'],
  E: ['Em', 'E', 'e'],
  K: ['Kb', 'k'],
};

export const colors = [
  {id:'dy', portrait:'portrait-dy', allele:'DY', title:'Рыжий соболь', subtitle:'Доминантный рыжий', image:'dy_sable_no_mask', masked:'dy_sable_masked', tone:'peach', description:'Доминантный рыжий окрас в модели локуса A. Отдельная категория от рецессивного рыжего.'},
  {id:'sy', portrait:'portrait-sy', allele:'SY', title:'Зачернённый соболь', subtitle:'Зачернённый рыжий', image:'sy_sable_no_mask', masked:'sy_sable_masked', tone:'sand', description:'Соболиный окрас с зачернением. В калькуляторе соответствует варианту SY локуса A.'},
  {id:'bs', portrait:'portrait-bs', allele:'BS', title:'Хаунд-триколор', subtitle:'Чепрачный', image:'saddle_no_mask', masked:'saddle_masked', tone:'sage', description:'Чепрачный вариант окраса. В калькуляторе соответствует варианту BS локуса A.'},
  {id:'at', portrait:'portrait-at', allele:'at', title:'Классический триколор', subtitle:'Чёрно-подпалый', image:'tricolor_no_mask', masked:'tricolor_masked', tone:'lavender', description:'Чёрно-подпалый вариант окраса. В калькуляторе соответствует варианту at локуса A.'},
  {id:'red', portrait:'portrait-red', title:'Рецессивный рыжий', subtitle:'Бело-рыжий · e/e', image:'recessive_red', tone:'peach', description:'Второй тип бело-рыжего: рецессивный рыжий e/e в локусе E. В калькуляторе рассматривается отдельно от рыжего соболя.'},
  {id:'dominant-black', portrait:'portrait-dominant-black', hasMaskVariant:true, title:'Доминантный чёрный', subtitle:'Бело-чёрный · Kb', image:'dominant_black', tone:'blue', description:'Бело-чёрный окрас, связанный с наличием Kb в модели калькулятора.'},
  {id:'recessive-black', portrait:'portrait-recessive-black', title:'Рецессивный чёрный', subtitle:'Бело-чёрный · a/a', image:'recessive_black', tone:'lavender', description:'Бело-чёрный окрас a/a при разрешающем генотипе k/k и отсутствии e/e.'},
];
export function sortAlleles(pair, locus) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair.some(a => !loci[locus].includes(a))) throw new Error('Выберите все аллели.');
  return [...pair].sort((a,b) => loci[locus].indexOf(a) - loci[locus].indexOf(b));
}
export function phenotype(g) {
  const A = sortAlleles(g.A,'A'), E = sortAlleles(g.E,'E'), K = sortAlleles(g.K,'K');
  if (E[0] === 'e') return {id:'red', mask:false};
  if (K[0] === 'Kb') return {id:'dominant-black', mask:false};
  const id = ({DY:'dy',SY:'sy',BS:'bs',at:'at',a:'recessive-black'})[A[0]];
  return {id, mask:id !== 'recessive-black' && E[0] === 'Em'};
}
export const phenotypeKey = p => `${p.id}:${p.mask ? 1 : 0}`;
export function phenotypeInfo(key) {
  const [id, mask] = key.split(':');
  const color = colors.find(c=>c.id===id);
  return {...color, mask:mask==='1', label:color.title+(mask==='1'?' с маской':''), image:mask==='1'?color.masked:color.image};
}
export function gametes(g) {
  for (const locus of Object.keys(loci)) sortAlleles(g[locus],locus);
  const output = [];
  for (const A of new Set(g.A)) for (const E of new Set(g.E)) for (const K of new Set(g.K)) output.push({A,E,K});
  return output;
}
export function cross(mother, father) {
  const m = gametes(mother), f = gametes(father), counts = new Map();
  for (const a of m) for (const b of f) {
    const key=phenotypeKey(phenotype({A:[a.A,b.A],E:[a.E,b.E],K:[a.K,b.K]}));
    counts.set(key,(counts.get(key)||0)+1);
  }
  return [...counts].map(([key,count])=>({key,probability:count/(m.length*f.length)*100})).sort((a,b)=>b.probability-a.probability);
}
function pairs(values) { return values.flatMap((a,i)=>values.slice(i).map(b=>[a,b])); }
export const allGenotypes = pairs(loci.A).flatMap(A=>pairs(loci.E).flatMap(E=>pairs(loci.K).map(K=>({A,E,K}))));
export function candidates(id, mask) {
  return allGenotypes.filter(g=>{const p=phenotype(g);return p.id===id && p.mask===mask;});
}
// Одинаковые распределения объединяются в одну теоретическую раскладку.
// Частоты неизвестных генотипов не используются как веса вариантов.
export function crossByColor(mother, father) {
  const m=candidates(mother.id,mother.mask), f=candidates(father.id,father.mask);
  if (!m.length || !f.length) throw new Error('Выберите допустимое сочетание окраса и маски.');
  const unique=new Map();
  for (const a of m) for (const b of f) {
    const results=cross(a,b).sort((a,b)=>b.probability-a.probability||a.key.localeCompare(b.key));
    const signature=JSON.stringify([...results].sort((a,b)=>a.key.localeCompare(b.key)));
    if(!unique.has(signature))unique.set(signature,{results});
  }
  return {variants:[...unique.values()].sort((a,b)=>a.results.length-b.results.length)};
}

// Простой режим рассматривает только базовые окрасы, без признака маски.
export function possibleColors(motherId, fatherId) {
  const mothers=allGenotypes.filter(g=>phenotype(g).id===motherId);
  const fathers=allGenotypes.filter(g=>phenotype(g).id===fatherId);
  if(!mothers.length||!fathers.length)throw new Error('Выберите окрасы обоих родителей.');
  const ids=new Set();
  for(const mother of mothers)for(const father of fathers)
    for(const row of cross(mother,father))ids.add(row.key.split(':')[0]);
  return colors.filter(color=>ids.has(color.id)).map(color=>color.id);
}
