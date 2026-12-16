import jpeg from './vendor/jpeg-js/index.js';
export async function processPhoto(file){
 if(file.type!=='image/jpeg')throw new Error('Фото должно пройти подготовку в форме перед отправкой.');
 let decoded;
 try{decoded=jpeg.decode(new Uint8Array(await file.arrayBuffer()),{useTArray:true,tolerantDecoding:false,maxResolutionInMP:3,maxMemoryUsageInMB:64});}
 catch{throw new Error('Не удалось прочитать JPEG. Выберите фотографию заново.');}
 const {width,height,data}=decoded;
 if(!width||!height||width>1600||height>1600)throw new Error('Подготовленное фото должно быть не больше 1600 пикселей.');
 // Construct new pixel-only objects: do not carry EXIF or other input metadata forward.
 const full=jpeg.encode({width,height,data},84).data;
 const scale=Math.min(1,640/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 const pixels=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const sx=Math.min(width-1,(x+.5)/scale-.5),sy=Math.min(height-1,(y+.5)/scale-.5),x0=Math.max(0,Math.floor(sx)),y0=Math.max(0,Math.floor(sy)),x1=Math.min(x0+1,width-1),y1=Math.min(y0+1,height-1),fx=Math.max(0,sx-x0),fy=Math.max(0,sy-y0),out=(y*w+x)*4;
   for(let c=0;c<3;c++)pixels[out+c]=Math.round((data[(y0*width+x0)*4+c]*(1-fx)+data[(y0*width+x1)*4+c]*fx)*(1-fy)+(data[(y1*width+x0)*4+c]*(1-fx)+data[(y1*width+x1)*4+c]*fx)*fy);
   pixels[out+3]=255;
 }
 const preview=jpeg.encode({width:w,height:h,data:pixels},76).data;
 return {full:new File([full],'photo.jpg',{type:'image/jpeg'}),preview:new File([preview],'preview.jpg',{type:'image/jpeg'})};
}
