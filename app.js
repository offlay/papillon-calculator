import {withTimeout} from './runtime.js?v=55';
import {loadPhotoBlob} from './photo-loader.js?v=55';
import {storageSummary,storageBytes} from './storage-usage.js?v=51';
import {articles} from './articles.js?v=50';
import {colors,loci,phenotype,phenotypeKey,phenotypeInfo,cross,crossByColor,possibleColors} from './genetics.js?v=22';
import * as api from './api.js?v=55';

const $=(selector,root=document)=>root.querySelector(selector);
const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];
const main=$('#main');
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const image=(name,alt='',className='')=>`<img src="assets/${name}.png" alt="${escapeHTML(alt)}" class="${className}" loading="lazy">`;
const colorOptions=(selected='',blank=true)=>(blank?'<option value="">Выберите окрас</option>':'')+colors.map(c=>`<option value="${c.id}" ${selected===c.id?'selected':''}>${c.title}</option>`).join('');
const option=(value,label,selected)=>`<option value="${value}" ${selected===value?'selected':''}>${label}</option>`;
const breadcrumb=(label,parent=null)=>`<nav class="breadcrumb" aria-label="Хлебные крошки"><a href="#/">Главная</a><span class="breadcrumb-separator" aria-hidden="true">/</span>${parent?`<a href="${parent.href}">${escapeHTML(parent.label)}</a><span class="breadcrumb-separator" aria-hidden="true">/</span>`:''}<span aria-current="page">${escapeHTML(label)}</span></nav>`;
const notice=(text,type='')=>`<div class="notice ${type}">${text}</div>`;
const formatPercent=n=>Number.isInteger(n)?String(n):n.toLocaleString('ru-RU',{maximumFractionDigits:2});
let routeVersion=0;
const photoPages=new WeakMap();
let cleanup=()=>{};
const formMemory={genetic:{},simple:{}};

