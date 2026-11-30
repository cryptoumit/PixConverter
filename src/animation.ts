import { decodeAnimated as decodeGif } from '@discourse/gif';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import UPNG from '@pdf-lib/upng';
import type { WebPAnimationFrame } from 'wasm-webp';

export type AnimationFormat = 'GIF' | 'APNG' | 'WEBP';
export type AnimationFrame = { data: Uint8ClampedArray; delay: number };
export type Animation = { format: AnimationFormat; width: number; height: number; frames: AnimationFrame[]; loopCount: number };
export type AnimationMetadata = { width: number; height: number; frameCount: number; loopCount: number };
export const MAX_ANIMATION_FRAMES = 200;
export const MAX_ANIMATION_PIXELS = 20_000_000;

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32be = (b: Uint8Array, i: number) => (((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0);
const u32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const fourcc = (b: Uint8Array, i: number) => String.fromCharCode(b[i] ?? 0, b[i + 1] ?? 0, b[i + 2] ?? 0, b[i + 3] ?? 0);

export function readGifMetadata(bytes: Uint8Array): AnimationMetadata {
  if (bytes.length < 13 || !/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6)))) throw new Error('This GIF file is malformed.');
  const width = u16(bytes, 6), height = u16(bytes, 8), packed = bytes[10];
  if (!width || !height) throw new Error('This GIF has invalid dimensions.');
  let pos = 13 + ((packed & 0x80) ? 3 * (1 << ((packed & 7) + 1)) : 0), frameCount = 0, loopCount = 1;
  const skipBlocks = () => {
    while (pos < bytes.length) { const size = bytes[pos++]; if (size === 0) return; pos += size; }
    throw new Error('This GIF file is truncated.');
  };
  while (pos < bytes.length) {
    const marker = bytes[pos++];
    if (marker === 0x3b) break;
    if (marker === 0x2c) {
      if (pos + 9 > bytes.length) throw new Error('This GIF file is truncated.');
      const imageFlags = bytes[pos + 8]; pos += 9;
      if (imageFlags & 0x80) pos += 3 * (1 << ((imageFlags & 7) + 1));
      if (pos >= bytes.length) throw new Error('This GIF file is truncated.');
      pos++; skipBlocks(); frameCount++;
      if(frameCount>MAX_ANIMATION_FRAMES)throw new Error(`This animation exceeds the ${MAX_ANIMATION_FRAMES}-frame safety limit.`);
      continue;
    }
    if (marker === 0x21) {
      if (pos >= bytes.length) throw new Error('This GIF file is truncated.');
      const label = bytes[pos++];
      if (label === 0xff) {
        if (pos >= bytes.length) throw new Error('This GIF file is truncated.');
        const size = bytes[pos++]; if (pos + size > bytes.length) throw new Error('This GIF file is truncated.');
        const app = String.fromCharCode(...bytes.subarray(pos, pos + size)); pos += size;
        const blocks: number[] = [];
        while (pos < bytes.length) { const n = bytes[pos++]; if (!n) break; if (pos + n > bytes.length) throw new Error('This GIF file is truncated.'); blocks.push(...bytes.subarray(pos, pos + n)); pos += n; }
        if (app.startsWith('NETSCAPE2.0') && blocks[0] === 1 && blocks.length >= 3) loopCount = u16(Uint8Array.from(blocks), 1);
      } else skipBlocks();
      continue;
    }
    throw new Error('This GIF contains an invalid data block.');
  }
  if (!frameCount) throw new Error('This GIF does not contain any image frames.');
  return { width, height, frameCount, loopCount };
}

export function readPngAnimationMetadata(bytes: Uint8Array): AnimationMetadata | null {
  const signature = [137,80,78,71,13,10,26,10];
  if (bytes.length < 33 || signature.some((b,i)=>bytes[i]!==b)) return null;
  const width = u32be(bytes, 16), height = u32be(bytes, 20);
  let pos = 8, frameCount = 0, loopCount = 0;
  while (pos + 12 <= bytes.length) {
    const length = u32be(bytes, pos), type = fourcc(bytes, pos + 4);
    if (length > bytes.length - pos - 12) throw new Error('This PNG file is truncated.');
    if (type === 'acTL') { if (length < 8) throw new Error('This APNG animation header is malformed.'); frameCount = u32be(bytes, pos + 8); loopCount = u32be(bytes, pos + 12); }
    pos += length + 12;
    if (type === 'IEND') break;
  }
  if (!frameCount) return null;
  if (frameCount > MAX_ANIMATION_FRAMES) throw new Error(`This animation exceeds the ${MAX_ANIMATION_FRAMES}-frame safety limit.`);
  return {width,height,frameCount,loopCount};
}

