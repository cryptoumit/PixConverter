import { describe, expect, it } from 'vitest';
import { GIFEncoder } from 'gifenc';
import UPNG from '@pdf-lib/upng';
import { checkAnimationBudget, readGifMetadata, readPngAnimationMetadata, readWebpAnimationMetadata } from './animation';

describe('animated format inspection',()=>{
  it('reads frame count and loop count from GIF structure',()=>{
    const gif=GIFEncoder(),palette=[[255,0,0],[0,0,255]];
    gif.writeFrame(new Uint8Array([0,0]),2,1,{palette,delay:80,repeat:0});
    gif.writeFrame(new Uint8Array([1,1]),2,1,{palette,delay:120});gif.finish();
    expect(readGifMetadata(gif.bytes())).toEqual({width:2,height:1,frameCount:2,loopCount:0});
  });

  it('identifies APNG frame count and loop count',()=>{
    const rgba=[new Uint8Array([255,0,0,255,255,0,0,255]).buffer,new Uint8Array([0,0,255,255,0,0,255,255]).buffer];
    const png=(UPNG.encode as unknown as (...args:unknown[])=>ArrayBuffer)(rgba,2,1,0,[70,130],{loop:3});
    expect(readPngAnimationMetadata(new Uint8Array(png))).toEqual({width:2,height:1,frameCount:2,loopCount:3});
  });

  it('identifies animated WebP frame count and loop count',()=>{
    const chunks:number[]=[];const push=(s:string)=>chunks.push(...Array.from(s,c=>c.charCodeAt(0)));
    const u32=(n:number)=>chunks.push(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255);
    push('RIFF');u32(0);push('WEBP');
    push('VP8X');u32(10);chunks.push(2,0,0,0,1,0,0,1,0,0);
    push('ANIM');u32(6);chunks.push(0,0,0,0,2,0);
    for(let i=0;i<2;i++){push('ANMF');u32(16);chunks.push(...new Array(16).fill(0));}
    const bytes=Uint8Array.from(chunks);const view=new DataView(bytes.buffer);view.setUint32(4,bytes.length-8,true);
    expect(readWebpAnimationMetadata(bytes)).toEqual({width:2,height:2,frameCount:2,loopCount:2});
  });

  it('rejects animations that exceed safe frame or pixel budgets',()=>{
    expect(()=>checkAnimationBudget(16,16,201)).toThrow('frame');
    expect(()=>checkAnimationBudget(1000,1000,21)).toThrow('too large');
  });
});