function colorCard(c){return `<a class="color-card" href="#/color/${c.id}"><div class="color-art ${c.tone}">${image(c.portrait||c.image,c.title)}${c.masked||c.hasMaskVariant?'<span class="color-chip">Есть вариант с маской</span>':''}</div><div class="color-card-copy"><h3>${c.title}</h3><p>${c.subtitle}</p></div></a>`;}
function home(){
  main.innerHTML=`<div class="container"><section class="hero"><div class="hero-art hero-art-custom"><img class="hero-illustration" src="assets/hero-dogs-1280.webp" srcset="assets/hero-dogs-640.webp 640w, assets/hero-dogs-1280.webp 1280w" sizes="(max-width: 520px) calc(100vw - 40px), (max-width: 800px) 45vw, 580px" decoding="async" alt="Папийон и фален со спиралью ДНК и палитрой окрасов" fetchpriority="high" width="1536" height="1024"></div><div class="hero-copy"><span class="eyebrow">Справочник окрасов</span><h1>Вся палитра<br>одной <em>породы.</em></h1><p>Разбираемся в окрасах папийонов и фаленов</p><div class="button-row"><a class="button" href="#/colors">Изучить окрасы</a><a class="button button-outline" href="#/calculator">Рассчитать потомство</a></div></div></section><section class="section"><div class="section-head"><div><span class="eyebrow">Знакомимся с окрасами</span><h2>Окрасы в деталях</h2><p>Выберите окрас, чтобы узнать больше и посмотреть примеры.</p></div><a class="text-link" href="#/colors">Все окрасы</a></div><div class="color-grid">${colors.map(colorCard).join('')}</div></section><section class="section"><div class="feature-grid"><div class="feature-card"><span class="feature-symbol" aria-hidden="true">⌘</span><span class="eyebrow">Наследование</span><h2>Калькулятор окрасов</h2><p>Выберите окрасы родителей или укажите известные аллели. Два режима для разных исходных данных.</p><a class="button button-small" href="#/calculator">Открыть калькулятор</a></div><div class="feature-card green"><span class="feature-symbol" aria-hidden="true">▧</span><span class="eyebrow">Живые примеры</span><h2>Фотобаза окрасов</h2><p>Фотографии помогают увидеть, как меняется окрас. Каждый пример проходит ручную проверку.</p><a class="button button-small button-outline" href="#/gallery">Посмотреть фотобазу</a></div></div></section><section class="contribute-banner"><div><h2>Добавим в палитру вашу собаку?</h2><p>Поделитесь фото щенка или взрослой собаки. Вместе соберём наглядную базу окрасов.</p></div><a class="button" href="#/submit">Предложить фото</a></section></div>`;
}
function colorList(){main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Окрасы')}<span class="eyebrow">Код бабочки</span><h1>Окрасы папийонов и фаленов</h1><p>Как различать окрасы, как они наследуются и меняются с возрастом.</p></div><section class="section"><div class="color-grid">${colors.map(colorCard).join('')}</div></section></div>`;}
function article(id){
  const c=colors.find(c=>c.id===id);if(!c)return notFound();
  main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb(c.title,{label:'Окрасы',href:'#/colors'})}</div><header class="article-header"><div><span class="eyebrow">${c.subtitle}</span><h1>${c.title}</h1></div><div class="article-image ${c.tone}">${image(c.image,c.title)}</div>${articles[id]?'':`<p class="article-description">${c.description}</p>`}</header><div class="article-layout section"><article class="article-content">${articles[id]||`<span class="eyebrow">Об окрасе</span><h2>Здесь будет подробная статья</h2><p class="muted">Материал ещё готовится. Иллюстрация и название уже доступны; разделы ниже появятся после подготовки текста.</p>${[['Как выглядит','Характерные особенности и отличия от похожих окрасов.'],['Как меняется с возрастом','На что обратить внимание на фотографиях щенка и взрослой собаки.'],['Как наследуется','Генетическая основа, скрытое носительство и примеры скрещиваний.']].map(([h,p])=>`<div class="article-placeholder"><h3>${h}</h3><p>${p}</p></div>`).join('')}`}</article><aside class="panel article-aside"><h3>Исследуйте дальше</h3><p class="muted">От внешнего окраса к возможному потомству.</p><a class="button button-small" href="#/calculator?color=${c.id}">Калькулятор по окрасам</a><a class="text-link" href="#/calculator/genetic">Генетический калькулятор</a>${c.id==='dy'||c.id==='red'?`<a class="text-link" href="#/color/${c.id==='dy'?'red':'dy'}">Другой тип бело-рыжего</a>`:''}</aside></div><section class="section"><div class="section-head"><div><h2>Фотопримеры</h2><p>Щенки и взрослые собаки с этим окрасом.</p></div><a class="text-link" href="#/submit?color=${c.id}">Предложить фото</a></div><div id="article-photos" class="loading">Загружаем примеры…</div></section></div>`;
  $('#article-photos').className='';photoPager($('#article-photos'),{color:id});
}
function emptyGallery(){return `<div class="empty-state">${image('placeholder')}<h3>Здесь появятся реальные примеры</h3><p>Пока опубликованных фотографий нет. Можно предложить фото щенка, взрослой собаки или оба снимка.</p><a class="button button-small button-outline" href="#/submit">Предложить первый пример</a></div>`;}
function photoPair(row,urls=null,full=false,showCredit=true){const pics=[['puppy','Щенок'],['adult','Взрослая собака']].filter(([kind])=>row[kind+'_path']);return `<div class="photo-pair ${pics.length===1?'single':''}">${pics.map(([kind,label])=>`<figure class="photo-frame"><img data-image-src="${escapeHTML(urls?.[kind]||api.publicImage((!full&&row[kind+'_preview_path'])||row[kind+'_path']))}" alt="${escapeHTML(row.dog_name)}, ${label.toLowerCase()}" loading="eager" decoding="async" data-photo-id="${row.id}" data-kind="${kind}" data-private="${urls?'1':'0'}"><div class="photo-load-error" role="status"><span>Загружаем фото…</span><button class="button button-small button-outline retry-photo" type="button" hidden>Повторить загрузку</button></div><figcaption>${label} · ${escapeHTML(row[kind+'_age'])}</figcaption></figure>`).join('')}</div>${showCredit&&row.photo_credit?`<p class="photo-credit">Автор фото / питомник: ${escapeHTML(row.photo_credit)}</p>`:''}`;}
function renderPhotos(target,rows,append=false){
  if(!append)target.innerHTML=rows.length?'<div class="gallery-grid"></div>':'<div class="empty-state"><h3>По этим условиям ничего не найдено</h3><p>Попробуйте выбрать другой окрас или изменить фильтры.</p></div>';
  const grid=$('.gallery-grid',target);if(!grid)return;
  grid.insertAdjacentHTML('beforeend',rows.map(row=>{const c=colors.find(c=>c.id===row.color_id);return `<article class="photo-card">${photoPair(row,null,false,false)}<div class="photo-card-copy"><span class="badge ${row.evidence==='verified'?'verified':''}">${row.evidence==='verified'?'Подтверждено генетическим тестом':'Со слов владельца'}</span><h3>${escapeHTML(row.dog_name)}</h3><p class="photo-caption-meta">Владелец: ${escapeHTML(row.owner_name)}</p><p class="photo-caption-meta">${c?.title||''}${row.mask?' · с маской':''}</p><p class="photo-caption-credit">${row.photo_credit?'Фото: '+escapeHTML(row.photo_credit):'&nbsp;'}</p><div class="photo-caption-actions"><button class="photo-open" data-photo-id="${row.id}">Рассмотреть фото <span aria-hidden="true">↗</span></button></div></div></article>`;}).join(''));
  $$('button[data-photo-id]:not([data-bound])',target).forEach(button=>{
    button.dataset.bound='1';button.addEventListener('click',()=>{
      const row=rows.find(r=>r.id===button.dataset.photoId);if(!row)return;
      $('#photo-dialog-title').textContent=row.dog_name;
      $('#photo-dialog-body').innerHTML=photoPair(row,null,true)+`<p class="section-spacer">Владелец: ${escapeHTML(row.owner_name)}</p>`;
      $('#photo-dialog').showModal();
    });
  });
}
function photoPager(target,filters={},onProgress=()=>{}){
  const state={offset:0,busy:false,version:routeVersion};photoPages.set(target,state);
  target.innerHTML='<div class="loading">Загружаем примеры…</div>';
  async function next(){
    if(state.busy)return;state.busy=true;
    const button=$('.load-more',target);if(button){button.disabled=true;button.textContent='Загружаем…';}
    try{
      const batch=await api.gallery({...filters,offset:state.offset,limit:13});
      if(state.version!==routeVersion||photoPages.get(target)!==state)return;
      const rows=batch.slice(0,12),append=state.offset>0;
      $('.photo-pagination',target)?.remove();renderPhotos(target,rows,append);state.offset+=rows.length;
      onProgress(state.offset,batch.length>12);
      if(batch.length>12){
        target.insertAdjacentHTML('beforeend','<div class="photo-pagination"><button class="button button-outline load-more" type="button">Показать ещё</button></div>');
        $('.load-more',target).addEventListener('click',next);
      }
    }catch(error){
      if(state.version!==routeVersion||photoPages.get(target)!==state)return;
      if(!state.offset)target.innerHTML='';
      $('.photo-pagination',target)?.remove();
      target.insertAdjacentHTML('beforeend','<div class="photo-pagination"><p role="status">Не удалось загрузить фото.</p><button class="button button-outline load-more" type="button">Повторить загрузку</button></div>');
      $('.load-more',target).addEventListener('click',next);
    }finally{state.busy=false;}
  }
  next();
}
function gallery(){main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Фотобаза')}<span class="eyebrow">Реальные собаки, реальные окрасы</span><h1>Фотобаза окрасов</h1><p>Смотрите, как выглядит окрас в разном возрасте. Фото публикуются после проверки модератором.</p></div><div class="filter-bar"><label>Окрас<select id="gallery-color"><option value="">Все окрасы</option>${colorOptions('',false)}</select></label><label>Маска<select id="gallery-mask"><option value="">Все варианты</option><option value="1">Есть</option><option value="0">Нет</option></select></label><label>Подтверждение<select id="gallery-evidence"><option value="">Все примеры</option><option value="verified">Генетический тест</option><option value="owner">Со слов владельца</option></select></label><label>Фотографии<select id="gallery-age"><option value="">Любой возраст</option><option value="puppy">Есть фото щенка</option><option value="adult">Есть фото взрослой</option><option value="both">Есть оба фото</option></select></label></div><div id="gallery-status" class="status-line" role="status"></div><section id="gallery-content" class="section loading">Загружаем примеры…</section></div>`;
  const update=()=>{
    $('#gallery-status').textContent='';
    photoPager($('#gallery-content'),{color:$('#gallery-color').value,mask:$('#gallery-mask').value,evidence:$('#gallery-evidence').value,age:$('#gallery-age').value},(count,more)=>{$('#gallery-status').textContent=count?`${more?'Показано':'Найдено'} примеров: ${count}`:'';});
  };
  $$('.filter-bar select').forEach(select=>select.addEventListener('change',update));
  $('#gallery-content').classList.remove('loading');update();
}
const alleleLabels={DY:'DY · рыжий соболь',SY:'SY · зачернённый соболь',BS:'BS · хаунд-триколор',at:'BB (aᵗ) · классический триколор',a:'a · рецессивный чёрный',Em:'Em · маска',E:'E · без маски',e:'e · рецессивный рыжий',Kb:'Kb · доминантный чёрный',k:'k · разрешает A'};
function geneticFields(prefix){return Object.entries(loci).map(([locus,alleles])=>`<div class="locus-row"><div class="locus-label"><strong>Локус ${locus}</strong><small>${{A:'Агути',E:'Маска / рыжий',K:'Чёрный'}[locus]}</small></div>${[0,1].map(i=>`<div class="field"><label for="${prefix}-${locus}-${i}">Аллель ${i+1}</label><select id="${prefix}-${locus}-${i}" name="${prefix}-${locus}-${i}" required><option value="">Выберите</option>${alleles.map(a=>option(a,alleleLabels[a],formMemory.genetic[`${prefix}-${locus}-${i}`])).join('')}</select></div>`).join('')}</div>`).join('');}
function simpleFields(prefix,initial){return `<div class="field"><label for="${prefix}-color">Окрас</label><select id="${prefix}-color" name="${prefix}-color" required>${colorOptions(formMemory.simple[`${prefix}-color`]||initial)}</select><button class="visual-picker-button text-link" type="button" data-pick-color="${prefix}">Выбрать по иллюстрации</button></div>`;}

