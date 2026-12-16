export async function loadPhotoBlob(source,{signal,refresh=null,timeout=15000}={}){
 let lastError;
 for(let attempt=0;attempt<2;attempt++){
  if(signal?.aborted)throw new Error('Загрузка отменена.');
  const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,timeout);
  try{
   let url=source;
   if(attempt){if(refresh)url=await refresh();else{const fresh=new URL(source);fresh.searchParams.set('retry',Date.now());url=fresh.href;}}
   const response=await fetch(url,{signal:controller.signal,credentials:'omit'});
   if(!response.ok)throw new Error('Не удалось загрузить фото.');
   const blob=await response.blob();if(!blob.size||blob.size>4*1024*1024)throw new Error('Неверный размер фото.');return blob;
  }catch(error){lastError=error;if(signal?.aborted)throw error;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
 throw lastError;
}
