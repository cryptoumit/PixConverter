import {describe,expect,it} from 'vitest';
import {calculateDimensions,detectHeifSequence,detectRasterFormat,zipStore} from './converter';

describe('raster format detection',()=>{
  it.each([
    [[0x89,0x50,0x4e,0x47,0x0d,0x0a], 'PNG'],
    [[0xff,0xd8,0xff,0xe0], 'JPEG'],
    [[0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50], 'WEBP'],
    [[0x42,0x4d,0,0,0,0], 'BMP'],
    [[0,0,0,0,0x66,0x74,0x79,0x70,0x61,0x76,0x69,0x66], 'AVIF'],
    [[0,0,0,0,0x66,0x74,0x79,0x70,0x61,0x76,0x69,0x73], 'AVIF'],
    [[0,0,0,0,0x66,0x74,0x79,0x70,0x68,0x65,0x69,0x63], 'HEIC'],
    [[0,0,0,0,0x66,0x74,0x79,0x70,0x6d,0x69,0x66,0x31], 'HEIC'],
  ] as [number[],string][])('detects %s by its signature', (signature,expected)=>{
    expect(detectRasterFormat(new Uint8Array(signature))).toBe(expected);
  });
  it('rejects an unknown signature',()=>{
    expect(detectRasterFormat(new Uint8Array([0,1,2,3,4,5]))).toBeNull();
  });
});

describe('HEIF sequence detection',()=>{
  it('detects an msf1 sequence brand among compatible brands',()=>{
    expect(detectHeifSequence(new Uint8Array([0,0,0,24,0x66,0x74,0x79,0x70,0x6d,0x69,0x66,0x31,0,0,0,0,0x6d,0x73,0x66,0x31]))).toBe(true);
  });
  it('does not classify a still HEIC brand as an image sequence',()=>{
    expect(detectHeifSequence(new Uint8Array([0,0,0,24,0x66,0x74,0x79,0x70,0x68,0x65,0x69,0x63,0,0,0,0,0x6d,0x69,0x66,0x31]))).toBe(false);
  });
});

describe('resize calculations',()=>{
  it('keeps the aspect ratio when fitting inside requested dimensions',()=>{
    expect(calculateDimensions(1600,900,800,800,true,false)).toEqual([800,450]);
  });
  it('calculates a missing dimension from the aspect ratio',()=>{
    expect(calculateDimensions(1600,900,400,0,true,false)).toEqual([400,225]);
    expect(calculateDimensions(1600,900,0,450,true,false)).toEqual([800,450]);
  });
  it('does not upscale unless explicitly enabled',()=>{
    expect(calculateDimensions(400,200,800,400,true,false)).toEqual([400,200]);
    expect(calculateDimensions(400,200,800,400,true,true)).toEqual([800,400]);
  });
  it('allows independent dimensions when aspect ratio is disabled',()=>{
    expect(calculateDimensions(1600,900,800,500,false,false)).toEqual([800,500]);
  });
  it('keeps original dimensions when no resize is requested',()=>{
    expect(calculateDimensions(1600,900,0,0,true,false)).toEqual([1600,900]);
  });
});

describe('local ZIP writer',()=>{
  it('writes a readable store archive containing the requested file',async()=>{
    const archive=await zipStore([{name:'sample.txt',blob:new Blob(['hello'])}]);
    const bytes=new Uint8Array(await archive.arrayBuffer());
    expect(archive.type).toBe('application/zip');
    expect(new DataView(bytes.buffer).getUint32(0,true)).toBe(0x04034b50);
    expect(new TextDecoder().decode(bytes)).toContain('sample.txt');
    expect(new TextDecoder().decode(bytes)).toContain('hello');
    expect(new DataView(bytes.buffer).getUint32(bytes.length-22,true)).toBe(0x06054b50);
    expect(new DataView(bytes.buffer).getUint32(14,true)).toBe(0x3610a686);
  });
  it('writes each file with a matching local entry and central directory record',async()=>{
    const archive=await zipStore([{name:'one.txt',blob:new Blob(['first'])},{name:'two.txt',blob:new Blob(['second'])}]);
    const bytes=new Uint8Array(await archive.arrayBuffer());
    const view=new DataView(bytes.buffer);
    expect(view.getUint16(bytes.length-14,true)).toBe(2);
    expect([...bytes].filter((_,i)=>i<bytes.length-22&&view.getUint32(i,true)===0x04034b50).length).toBe(2);
    expect([...bytes].filter((_,i)=>i<bytes.length-22&&view.getUint32(i,true)===0x02014b50).length).toBe(2);
  });
});
