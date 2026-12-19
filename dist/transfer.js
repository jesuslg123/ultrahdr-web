/* JPEG metadata transplant. No decoding, recompression, uploads or dependencies. */
(function (scope) {
'use strict';
const enc=new TextEncoder();
const starts=(a,s)=>enc.encode(s).every((v,i)=>a[i]===v);
const meta=k=>(k>=224&&k<=239)||k===254;
function join(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;for(const p of parts){out.set(p,pos);pos+=p.length;}return out;}
function parse(d){
 if(d[0]!==255||d[1]!==216)throw Error('Selecciona una foto JPEG (.jpg o .jpeg).');
 const seg=[];let p=2;
 while(p<d.length){const s=p;if(d[p]!==255)throw Error('El JPEG contiene un marcador inválido.');while(d[p]===255)p++;
 const k=d[p++];if(k===217){seg.push({k,s,e:p,v:d.subarray(p,p)});return seg;}
 if(k===0||k===216||(k>=208&&k<=215)||p+2>d.length)throw Error('El JPEG está dañado.');
 const n=d[p]*256+d[p+1],e=p+n;if(n<2||e>d.length)throw Error('El JPEG está incompleto.');
 seg.push({k,s,e,v:d.subarray(p+2,e)});p=e;
 if(k===218){while(true){let q=d.indexOf(255,p);if(q<0)throw Error('El JPEG está incompleto.');let r=q+1;while(d[r]===255)r++;if(r>=d.length)throw Error('El JPEG está incompleto.');if(d[r]===0||(d[r]>=208&&d[r]<=215))p=r+1;else{p=q;break;}}}
 }throw Error('Falta el final de la imagen JPEG.');
}
function size(segs){const s=segs.find(s=>[192,193,194].includes(s.k));if(!s||s.v.length<5)throw Error('JPEG no compatible. Usa baseline o progresivo.');return [s.v[3]*256+s.v[4],s.v[1]*256+s.v[2]];}
function orientation(segs){const s=segs.find(s=>starts(s.v,'Exif\0\0'));if(!s)return 1;
 const t=s.v.subarray(6),v=new DataView(t.buffer,t.byteOffset,t.byteLength),le=starts(t,'II');
 const off=v.getUint32(4,le),n=v.getUint16(off,le);for(let i=0;i<n;i++){const p=off+2+i*12;if(v.getUint16(p,le)===274&&v.getUint16(p+2,le)===3&&v.getUint32(p+4,le)===1)return v.getUint16(p+8,le);}return 1;
}
function patch(raw,oldPos,newPos,oldEnd,newEnd,original){
 const out=new Uint8Array(raw),v=new DataView(out.buffer),t=8,le=starts(out.subarray(t),'II');
 if(!le&&!starts(out.subarray(t),'MM'))throw Error('El índice MPF no es válido.');
 if(v.getUint16(t+2,le)!==42)throw Error('El índice MPF no es válido.');
 const off=v.getUint32(t+4,le),n=v.getUint16(t+off,le);
 for(let i=0;i<n;i++){const p=t+off+2+12*i;if(v.getUint16(p,le)!==0xB002)continue;
 const count=v.getUint32(p+4,le),value=v.getUint32(p+8,le);
 if(v.getUint16(p+2,le)!==7||count%16||t+value+count>out.length)throw Error('La tabla MPF no es válida.');
 for(let j=0;j<count/16;j++){const ep=t+value+j*16,sz=v.getUint32(ep+4,le),offset=v.getUint32(ep+8,le);
 if(j===0&&offset===0)v.setUint32(ep+4,newEnd,le);
 else{const absolute=oldPos+t+offset;if(absolute<oldEnd||absolute+sz>original.length)throw Error('No se pueden reubicar los datos auxiliares de este JPEG.');const next=absolute+newEnd-oldEnd-newPos-t;if(next<0||next>0xffffffff)throw Error('Referencia MPF fuera de rango.');v.setUint32(ep+8,next,le);}}
 }return out;
}
function transfer(original,edited){
 const a=parse(original),b=parse(edited),as=size(a),bs=size(b);
 if(as[0]!==bs[0]||as[1]!==bs[1])throw Error(`El tamaño debe coincidir. Original: ${as.join(' × ')}; editada: ${bs.join(' × ')}.`);
 if(orientation(a)!==orientation(b))throw Error('La orientación EXIF debe coincidir en ambas fotos.');
 let cursor=0;const parts=[];for(const s of b)if(meta(s.k)){parts.push(edited.subarray(cursor,s.s));cursor=s.e;}
 parts.push(edited.subarray(cursor,b.at(-1).e));const image=join(parts),metadata=a.filter(s=>meta(s.k));
 const oldEnd=a.at(-1).e,newEnd=image.length+metadata.reduce((n,s)=>n+s.e-s.s,0),prefix=[];let pos=2;
 for(const s of metadata){let raw=original.subarray(s.s,s.e);
 if(starts(s.v,'http://ns.adobe.com/xap/1.0/\0')){
 const xml=new TextDecoder().decode(s.v.subarray(29));
 // GContainer normally uses Primary Length=0. Explicit lengths need rewriting.
 for(const tag of xml.match(/<[^!?][^>]*>/g)||[])if(/\b[\w.-]+:Semantic\s*=\s*["']Primary["']/.test(tag)){
 const length=tag.match(/\b[\w.-]+:Length\s*=\s*["'](\d+)["']/);if(length&&Number(length[1])!==0)throw Error('Este contenedor usa una longitud primaria explícita y todavía no es compatible.');
 }}
 if(s.k===226&&starts(s.v,'MPF\0'))raw=patch(raw,s.s,pos,oldEnd,newEnd,original);
 prefix.push(raw);pos+=raw.length;
 }
 const result=join([image.subarray(0,2),...prefix,image.subarray(2),original.subarray(oldEnd)]);
 if(parse(result).at(-1).e!==newEnd)throw Error('No se ha podido verificar el archivo final.');
 const text=new TextDecoder().decode(join(metadata.map(s=>s.v)));
 return {bytes:result,info:{count:metadata.length,aux:original.length-oldEnd,hdr:text.includes('http://ns.adobe.com/hdr-gain-map/')||text.includes('urn:iso:std:iso:ts:21496'),depth:text.includes('http://ns.google.com/photos/1.0/depthmap/')||text.includes('http://ns.google.com/photos/dd/1.0/'),portrait:text.includes('Portrait'),c2pa:text.includes('c2pa')}};
}
const api={transfer,parse,size,orientation};scope.JpegTransfer=api;if(typeof module!=='undefined')module.exports=api;
})(typeof self!=='undefined'?self:globalThis);
