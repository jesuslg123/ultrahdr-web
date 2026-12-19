'use strict';
const $=id=>document.getElementById(id),files={original:null,edited:null},urls={};let resultUrl=null,busy=false,version=0;
function clearResult(){if(resultUrl)URL.revokeObjectURL(resultUrl);resultUrl=null;$('result').hidden=true;}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function update(){ $('generate').disabled=busy||!files.original||!files.edited;$('generate').textContent=busy?'Preparando tu foto…':'Crear foto final';$('reset').hidden=!files.original&&!files.edited; }
async function select(key,file){if(busy)return;const ticket=++version;clearResult();message('');if(!file)return;
 if(file.size>100*1024*1024){message('El límite es de 100 MB por foto.',true);return;}
 try{const header=new Uint8Array(await file.slice(0,2).arrayBuffer());if(ticket!==version)return;if(header[0]!==255||header[1]!==216)throw Error('Selecciona un archivo JPEG (.jpg o .jpeg).');
 files[key]=file;const zone=$('zone-'+key);zone.querySelector('.filename').textContent=`${file.name} · ${(file.size/1048576).toFixed(1)} MB`;
 if(urls[key])URL.revokeObjectURL(urls[key]);urls[key]=URL.createObjectURL(file);const img=zone.querySelector('img');img.src=urls[key];img.hidden=false;zone.querySelector('svg').style.display='none';zone.querySelector('.hint').textContent='Pulsa o arrastra otra para cambiar';update();
 }catch(e){message(e.message,true);}}
for(const key of ['original','edited']){const zone=$('zone-'+key);$(key).addEventListener('change',e=>select(key,e.target.files[0]));
 for(const event of ['dragenter','dragover'])zone.addEventListener(event,e=>{e.preventDefault();if(!busy)zone.classList.add('over');});
 for(const event of ['dragleave','drop'])zone.addEventListener(event,e=>{e.preventDefault();zone.classList.remove('over');});
 zone.addEventListener('drop',e=>{if(e.dataTransfer.files.length!==1){message('Arrastra una sola foto en cada zona.',true);return;}select(key,e.dataTransfer.files[0]);});}
window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('drop',e=>e.preventDefault());
$('generate').addEventListener('click',async()=>{if(busy||!files.original||!files.edited)return;busy=true;clearResult();message('Leyendo y verificando las dos fotos…');update();document.querySelectorAll('input').forEach(i=>i.disabled=true);let worker;
 try{if(files.original===files.edited)throw Error('Elige la original y su versión editada.');const [original,edited]=await Promise.all([files.original.arrayBuffer(),files.edited.arrayBuffer()]);
 const result=await new Promise((resolve,reject)=>{worker=new Worker('worker.js');worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);worker.onerror=()=>reject(Error('No se ha podido procesar la foto. Inténtalo de nuevo en un navegador actualizado.'));worker.postMessage({original,edited},[original,edited]);});
 resultUrl=URL.createObjectURL(new Blob([result.bytes],{type:'image/jpeg'}));$('download').href=resultUrl;$('download').download=files.edited.name.replace(/\.[^.]+$/,'')+'_metadatos.jpg';
 const i=result.info;$('result-info').textContent=`Imagen editada sin recomprimir. ${i.count} bloques de metadatos originales recuperados${i.hdr?', incluidos los datos Ultra HDR':''}.`;
 const notes=[];if(!i.depth)notes.push('No se ha identificado profundidad estándar. El ajuste de desenfoque no está garantizado.');if(i.c2pa)notes.push('C2PA conservado; su firma no valida los píxeles editados.');$('notes').textContent=notes.join('\n');$('result').hidden=false;message('');$('download').focus();
 }catch(e){message(e.message,true);}finally{worker?.terminate();busy=false;document.querySelectorAll('input').forEach(i=>i.disabled=false);update();}});
$('reset').addEventListener('click',()=>{if(busy)return;version++;for(const key of ['original','edited']){files[key]=null;$(key).value='';if(urls[key])URL.revokeObjectURL(urls[key]);delete urls[key];const z=$('zone-'+key);z.querySelector('img').hidden=true;z.querySelector('img').removeAttribute('src');z.querySelector('svg').style.display='';z.querySelector('.hint').textContent='Arrastra aquí o pulsa para elegir';z.querySelector('.filename').textContent=key==='original'?'El JPEG de la cámara':'Tu versión de Gimp u otro editor';}clearResult();message('');update();$('original').focus();});
