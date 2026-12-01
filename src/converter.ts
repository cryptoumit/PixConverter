import { checkAnimationBudget, decodeAnimation, encodeAnimation, readGifMetadata, readPngAnimationMetadata, readWebpAnimationMetadata, type Animation, type AnimationFormat, type AnimationMetadata } from './animation';

export type Format = 'PNG' | 'APNG' | 'JPEG' | 'WEBP' | 'GIF' | 'BMP' | 'AVIF' | 'HEIC' | 'SVG';
export type ImageInfo = { format: Format; width: number; height: number; preview: string; svgText?: string; decodedBlob?: Blob; animated?: boolean; animation?: AnimationMetadata; unsupportedAnimation?: boolean };
const MIME: Record<Format,string> = { PNG:'image/png', APNG:'image/apng', JPEG:'image/jpeg', WEBP:'image/webp', GIF:'image/gif', BMP:'image/bmp', AVIF:'image/avif', HEIC:'image/heic', SVG:'image/svg+xml' };
export const ext: Record<Format,string> = { PNG:'png', APNG:'png', JPEG:'jpg', WEBP:'webp', GIF:'gif', BMP:'bmp', AVIF:'avif', HEIC:'heic', SVG:'svg' };

export function detectRasterFormat(bytes: Uint8Array): Format | null {
  const head = [...bytes];
  if (String.fromCharCode(...head.slice(0,6))==='GIF87a' || String.fromCharCode(...head.slice(0,6))==='GIF89a') return 'GIF';
  if (head[0]===0x89 && head[1]===0x50 && head[2]===0x4e && head[3]===0x47) return 'PNG';
  if (head[0]===0xff && head[1]===0xd8) return 'JPEG';
  if (String.fromCharCode(...head.slice(0,4))==='RIFF' && String.fromCharCode(...head.slice(8,12))==='WEBP') return 'WEBP';
  if (head[0]===0x42&&head[1]===0x4d) return 'BMP';
  if (String.fromCharCode(...head.slice(4,8))==='ftyp' && /avif|avis/.test(String.fromCharCode(...head.slice(8,16)))) return 'AVIF';
  if (String.fromCharCode(...head.slice(4,8))==='ftyp' && /heic|heif|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1/.test(String.fromCharCode(...head.slice(8,16)))) return 'HEIC';
  return null;
}

export function detectHeifSequence(bytes: Uint8Array) {
  if(String.fromCharCode(...bytes.slice(4,8))!=='ftyp') return false;
  for(let offset=8;offset+4<=bytes.length;offset+=4){
    if(offset===12)continue;
    if(String.fromCharCode(...bytes.slice(offset,offset+4))==='msf1')return true;
  }
  return false;
}