function calculator(genetic=false,params=new URLSearchParams()){
  const initial=colors.some(c=>c.id===params.get('color'))?params.get('color'):'';
  main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Калькуляторы')}<span class="eyebrow">Наследование окрасов</span><h1>Калькулятор окрасов</h1><p>${genetic?'Укажите известные аллели матери и отца. Расчёт использует генетическую модель исходного калькулятора.':'Выберите окрасы родителей, чтобы увидеть возможные окрасы щенков.'}</p></div><nav class="tabs" aria-label="Режим расчёта"><a href="#/calculator" ${!genetic?'aria-current="page"':''}>По окрасам</a><a href="#/calculator/genetic" ${genetic?'aria-current="page"':''}>Генетический</a></nav><form id="calculator-form"><div class="parent-grid">${[['mother','Мать'],['father','Отец']].map(([prefix,label])=>`<section class="panel"><div class="parent-header"><h2>${label}</h2>${genetic?'<span>Генотип</span>':''}</div>${genetic?geneticFields(prefix):simpleFields(prefix,prefix==='mother'?initial:'')}<div id="${prefix}-preview" class="parent-preview">${image('placeholder')}<div><strong>Выберите ${genetic?'все аллели':'окрас'}</strong><p>Здесь появится иллюстрация окраса.</p></div></div></section>`).join('')}</div><div class="calc-actions"><button class="button" type="submit">Рассчитать окрасы щенков</button><button class="button button-outline" type="reset">Сбросить</button></div></form><div id="calc-results" aria-live="polite"></div><details class="help-details"><summary>Как читать результаты?</summary><p>${genetic?'Для каждого родителя перебираются варианты гамет по локусам A, E и K, затем все сочетания гамет. Генотипы потомства группируются по окрасу.':'Список включает окрасы, возможные у этой пары с учётом скрытого носительства. Не все перечисленные окрасы обязательно появятся в одном помёте.'}</p>${genetic?'<p>Вероятность относится к каждому щенку отдельно и не гарантирует такое соотношение в одном помёте.</p>':''}</details></div>`;
  const form=$('#calculator-form');
  const read=prefix=>genetic?Object.fromEntries(Object.keys(loci).map(locus=>[locus,[0,1].map(i=>$(`#${prefix}-${locus}-${i}`).value)])):{id:$(`#${prefix}-color`).value};
  function update(prefix){
    const target=$(`#${prefix}-preview`);let p;
    try{if(genetic)p=phenotype(read(prefix));else{const g=read(prefix);if(!g.id)throw new Error();p={id:g.id,mask:false};}const info=phenotypeInfo(phenotypeKey(p));target.innerHTML=image(info.image,info.label)+`<div><strong>${info.label}</strong><p>${genetic?Object.entries(read(prefix)).map(([k,v])=>`${k}: ${v.join('/')}`).join(' · '):info.subtitle}</p></div>`;}catch{target.innerHTML=image('placeholder')+`<div><strong>Выберите ${genetic?'все аллели':'окрас'}</strong><p>Здесь появится иллюстрация окраса.</p></div>`;}
  }
  ['mother','father'].forEach(update);
  $$('[data-pick-color]',form).forEach(button=>button.addEventListener('click',()=>{
    const prefix=button.dataset.pickColor;
    $('#photo-dialog-title').textContent='Выберите окрас '+(prefix==='mother'?'матери':'отца');
    $('#photo-dialog-body').innerHTML='<div class="color-picker-grid">'+colors.map(c=>`<button type="button" class="color-card picker-card" data-select-color="${c.id}"><span class="color-art ${c.tone}">${image(c.portrait||c.image,c.title)}</span><span class="color-card-copy"><strong>${c.title}</strong><small>${c.subtitle}</small></span></button>`).join('')+'</div>';
    $$('[data-select-color]',$('#photo-dialog-body')).forEach(tile=>tile.addEventListener('click',()=>{$(`#${prefix}-color`).value=tile.dataset.selectColor;$(`#${prefix}-color`).dispatchEvent(new Event('change',{bubbles:true}));$('#photo-dialog').close();}));
    $('#photo-dialog').showModal();
  }));
  form.addEventListener('change',event=>{update(event.target.id.startsWith('mother')?'mother':'father');$$('select',form).forEach(s=>formMemory[genetic?'genetic':'simple'][s.name]=s.value);if($('#calc-results').innerHTML)$('#calc-results').innerHTML=notice('Данные родителей изменились. Рассчитайте результат заново.','warning');});
  form.addEventListener('reset',()=>{formMemory[genetic?'genetic':'simple']={};requestAnimationFrame(()=>{$$('select',form).forEach(s=>s.selectedIndex=0);['mother','father'].forEach(update);$('#calc-results').innerHTML='';});});
  form.addEventListener('submit',async event=>{
    event.preventDefault();const button=$('button[type=submit]',form);button.disabled=true;button.textContent='Рассчитываем…';
    const version=routeVersion;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(version!==routeVersion)return;
    try{
      const result=genetic?{results:cross(read('mother'),read('father'))}:{ids:possibleColors(read('mother').id,read('father').id)};
      const renderRows=rows=>rows.map(row=>{const info=phenotypeInfo(row.key);return `<div class="result-row">${image(info.image,info.label)}<div><h3>${info.label}</h3><div class="probability-bar" aria-hidden="true"><span style="width:${row.probability}%"></span></div><a href="#/color/${info.id}">Об окрасе и фотопримеры</a></div><strong>${formatPercent(row.probability)}%</strong></div>`;}).join('');
      if(genetic){
        $('#calc-results').innerHTML=`<section class="results"><span class="eyebrow">Результат расчёта</span><h2>Возможные окрасы щенков</h2>${renderRows(result.results)}<p class="status-line">Теоретические вероятности. Фактический состав помёта может отличаться.</p></section>`;
      }else{
        const keys=result.ids.map(id=>id+':0');
        $('#calc-results').innerHTML=`<section class="results"><h2>Возможные окрасы щенков</h2><div class="color-grid possible-colors">${keys.map(key=>{const info=phenotypeInfo(key);return `<a class="color-card" href="#/color/${info.id}"><div class="color-art">${image(info.image,info.label)}</div><div class="color-card-copy"><h3>${info.label}</h3><p>Об окрасе и фотопримеры</p></div></a>`;}).join('')}</div></section>`;
      }
      $('#announcement').textContent='Расчёт готов.';$('#calc-results').scrollIntoView({behavior:'smooth',block:'start'});
    }catch(error){$('#calc-results').innerHTML=notice(escapeHTML(error.message),'error');}
    finally{button.disabled=false;button.textContent='Рассчитать окрасы щенков';}
  });
}
function uploadCard(kind,title){return `<div class="upload-card"><h3>${title}</h3><p>Необязательно · JPG, PNG, WebP до 12 МБ</p><div class="field"><label class="sr-only" for="${kind}-photo">${title}</label><input id="${kind}-photo" name="${kind}" type="file" accept="image/jpeg,image/png,image/webp"></div><img id="${kind}-preview" class="upload-preview" hidden alt="Предпросмотр выбранного фото"><div class="field"><label for="${kind}-age">Возраст на фото</label><input id="${kind}-age" name="${kind}_age" maxlength="60" placeholder="${kind==='puppy'?'Например, 3 месяца':'Например, 2 года'}" disabled></div></div>`;}
function submitPage(params){
  const color=colors.some(c=>c.id===params.get('color'))?params.get('color'):'';
  main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Предложить фото')}<span class="eyebrow">Пополняем фотобазу вместе</span><h1>Ваша собака — часть палитры</h1><p>Добавьте фото щенка, взрослой собаки или оба снимка одной собаки. Регистрация не нужна.</p></div>${!api.connected?notice('Предварительный просмотр: база ещё не подключена. Форму можно заполнить и посмотреть фотографии, но отправка пока недоступна.','warning'):''}<div class="form-layout section"><form id="submission-form"><h2>Окрас и подпись</h2><div class="two-col"><div class="field"><label for="submission-color">Окрас *</label><select id="submission-color" name="color_id" required>${colorOptions(color)}</select></div><div class="field"><label for="submission-mask">Маска</label><select id="submission-mask" name="mask"><option value="0">Нет</option><option value="1">Есть</option></select></div></div><div class="two-col"><div class="field"><label for="dog-name">Кличка *</label><input id="dog-name" name="dog_name" required maxlength="100" autocomplete="off"></div><div class="field"><label for="owner-name">Владелец *</label><input id="owner-name" name="owner_name" required maxlength="100" autocomplete="name"><small>Имя, которое будет опубликовано под фото.</small></div></div><div class="field"><label for="photo-credit">Автор фото / питомник</label><input id="photo-credit" name="photo_credit" maxlength="150" autocomplete="off"><small>Необязательно. Если заполнено, покажем под фото.</small></div><h2>Фотографии</h2><p class="muted">Нужен хотя бы один снимок. Если загружаете два — это должна быть одна и та же собака.</p><div class="two-col">${uploadCard('puppy','Фото щенка')}${uploadCard('adult','Фото взрослой собаки')}</div><h2>Генетический тест</h2><div class="upload-card"><h3>Есть результат теста?</h3><p>По желанию · PDF, JPG, PNG или WebP до 10 МБ. Документ увидит только модератор.</p><div class="field"><label class="sr-only" for="test-file">Результат генетического теста</label><input id="test-file" name="test" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div><p>До проверки окрас будет отмечен как указанный владельцем. Модератор самостоятельно назначит метку подтверждения.</p></div><div class="field"><label for="contact-email">Email для уточнений *</label><input id="contact-email" name="contact_email" type="email" required maxlength="254" autocomplete="email"><small>Не публикуется. Нужен модератору, если возникнут вопросы.</small></div><div class="field"><label for="comment">Комментарий модератору · необязательно</label><textarea id="comment" name="comment" maxlength="2000" rows="3" placeholder="Например, какие локусы проверены в тесте"></textarea><small>Не публикуется.</small></div><div class="honeypot" aria-hidden="true"><label for="website">Сайт<input id="website" name="website" tabindex="-1" autocomplete="off"></label></div><label class="check-label"><input name="consent" type="checkbox" required><span>Я имею право передать эти фотографии и разрешаю их публикацию в фотобазе вместе с кличкой, возрастом собаки и указанными именем владельца и авторством фото. Согласен(на) на хранение email и теста для модерации.</span></label><div id="submission-status" role="status"></div><button class="button" type="submit" ${!api.connected?'disabled':''}>Отправить на модерацию</button></form><aside class="form-aside"><span class="eyebrow">Как это работает</span><h3>Сначала проверка, затем публикация</h3><p>Модератор проверит категорию окраса, фотографии и подписи.</p><ul><li>Можно прислать только одно фото.</li><li>Возраст указывается для каждого снимка.</li><li>Кличка и имя владельца будут видны всем.</li><li>Генетический тест и email останутся закрытыми.</li></ul><span class="badge">Со слов владельца</span><p class="section-spacer">Эта метка используется, если генотип не подтверждён проверенным тестом.</p><span class="badge verified">Подтверждено генетическим тестом</span><p class="section-spacer">Назначается модератором после подтверждения генотипа; файл может быть предоставлен отдельно.</p></aside></div></div>`;
  const form=$('#submission-form'),urls=[];
  function syncMask(){const c=colors.find(c=>c.id===$('#submission-color').value);$('#submission-mask').disabled=!c?.masked;if(!c?.masked)$('#submission-mask').value='0';}
  syncMask();$('#submission-color').addEventListener('change',syncMask);
  for(const kind of ['puppy','adult'])$(`#${kind}-photo`).addEventListener('change',event=>{const file=event.target.files[0],preview=$(`#${kind}-preview`),age=$(`#${kind}-age`);if(preview.dataset.url)URL.revokeObjectURL(preview.dataset.url);preview.hidden=true;age.disabled=!file;age.required=Boolean(file);if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){event.target.value='';age.disabled=true;age.required=false;$('#submission-status').innerHTML=notice('Выберите JPG, PNG или WebP размером до 12 МБ.','error');return;}const url=URL.createObjectURL(file);urls.push(url);preview.src=url;preview.dataset.url=url;preview.hidden=false;$('#submission-status').innerHTML='';});
  cleanup=()=>urls.forEach(url=>URL.revokeObjectURL(url));
  form.addEventListener('submit',async event=>{event.preventDefault();if(!api.connected)return;const button=$('button[type=submit]',form),status=$('#submission-status');const data=new FormData(form);if(!data.get('puppy')?.size&&!data.get('adult')?.size){status.innerHTML=notice('Добавьте хотя бы одну фотографию.','error');return;}const test=data.get('test');if(test?.size>10*1024*1024){status.innerHTML=notice('Размер генетического теста должен быть не больше 10 МБ.','error');return;}button.disabled=true;button.textContent='Подготавливаем фотографии…';const version=routeVersion;try{for(const kind of ['puppy','adult']){const file=data.get(kind);if(file?.size)data.set(kind,await api.compressPhoto(file));else data.delete(kind);}data.set('mask',$('#submission-mask').value);button.textContent='Отправляем…';await api.submitExample(data);if(version!==routeVersion)return;status.innerHTML=notice('Спасибо! Пример отправлен на модерацию. Фотографии появятся в базе после одобрения.','success');form.reset();$$('.upload-preview',form).forEach(img=>img.hidden=true);['puppy','adult'].forEach(k=>{$(`#${k}-age`).disabled=true;$(`#${k}-age`).required=false;});syncMask();cleanup();status.scrollIntoView({behavior:'smooth',block:'center'});}catch(error){if(version===routeVersion)status.innerHTML=notice(escapeHTML(error.message),'error');}finally{button.disabled=false;button.textContent='Отправить на модерацию';}});
}
async function moderation(){
  if(!api.connected){main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Модерация')}<h1>Модерация фотобазы</h1></div><div class="section">${notice('Закрытый раздел подготовлен, но Supabase ещё не подключён. Вход и реальные заявки появятся после настройки базы.','warning')}<div class="panel"><h3>Две роли с личным входом</h3><p><strong>Администратор:</strong> проверка материалов и управление модераторами.</p><p><strong>Модератор:</strong> проверка фото, подписей и генетических тестов, одобрение или отклонение заявок.</p><p class="muted">История действий сохраняет автора и время проверки. Публичного демонстрационного входа нет.</p></div></div></div>`;return;}
  if(!api.getSession())return loginPage();
  main.innerHTML='<div class="container loading">Проверяем доступ…</div>';const version=routeVersion;
  try{const role=await api.role();if(version!==routeVersion)return;main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Модерация')}<div class="section-head"><div><span class="eyebrow">${role==='admin'?'Администратор':'Модератор'}</span><h1>Проверка материалов</h1></div><button class="button button-small button-outline" id="logout">Выйти</button></div><div class="chips" role="group" aria-label="Статус заявок"><button class="chip" data-status="pending" aria-pressed="true">Ожидают проверки</button><button class="chip" data-status="approved" aria-pressed="false">Опубликованные</button><button class="chip" data-status="rejected" aria-pressed="false">Отклонённые</button></div></div><div class="field"><label for="moderation-search">Найти по кличке</label><input id="moderation-search" type="search" maxlength="100" autocomplete="off"></div><div id="moderation-status" role="status"></div><div id="moderation-queue" class="section"></div>${role==='admin'?'<section class="panel section"><h2>Модераторы</h2><div id="moderator-list"></div><form id="invite-form"><div class="field"><label for="invite-email">Email нового модератора</label><input id="invite-email" type="email" required autocomplete="email"></div><button class="button button-small" type="submit">Пригласить модератора</button></form><div id="invite-status" role="status"></div></section>':''}${role==='admin'?'<section class="panel storage-panel" aria-labelledby="storage-heading"><div class="section-head"><h2 id="storage-heading">Место для фотографий</h2><button class="button button-small button-outline" id="refresh-storage" type="button">Обновить</button></div><div id="storage-usage" role="status">Проверяем занятое место…</div><button class="button button-small button-outline" id="prepare-previews" type="button">Подготовить превью старых фото</button><p id="preview-status" role="status"></p></section>':''}</div>`;
    $('#logout').addEventListener('click',async()=>{await api.logout();loginPage();});
    const refreshUsage=async()=>{
      if(role!=='admin'||version!==routeVersion)return;
      const button=$('#refresh-storage');button.disabled=true;
      try{
        const data=await api.moderate('storage-usage',null),summary=storageSummary(data);
        if(version!==routeVersion)return;
        const labels={'incoming-photos':'Закрытые оригиналы','public-photos':'Опубликованные копии','genetic-tests':'Закрытые генетические тесты'};
        $('#storage-usage').innerHTML=`<p class="storage-total"><strong>${summary.used}</strong> из ориентира ${summary.limit} · ${summary.percent.toLocaleString('ru-RU',{maximumFractionDigits:1})}%</p><progress class="storage-progress ${summary.severity}" max="100" value="${summary.bar}" aria-label="Занятое место"></progress><p class="storage-warning ${summary.severity}">${summary.warning}</p><dl class="storage-breakdown">${data.buckets.map(b=>`<div><dt>${escapeHTML(labels[b.id]||b.id)}</dt><dd>${storageBytes(Number(b.bytes))}</dd></div>`).join('')}</dl><p class="muted storage-note">Учтены все файлы проекта, включая закрытые оригиналы, опубликованные копии и тесты. Ориентир — 1 ГБ тарифа Free. Это текущий объём файлов; расход за расчётный период и другие ограничения проверяйте в Supabase.</p><a class="text-link" href="https://supabase.com/dashboard/org/jfnrixpkfmzxkxjkaamb/usage" target="_blank" rel="noopener noreferrer">Открыть расход в Supabase</a><p class="muted storage-note">Обновлено: ${new Date(data.checkedAt).toLocaleString('ru-RU')}</p>`;
      }catch(error){if(version===routeVersion)$('#storage-usage').innerHTML=notice('Не удалось проверить занятое место. Нажмите «Обновить» или проверьте расход в Supabase.','warning');}
      finally{if(version===routeVersion)button.disabled=false;}
    };
    if(role==='admin'){
      $('#refresh-storage').addEventListener('click',refreshUsage);
      $('#prepare-previews').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{let result;do{if(version!==routeVersion)return;$('#preview-status').textContent='Подготавливаем лёгкие копии…';result=await api.moderate('generate-previews',null);}while(!result.done);$('#preview-status').textContent='Превью готовы.';refreshUsage();}catch(error){if(version===routeVersion)$('#preview-status').textContent=error.message;}finally{button.disabled=false;}});
    }
    let status='pending',offset=0,requestNumber=0,searchTimer;
    const load=async()=>{
      const number=++requestNumber,currentStatus=status,currentOffset=offset,target=$('#moderation-queue');
      target.innerHTML='<p class="loading">Загружаем заявки…</p>';
      try{
        const rows=await api.queue(currentStatus,{offset:currentOffset,search:$('#moderation-search').value});
        if(version!==routeVersion||number!==requestNumber)return;
        await renderQueue(target,rows.slice(0,12),currentStatus,load);
        if(offset||rows.length>12){target.insertAdjacentHTML('beforeend',`<div class="button-row photo-pagination"><button class="button button-small button-outline" id="queue-prev" ${offset?'':'disabled'}>Назад</button><span>Страница ${Math.floor(offset/12)+1}</span><button class="button button-small button-outline" id="queue-next" ${rows.length>12?'':'disabled'}>Дальше</button></div>`);$('#queue-prev').onclick=()=>{offset=Math.max(0,offset-12);load();};$('#queue-next').onclick=()=>{offset+=12;load();};}
        refreshUsage();
        api.moderate('cleanup',null).then(result=>{if(version===routeVersion&&number===requestNumber&&result.pending)$('#moderation-status').innerHTML=notice('Некоторые файлы ещё удаляются. Повторите обновление позже.','warning');}).catch(()=>{});
      }catch(error){if(version===routeVersion&&number===requestNumber)target.innerHTML=notice(escapeHTML(error.message),'error');}
    };
    $$('[data-status]').forEach(b=>b.addEventListener('click',()=>{status=b.dataset.status;offset=0;$$('[data-status]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));load();}));
    $('#moderation-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{offset=0;load();},300);});
    cleanup=()=>clearTimeout(searchTimer);await load();
    if(role==='admin'&&version===routeVersion){await renderModerators();$('#invite-form').addEventListener('submit',async e=>{e.preventDefault();const button=$('button',e.target);button.disabled=true;try{await api.inviteModerator($('#invite-email').value);$('#invite-status').innerHTML=notice('Приглашение отправлено. Роль модератора назначена.','success');e.target.reset();await renderModerators();}catch(error){$('#invite-status').innerHTML=notice(escapeHTML(error.message),'error');}finally{button.disabled=false;}});}
  }catch(error){if(version===routeVersion)loginPage(error.message);}
}
function loginPage(error=''){main.innerHTML=`<div class="container"><div class="page-top">${breadcrumb('Вход для модераторов')}<h1>Закрытая редакция</h1><p>Личный вход для проверки фотографий и документов.</p></div><form class="panel login-panel" id="login-form"><h2>Войти</h2><div class="field"><label for="login-email">Email</label><input id="login-email" type="email" required autocomplete="username"></div><div class="field"><label for="login-password">Пароль</label><input id="login-password" type="password" required autocomplete="current-password"></div><div id="login-status" role="status">${error?notice(escapeHTML(error),'error'):''}</div><button class="button" type="submit">Войти</button></form></div>`;$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const button=$('button',e.target);button.disabled=true;try{await api.login($('#login-email').value,$('#login-password').value);await moderation();}catch(error){$('#login-status').innerHTML=notice(escapeHTML(error.message),'error');}finally{button.disabled=false;}});}
async function renderModerators(){const target=$('#moderator-list');try{const rows=await api.listModerators();if(!target.isConnected)return;target.innerHTML=rows.map(r=>`<div class="section-head"><p>${escapeHTML(r.email)} <span class="badge">${r.role==='admin'?'Администратор':'Модератор'}</span></p>${r.role!=='admin'?`<button class="button button-small button-outline" data-remove-mod="${r.user_id}">Отключить</button>`:''}</div>`).join('');$$('[data-remove-mod]',target).forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Отключить доступ этого модератора?'))return;try{await api.removeModerator(button.dataset.removeMod);await renderModerators();}catch(error){$('#invite-status').innerHTML=notice(escapeHTML(error.message),'error');}}));}catch(error){target.innerHTML=notice(escapeHTML(error.message),'error');}}
async function renderQueue(target,rows,status,reload){
  if(!rows.length){target.innerHTML='<div class="empty-state"><h3>Заявок пока нет</h3><p>В этой категории нет материалов для проверки.</p></div>';return;}
  target.innerHTML=rows.map(row=>`<article class="moderation-card" data-id="${row.id}"><span class="badge">${new Date(row.created_at).toLocaleDateString('ru-RU')}</span><h2>${escapeHTML(row.dog_name)}</h2><div class="private-photos loading">Загружаем фото…</div><dl><dt>Владелец</dt><dd>${escapeHTML(row.owner_name)}</dd><dt>Email (закрытый)</dt><dd>${escapeHTML(row.contact_email)}</dd><dt>Комментарий</dt><dd>${escapeHTML(row.comment)||'Нет'}</dd><dt><label for="mod-evidence-${row.id}">Основание</label></dt><dd><div class="field evidence-control"><select id="mod-evidence-${row.id}" class="mod-evidence"><option value="owner" ${row.evidence!=='verified'?'selected':''}>Со слов владельца</option><option value="verified" ${row.evidence==='verified'?'selected':''}>Подтверждено генетическим тестом</option></select><button class="button button-small button-outline save-evidence" type="button">Сохранить основание</button></div></dd></dl><div class="field"><label for="mod-color-${row.id}">Категория окраса</label><select id="mod-color-${row.id}" class="mod-color">${colorOptions(row.color_id,false)}</select></div><label class="check-label"><input class="mod-mask" type="checkbox" ${row.mask?'checked':''}>Есть маска</label>${row.test_path?'<button class="button button-small button-outline view-test">Открыть тест (закрытый)</button>':''}<div class="two-col"><div class="field"><label for="mod-dog-${row.id}">Кличка</label><input id="mod-dog-${row.id}" class="mod-dog" value="${escapeHTML(row.dog_name)}" maxlength="100" required></div><div class="field"><label for="mod-owner-${row.id}">Владелец</label><input id="mod-owner-${row.id}" class="mod-owner" value="${escapeHTML(row.owner_name)}" maxlength="100" required></div></div><div class="field"><label for="mod-credit-${row.id}">Автор фото / питомник</label><input id="mod-credit-${row.id}" class="mod-credit" value="${escapeHTML(row.photo_credit)}" maxlength="150"></div>${['puppy','adult'].filter(k=>row[k+'_path']).map(k=>`<div class="field"><label for="mod-${k}-${row.id}">Возраст: ${k==='puppy'?'щенок':'взрослая собака'}</label><input id="mod-${k}-${row.id}" class="mod-${k}-age" value="${escapeHTML(row[k+'_age'])}" maxlength="60" required></div>`).join('')}<div class="moderation-actions"><button class="button approve">${status==='approved'?'Сохранить изменения':'Одобрить и опубликовать'}</button><button class="button button-danger reject">${status==='approved'?'Снять с публикации':'Отклонить'}</button></div><div class="moderation-actions">${row.puppy_path&&row.adult_path?'<button class="button button-small button-outline delete-photo" data-kind="puppy">Удалить фото щенка</button><button class="button button-small button-outline delete-photo" data-kind="adult">Удалить фото взрослой</button>':''}<button class="button button-small button-danger delete-example">Удалить пример</button></div><div class="card-status" role="status"></div><details class="help-details"><summary>История проверки</summary><div class="audit-log">Загружаем…</div></details></article>`).join('');
  for(const card of $$('.moderation-card',target)){
    const row=rows.find(r=>r.id===card.dataset.id);const version=routeVersion;
    api.privatePhotos(row).then(urls=>{if(version===routeVersion&&card.isConnected){$('.private-photos',card).classList.remove('loading');$('.private-photos',card).innerHTML=photoPair(row,urls);}}).catch(()=>{$('.private-photos',card).textContent='Не удалось загрузить фото.';});
    let historyLoaded=false;
    $('.help-details',card).addEventListener('toggle',async event=>{
      if(!event.currentTarget.open||historyLoaded)return;historyLoaded=true;
      try{const data=await api.moderate('history',row.id);if(card.isConnected)$('.audit-log',card).innerHTML=data.length?data.map(x=>`<p>${escapeHTML(new Date(x.created_at).toLocaleString('ru-RU'))} · ${escapeHTML(x.actor_email)} · ${escapeHTML(x.action)}<br>${escapeHTML(x.reason)}</p>`).join(''):'Проверок ещё не было.';}
      catch{historyLoaded=false;if(card.isConnected)$('.audit-log',card).textContent='Не удалось загрузить историю. Откройте её ещё раз.';}
    });
    $('.view-test',card)?.addEventListener('click',async()=>{const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;try{const url=await api.privateImage(row.id,'test');if(tab)tab.location=url;else throw new Error('Разрешите открытие новой вкладки для просмотра теста.');}catch(error){tab?.close();$('.card-status',card).innerHTML=notice(escapeHTML(error.message),'error');}});
    function syncMask(){const c=colors.find(c=>c.id===$('.mod-color',card).value);$('.mod-mask',card).disabled=!c?.masked;if(!c?.masked)$('.mod-mask',card).checked=false;}syncMask();$('.mod-color',card).addEventListener('change',syncMask);
    async function act(action){const reason='';if(!$$('input[required]',card).every(input=>input.reportValidity()))return;$$('.moderation-actions button',card).forEach(b=>b.disabled=true);try{await api.moderate(action,row.id,{reason,color_id:$('.mod-color',card).value,mask:$('.mod-mask',card).checked,dog_name:$('.mod-dog',card).value,owner_name:$('.mod-owner',card).value,photo_credit:$('.mod-credit',card).value,puppy_age:$('.mod-puppy-age',card)?.value||null,adult_age:$('.mod-adult-age',card)?.value||null,verified:$('.mod-evidence',card).value==='verified'});await reload();}catch(error){$('.card-status',card).innerHTML=notice(escapeHTML(error.message),'error');$$('.moderation-actions button',card).forEach(b=>b.disabled=false);}}
    $('.save-evidence',card).addEventListener('click',async event=>{
      const button=event.currentTarget;button.disabled=true;
      try{await api.moderate('set-evidence',row.id,{evidence:$('.mod-evidence',card).value});row.evidence=$('.mod-evidence',card).value;$('.card-status',card).innerHTML=notice('Основание сохранено. Другие правки можно сохранить отдельно.','success');}
      catch(error){$('.card-status',card).innerHTML=notice(escapeHTML(error.message),'error');}finally{if(card.isConnected)button.disabled=false;}
    });
    async function deleteMedia(kind){
      const message=kind==='example'?'Удалить весь пример вместе с фотографиями и приложенным тестом? Это действие нельзя отменить.':'Удалить это фото из примера и хранилища? Это действие нельзя отменить.';
      if(!confirm(message))return;
      $$('.moderation-actions button',card).forEach(b=>b.disabled=true);
      try{const result=await api.moderate('delete-media',row.id,{kind});await reload();if(result.cleanupPending)$('#moderation-status').innerHTML=notice('Пример обновлён. Удаление файлов пока не завершено — обновите очередь, чтобы повторить.','warning');}
      catch(error){$('.card-status',card).innerHTML=notice(escapeHTML(error.message),'error');$$('.moderation-actions button',card).forEach(b=>b.disabled=false);}
    }
    $$('.delete-photo',card).forEach(button=>button.addEventListener('click',()=>deleteMedia(button.dataset.kind)));
    $('.delete-example',card).addEventListener('click',()=>deleteMedia('example'));
    $('.approve',card).addEventListener('click',()=>act('approve'));$('.reject',card).addEventListener('click',()=>act('reject'));
  }
}
function passwordPage(){main.innerHTML=`<div class="container"><div class="page-top"><h1>Добро пожаловать в редакцию</h1><p>Задайте пароль для личного входа.</p></div><form id="password-form" class="panel login-panel"><div class="field"><label for="new-password">Пароль — минимум 12 символов</label><input id="new-password" type="password" required minlength="12" autocomplete="new-password"></div><div id="password-status" role="status"></div><button class="button" type="submit">Сохранить пароль</button></form></div>`;$('#password-form').addEventListener('submit',async e=>{e.preventDefault();try{await api.setPassword($('#new-password').value);location.hash='/moderation';}catch(error){$('#password-status').innerHTML=notice(escapeHTML(error.message),'error');}});}
function notFound(){main.innerHTML=`<div class="container section"><div class="page-top"><h1>Страница не найдена</h1><p>Выберите окрас в справочнике или вернитесь на главную.</p><a class="button" href="#/colors">Все окрасы</a></div></div>`;}
function route(){
  cleanup();cleanup=()=>{};routeVersion++;$('#announcement').textContent='';
  const hash=location.hash.slice(1)||'/',[path,query='']=hash.split('?'),params=new URLSearchParams(query);
  const key=path.split('/')[1];$$('[data-nav]').forEach(a=>{const active=a.dataset.nav===key||(key==='color'&&a.dataset.nav==='colors');a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  document.title=(key==='color'&&colors.find(c=>c.id===path.split('/')[2])?colors.find(c=>c.id===path.split('/')[2]).title:key==='calculator'?'Калькулятор окрасов':key==='gallery'?'Фотобаза окрасов':key==='submit'?'Предложить фото':'Окрасы папийонов и фаленов')+' — Код бабочки';
  if(path==='/')home();else if(path==='/colors')colorList();else if(path.startsWith('/color/'))article(path.split('/')[2]);else if(path==='/gallery')gallery();else if(path==='/calculator')calculator(false,params);else if(path==='/calculator/genetic')calculator(true,params);else if(path==='/submit')submitPage(params);else if(path==='/moderation')moderation();else if(path==='/set-password')passwordPage();else notFound();
  window.scrollTo(0,0);main.focus({preventScroll:true});
}
$('.dialog-close').addEventListener('click',()=>$('#photo-dialog').close());
$('#photo-dialog').addEventListener('click',e=>{if(e.target===$('#photo-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('.skip-link').addEventListener('click',event=>{event.preventDefault();main.focus();main.scrollIntoView({block:'start'});});
const photoStates=new WeakMap(),photoQueue=[];let photosActive=0;
function photoMessage(img,text,failed=false){const frame=img.closest('.photo-frame');if(!frame)return;const message=frame.querySelector('.photo-load-error');message.hidden=!text;message.querySelector('span').textContent=text||'';message.querySelector('button').hidden=!failed;img.style.visibility=text?'hidden':'';}
function disposePhoto(img){const state=photoStates.get(img);if(!state)return;state.controller?.abort();if(state.url)URL.revokeObjectURL(state.url);photoStates.delete(img);}
function watchPhoto(img){
 if(!img.dataset.imageSrc||photoStates.has(img))return;
 const state={controller:null,url:null};photoStates.set(img,state);photoQueue.push({img,state});pumpPhotos();
}
function pumpPhotos(){
 while(photosActive<3&&photoQueue.length){
  const item=photoQueue.shift();if(!item.img.isConnected||photoStates.get(item.img)!==item.state)continue;
  photosActive++;showPhoto(item.img,item.state).finally(()=>{photosActive--;pumpPhotos();});
 }
}
async function showPhoto(img,state){
 try{
  photoMessage(img,'Загружаем фото…');state.controller=new AbortController();
  const blob=await loadPhotoBlob(img.dataset.imageSrc,{signal:state.controller.signal,refresh:img.dataset.private==='1'?()=>api.privateImage(img.dataset.photoId,img.dataset.kind):null});
  if(!img.isConnected||photoStates.get(img)!==state)return;
  state.url=URL.createObjectURL(blob);const decoded=new Image();
  await withTimeout(new Promise((resolve,reject)=>{decoded.onload=resolve;decoded.onerror=()=>reject(new Error('Не удалось показать фото.'));decoded.src=state.url;}),10000,'Не удалось показать фото.');
  if(img.isConnected&&photoStates.get(img)===state){img.src=state.url;photoMessage(img,'');}
 }catch(error){if(img.isConnected&&photoStates.get(img)===state)photoMessage(img,'Фото не загрузилось. Попробуйте ещё раз.',true);}

}
new MutationObserver(changes=>changes.forEach(change=>{
 for(const node of change.addedNodes)if(node.nodeType===1){if(node.matches('img'))watchPhoto(node);node.querySelectorAll('img').forEach(watchPhoto);}
 for(const node of change.removedNodes)if(node.nodeType===1){if(node.matches('img'))disposePhoto(node);node.querySelectorAll('img').forEach(disposePhoto);}
})).observe(document.body,{childList:true,subtree:true});
document.addEventListener('click',event=>{
 const button=event.target.closest?.('.retry-photo');if(!button)return;const img=button.closest('.photo-frame').querySelector('img');disposePhoto(img);watchPhoto(img);
});
api.consumeAuthCallback();window.addEventListener('hashchange',route);route();
