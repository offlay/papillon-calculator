import test from 'node:test';import assert from 'node:assert/strict';
import jpeg from '../supabase/functions/submissions/vendor/jpeg-js/index.js';
import {processPhoto} from '../supabase/functions/submissions/media.js';
test('Фото перепаковывается без EXIF, превью не превышает 640 пикселей',async()=>{
 const width=800,height=600,pixels=new Uint8Array(width*height*4);for(let i=0;i<pixels.length;i+=4){pixels[i]=140;pixels[i+1]=80;pixels[i+2]=30;pixels[i+3]=255;}
 const input=jpeg.encode({width,height,data:pixels,exifBuffer:new Uint8Array([69,120,105,102,0,0,1,2,3,4])},84).data;
 const result=await processPhoto(new File([input],'x.jpg',{type:'image/jpeg'}));
 const full=jpeg.decode(new Uint8Array(await result.full.arrayBuffer()),{useTArray:true}),preview=jpeg.decode(new Uint8Array(await result.preview.arrayBuffer()),{useTArray:true});
 assert.equal(full.width,800);assert.equal(full.exifBuffer,undefined);assert.equal(preview.width,640);assert.ok(result.preview.size<result.full.size);
});
test('Одних стартовых байтов JPEG недостаточно',async()=>{await assert.rejects(processPhoto(new File([new Uint8Array([255,216,255,0,0,0,0,0,0,0,0,0])],'x.jpg',{type:'image/jpeg'})),/прочитать JPEG/);});