export async function inspect(file: File): Promise<ImageInfo> {
  if (file.size > 150 * 1024 * 1024) throw new Error('This file is over the 150 MB safety limit.');
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  let format = detectRasterFormat(buf);
  if (format==='BMP') {
    const {decodeBmp}=await import('./bmp');
    const decoded=decodeBmp(new Uint8Array(await file.arrayBuffer()));
    const canvas=createProcessingCanvas(decoded.width,decoded.height),context=getProcessingContext(canvas);
    if(!context)throw new Error('Your browser could not start image processing.');
    const pixels=new Uint8ClampedArray(decoded.width*decoded.height*4);pixels.set(decoded.data);
    context.putImageData(new ImageData(pixels,decoded.width,decoded.height),0,0);
    const decodedBlob=await canvasToBlob(canvas,'image/png');
    return {format,width:decoded.width,height:decoded.height,preview:URL.createObjectURL(decodedBlob),decodedBlob};
  }
  if (format==='HEIC') {
    const header=new Uint8Array(await file.slice(0,128).arrayBuffer());
    if(detectHeifSequence(header))throw new Error('HEIF image sequences are not supported yet. Choose a still HEIC/HEIF image.');
    const {decodeHeif,rgbaToPng}=await import('./heic');
    const decoded=await decodeHeif(file);
    if(decoded.width*decoded.height>100_000_000) throw new Error('This image is too large to safely process.');
    const decodedBlob=await rgbaToPng(decoded.width,decoded.height,decoded.data);
    return {format,width:decoded.width,height:decoded.height,preview:URL.createObjectURL(decodedBlob),decodedBlob};
  }
  if (format) {
    let animation:AnimationMetadata|undefined, unsupportedAnimation=false;
    if(format==='GIF') animation=readGifMetadata(new Uint8Array(await file.arrayBuffer()));
    else if(format==='PNG') { const meta=readPngAnimationMetadata(new Uint8Array(await file.arrayBuffer())); if(meta&&meta.frameCount>1){animation=meta;format='APNG';} }
    else if(format==='WEBP') animation=readWebpAnimationMetadata(new Uint8Array(await file.arrayBuffer()))||undefined;
    else if(format==='AVIF' && new TextDecoder().decode(new Uint8Array(await file.slice(0,64).arrayBuffer())).includes('avis')) unsupportedAnimation=true;
    if(animation)checkAnimationBudget(animation.width,animation.height,animation.frameCount);
    const bitmap = await createImageBitmap(file);
    const {width,height} = bitmap; bitmap.close();
    if (!width || !height || width*height > 100_000_000) throw new Error('This image is too large to safely process.');
    if(animation){if(animation.width && animation.height && (animation.width!==width || animation.height!==height)) throw new Error('Animation dimensions do not match the decoded image.'); animation={...animation,width,height};checkAnimationBudget(width,height,animation.frameCount);}
    return {format,width,height,preview:URL.createObjectURL(file),animated:!!animation&&animation.frameCount>1,animation,unsupportedAnimation};
  }
  const text = await file.text();
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) throw new Error('This file is not a supported PNG, JPEG, WebP, GIF, BMP, APNG, HEIC/HEIF, AVIF, or SVG image.');
  const doc = new DOMParser().parseFromString(text,'image/svg+xml');
  const svg = doc.documentElement;
  if (doc.querySelector('parsererror') || svg.localName !== 'svg') throw new Error('The SVG file is malformed.');
  if (doc.querySelector('script, foreignObject, iframe, object, embed, audio, video')) throw new Error('This SVG contains active or unsupported content.');
  if (doc.querySelector('style') && /@import|url\s*\(/i.test(Array.from(doc.querySelectorAll('style')).map(s=>s.textContent).join('\n'))) throw new Error('This SVG contains external styling and cannot be opened safely.');
  for (const el of Array.from(doc.querySelectorAll('*'))) for (const attr of Array.from(el.attributes)) {
    if (/^on/i.test(attr.name) || (/url\s*\(/i.test(attr.value)) || (['href','xlink:href'].includes(attr.name) && attr.value && (!attr.value.startsWith('data:image/') || /^data:image\/svg\+xml/i.test(attr.value)))) throw new Error('This SVG references scripts or external content and cannot be opened safely.');
  }
  const vb = svg.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
  const num = (s: string|null) => s ? Number.parseFloat(s) : NaN;
  const width = num(svg.getAttribute('width')) || (vb?.length===4 ? vb[2] : 0) || 800;
  const height = num(svg.getAttribute('height')) || (vb?.length===4 ? vb[3] : 0) || 600;
  if (width*height > 100_000_000) throw new Error('This SVG has dimensions that are too large to safely process.');
  const safeText = new XMLSerializer().serializeToString(doc);
  return {format:'SVG',width:Math.round(width),height:Math.round(height),preview:URL.createObjectURL(new Blob([safeText],{type:MIME.SVG})),svgText:safeText};
}

export function calculateDimensions(w:number,h:number, maxW:number,maxH:number, keep:boolean, upscale:boolean): [number, number] {
  if (!maxW && !maxH) return [w,h];
  if (!maxW) maxW = keep ? Math.round(maxH*w/h) : w;
  if (!maxH) maxH = keep ? Math.round(maxW*h/w) : h;
  if (keep) { const scale = Math.min(maxW/w,maxH/h); const safe = upscale ? scale : Math.min(1,scale); return [Math.max(1,Math.round(w*safe)),Math.max(1,Math.round(h*safe))]; }
  return [Math.max(1,upscale?maxW:Math.min(w,maxW)),Math.max(1,upscale?maxH:Math.min(h,maxH))];
}
type Canvas2D=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
type ProcessingCanvas=HTMLCanvasElement|OffscreenCanvas;
function createProcessingCanvas(width:number,height:number):ProcessingCanvas {
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(width,height);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;return canvas;
}
function getProcessingContext(canvas:ProcessingCanvas,options?:CanvasRenderingContext2DSettings):Canvas2D|null {
  return canvas.getContext('2d',options) as Canvas2D|null;
}
function canvasToBlob(canvas:ProcessingCanvas,type:string,quality?:number):Promise<Blob> {
  if('convertToBlob' in canvas)return canvas.convertToBlob({type,quality});
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not encode the converted image.')),type,quality));
}
async function readAsDataUrl(file:Blob) {
  return new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('Could not read image.'));r.readAsDataURL(file);});
}