export function readWebpAnimationMetadata(bytes: Uint8Array): AnimationMetadata | null {
  if (bytes.length < 12 || fourcc(bytes,0)!=='RIFF' || fourcc(bytes,8)!=='WEBP') return null;
  let pos=12, width=0, height=0, frameCount=0, loopCount=0;
  while (pos+8<=bytes.length) {
    const type=fourcc(bytes,pos), length=u32le(bytes,pos+4), payload=pos+8;
    if (length > bytes.length-payload) throw new Error('This WebP file is truncated.');
    if (type==='VP8X' && length>=10) { width=1+bytes[payload+4]+(bytes[payload+5]<<8)+(bytes[payload+6]<<16); height=1+bytes[payload+7]+(bytes[payload+8]<<8)+(bytes[payload+9]<<16); }
    if (type==='ANIM' && length>=6) loopCount=u16(bytes,payload+4);
    if (type==='ANMF') frameCount++;
    pos=payload+length+(length&1);
  }
  if (!frameCount) return null;
  if (frameCount > MAX_ANIMATION_FRAMES) throw new Error(`This animation exceeds the ${MAX_ANIMATION_FRAMES}-frame safety limit.`);
  if (!width || !height) throw new Error('This animated WebP has invalid dimensions.');
  return {width,height,frameCount,loopCount};
}

export function checkAnimationBudget(width:number,height:number,frameCount:number) {
  if (!Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > MAX_ANIMATION_FRAMES) throw new Error(`This animation must contain between 1 and ${MAX_ANIMATION_FRAMES} frames.`);
  if (!width || !height || width*height*frameCount > MAX_ANIMATION_PIXELS) throw new Error('This animation is too large to safely process. Reduce its dimensions or frame count.');
}

export async function decodeAnimation(file:File,format:AnimationFormat,metadata:AnimationMetadata):Promise<Animation> {
  checkAnimationBudget(metadata.width,metadata.height,metadata.frameCount);
  const bytes=await file.arrayBuffer(); let frames:AnimationFrame[]=[];
  if(format==='GIF') {
    const decoded=await decodeGif(bytes);
    try { frames=decoded.map(frame=>({data:new Uint8ClampedArray(frame.imageData.data),delay:Math.max(20,frame.duration)})); }
    finally { decoded.forEach(frame=>frame.free()); }
  } else if(format==='APNG') {
    const png=UPNG.decode(bytes), rgba=UPNG.toRGBA8(png);
    frames=rgba.map((data,index)=>({data:new Uint8ClampedArray(data),delay:Math.max(20,png.frames[index]?.delay||100)}));
  } else {
    const {decodeAnimation:decodeWebp}=await import('wasm-webp');
    const decoded=await decodeWebp(new Uint8Array(bytes),true);
    if(!decoded) throw new Error('This animated WebP could not be decoded.');
    frames=decoded.map(frame=>({data:new Uint8ClampedArray(frame.data),delay:Math.max(20,frame.duration)}));
  }
  if(frames.length!==metadata.frameCount) throw new Error('The animation frame count changed while decoding. Please try another file.');
  for(const frame of frames) if(frame.data.length!==metadata.width*metadata.height*4) throw new Error('This animation contains an unsupported partial frame.');
  return {format,width:metadata.width,height:metadata.height,frames,loopCount:metadata.loopCount};
}

function setWebpLoopCount(bytes:Uint8Array,loopCount:number) {
  for(let pos=12;pos+8<=bytes.length;) {
    const len=u32le(bytes,pos+4), payload=pos+8;
    if(fourcc(bytes,pos)==='ANIM' && len>=6) { bytes[payload+4]=loopCount&255; bytes[payload+5]=(loopCount>>8)&255; return; }
    pos=payload+len+(len&1);
  }
}

export async function encodeAnimation(animation:Animation,format:AnimationFormat,quality:number):Promise<Blob> {
  checkAnimationBudget(animation.width,animation.height,animation.frames.length);
  if(format==='APNG') {
    const frames=animation.frames.map(frame=>frame.data.slice().buffer);
    const png=(UPNG.encode as unknown as (...args:unknown[])=>ArrayBuffer)(frames,animation.width,animation.height,0,animation.frames.map(frame=>frame.delay),{loop:animation.loopCount});
    return new Blob([png],{type:'image/apng'});
  }
  if(format==='GIF') {
    const encoder=GIFEncoder();
    animation.frames.forEach((frame,index)=>{
      const opts:{format:string;oneBitAlpha:boolean}={format:'rgba4444',oneBitAlpha:true};
      const palette=quantize(frame.data,256,opts), indexed=applyPalette(frame.data,palette,'rgba4444');
      const transparentIndex=palette.findIndex(color=>color[3]<128);
      encoder.writeFrame(indexed,animation.width,animation.height,{palette,delay:frame.delay,repeat:index===0?animation.loopCount:0,dispose:2,transparent:transparentIndex>=0,transparentIndex:Math.max(0,transparentIndex)});
    });
    encoder.finish(); return new Blob([encoder.bytes().slice()],{type:'image/gif'});
  }
  const {encodeAnimation:encodeWebp}=await import('wasm-webp');
  const webpFrames:WebPAnimationFrame[]=animation.frames.map(frame=>({data:new Uint8Array(frame.data),duration:frame.delay,config:{lossless:0,quality}}));
  const encoded=await encodeWebp(animation.width,animation.height,true,webpFrames);
  if(!encoded) throw new Error('Your browser could not encode animated WebP.');
  setWebpLoopCount(encoded,animation.loopCount);
  return new Blob([encoded.slice().buffer as ArrayBuffer],{type:'image/webp'});
}
