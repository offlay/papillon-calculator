export function storageBytes(bytes){
  if(bytes<1000)return `${bytes} Б`;
  if(bytes<1e6)return `${(bytes/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})} КБ`;
  if(bytes<1e9)return `${(bytes/1e6).toLocaleString('ru-RU',{maximumFractionDigits:1})} МБ`;
  return `${(bytes/1e9).toLocaleString('ru-RU',{maximumFractionDigits:2})} ГБ`;
}
export function storageSummary(data){
  const bytes=Number(data.bytes),limit=Number(data.referenceBytes);
  if(!Number.isFinite(bytes)||bytes<0||!Number.isFinite(limit)||limit<=0)throw new Error('Не удалось получить размер хранилища.');
  const percent=bytes/limit*100;
  const severity=percent>=95?'critical':percent>=80?'warning':'normal';
  return {used:storageBytes(bytes),limit:storageBytes(limit),percent,bar:Math.min(percent,100),severity,
    warning:severity==='critical'?'Место почти закончилось. Проверьте расход в Supabase до новых загрузок.':severity==='warning'?'Хранилище заполнено более чем на 80%. Пора проверить запас места.':'Запас места есть.'};
}