async function firstFrameBlob(file:File) {
  const bitmap=await createImageBitmap(file);
  try {const canvas=createProcessingCanvas(bitmap.width,bitmap.height);const ctx=getProcessingContext(canvas);if(!ctx)throw new Error('Your browser could not start image processing.');ctx.drawImage(bitmap,0,0);return await canvasToBlob(canvas,'image/png');}
  finally {bitmap.close();}
}

function resizeAnimation(animation:Animation,target:AnimationFormat,opts:{quality:number;width:number;height:number;keep:boolean;upscale:boolean;background:string}) {
  const [width,height]=calculateDimensions(animation.width,animation.height,opts.width,opts.height,opts.keep,opts.upscale);
  if(width*height*animation.frames.length>20_000_000)throw new Error('Resizing would exceed the animation memory limit. Choose smaller dimensions.');
  const source=createProcessingCanvas(animation.width,animation.height);
  const sourceCtx=getProcessingContext(source);if(!sourceCtx)throw new Error('Your browser could not start image processing.');
  const output=createProcessingCanvas(width,height);
  const ctx=getProcessingContext(output);if(!ctx)throw new Error('Your browser could not start image processing.');
  const frames=animation.frames.map(frame=>{
    const imagePixels=new Uint8ClampedArray(frame.data.length);imagePixels.set(frame.data);
    sourceCtx.putImageData(new ImageData(imagePixels,animation.width,animation.height),0,0);
    ctx.clearRect(0,0,width,height);
    if(target==='GIF'){ctx.fillStyle=opts.background;ctx.fillRect(0,0,width,height);}
    ctx.drawImage(source,0,0,width,height);
    return {data:ctx.getImageData(0,0,width,height).data,delay:frame.delay};
  });
  return {...animation,width,height,frames};
}

async function singleFrameAnimation(file:File,info:ImageInfo,format:AnimationFormat):Promise<Animation> {
  let image:CanvasImageSource,bitmap:ImageBitmap|undefined,url:string|undefined,width:number,height:number;
  if(info.format==='SVG'){
    url=URL.createObjectURL(new Blob([info.svgText||await file.text()],{type:'image/svg+xml'}));const svg=new Image();svg.src=url;
    try{await svg.decode();}catch{URL.revokeObjectURL(url);throw new Error('This SVG could not be rendered by your browser.');}
    image=svg;width=info.width;height=info.height;
  }else{bitmap=await createImageBitmap(file);image=bitmap;width=bitmap.width;height=bitmap.height;}
  try { const canvas=createProcessingCanvas(width,height);const ctx=getProcessingContext(canvas);if(!ctx)throw new Error('Your browser could not start image processing.');ctx.drawImage(image,0,0);return {format,width,height,frames:[{data:ctx.getImageData(0,0,width,height).data,delay:100}],loopCount:0}; }
  finally {bitmap?.close();if(url)URL.revokeObjectURL(url);}
}

