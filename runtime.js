export function withTimeout(promise,ms,message){
  let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
export async function fetchJSON(url,options={},timeout=45000){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{const response=await fetch(url,{...options,signal:controller.signal});const data=await response.json().catch(error=>{if(controller.signal.aborted)throw error;return null;});return {response,data};}
  catch(error){if(controller.signal.aborted)throw new Error('Сервер долго не отвечает. Данные формы сохранены. Перед повторной отправкой уточните, не поступила ли заявка.');throw error;}
  finally{clearTimeout(timer);}
}