export async function convert(file:File, info:ImageInfo, target:Format, opts:{quality:number;width:number;height:number;keep:boolean;upscale:boolean;background:string}) {
  if(info.unsupportedAnimation)throw new Error('This animated image format is not supported yet. Convert a still image or choose a different source.');
  if((info.format==='HEIC'||info.format==='BMP')&&info.decodedBlob)file=new File([info.decodedBlob],file.name.replace(/\.(heic|heif|bmp)$/i,'.png'),{type:'image/png'});
  const canAnimate=target==='GIF'||target==='APNG'||target==='WEBP';
  if(info.animated&&info.animation){
    if(canAnimate){const animation=await decodeAnimation(file,info.format as AnimationFormat,info.animation);return encodeAnimation(resizeAnimation(animation,target as AnimationFormat,opts),target as AnimationFormat,opts.quality);}
    if(target==='SVG'){const still=await firstFrameBlob(file);file=new File([still],file.name.replace(/\.[^.]+$/,'')+'.png',{type:'image/png'});info={format:'PNG',width:info.width,height:info.height,preview:''};}
  } else if(target==='GIF'||target==='APNG') {
    const animation=await singleFrameAnimation(file,info,target);
    return encodeAnimation(resizeAnimation(animation,target,opts),target,opts.quality);
  }
  if (info.format==='SVG' && target==='SVG') return new Blob([info.svgText || await file.text()],{type:MIME.SVG});
  if (info.format!=='SVG' && target==='SVG') {
    const data = await readAsDataUrl(file);
    return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}" viewBox="0 0 ${info.width} ${info.height}"><image width="${info.width}" height="${info.height}" href="${data}" preserveAspectRatio="none"/></svg>`],{type:MIME.SVG});
  }
  const [w,h]=calculateDimensions(info.width,info.height,opts.width,opts.height,opts.keep,opts.upscale);
  let image:CanvasImageSource, bitmap:ImageBitmap|undefined, svgUrl:string|undefined;
  if (info.format==='SVG') {
    svgUrl=URL.createObjectURL(new Blob([info.svgText!],{type:MIME.SVG}));
    const svgImage=new Image(); svgImage.src=svgUrl;
    try { await svgImage.decode(); image=svgImage; }
    catch { URL.revokeObjectURL(svgUrl); throw new Error('This SVG could not be rendered by your browser.'); }
  } else { bitmap=await createImageBitmap(file); image=bitmap; }
  const canvas=createProcessingCanvas(w,h);
  const ctx=getProcessingContext(canvas,{alpha:target!=='JPEG'}); if (!ctx) { bitmap?.close(); if(svgUrl)URL.revokeObjectURL(svgUrl); throw new Error('Your browser could not start image processing.'); }
  if(target==='JPEG'){ctx.fillStyle=opts.background;ctx.fillRect(0,0,w,h);}
  ctx.drawImage(image,0,0,w,h); bitmap?.close(); if(svgUrl)URL.revokeObjectURL(svgUrl);
  const blob=await canvasToBlob(canvas,MIME[target],opts.quality/100);
  if(blob.type!==MIME[target]) throw new Error(`${target} encoding is unavailable in this browser.`);
  return blob;
}

export function zipStore(files:{name:string;blob:Blob}[]) {
  const enc=new TextEncoder(); const chunks:Uint8Array[]=[]; const central:Uint8Array[]=[]; let offset=0;
  const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
  const crc=(a:Uint8Array)=>{let c=0xffffffff;for(const b of a)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  const put=(view:DataView,pos:number,val:number,size:number)=>size===2?view.setUint16(pos,val,true):view.setUint32(pos,val,true);
  return (async()=>{
    for(const f of files){const name=enc.encode(f.name), data=new Uint8Array(await f.blob.arrayBuffer()), sum=crc(data);const local=new Uint8Array(30+name.length);const lv=new DataView(local.buffer);put(lv,0,0x04034b50,4);put(lv,4,20,2);put(lv,6,0,2);put(lv,8,0,2);put(lv,14,sum,4);put(lv,18,data.length,4);put(lv,22,data.length,4);put(lv,26,name.length,2);local.set(name,30);chunks.push(local,data);const c=new Uint8Array(46+name.length);const cv=new DataView(c.buffer);put(cv,0,0x02014b50,4);put(cv,4,20,2);put(cv,6,20,2);put(cv,8,0,2);put(cv,10,0,2);put(cv,16,sum,4);put(cv,20,data.length,4);put(cv,24,data.length,4);put(cv,28,name.length,2);put(cv,42,offset,4);c.set(name,46);central.push(c);offset+=local.length+data.length;}
    const size=central.reduce((a,c)=>a+c.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);put(v,0,0x06054b50,4);put(v,8,files.length,2);put(v,10,files.length,2);put(v,12,size,4);put(v,16,offset,4);return new Blob([...chunks,...central,end].map(c=>c.slice().buffer as ArrayBuffer),{type:'application/zip'});
  })();
}
