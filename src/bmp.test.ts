import { describe, expect, it } from 'vitest';
import { decodeBmp } from './bmp';

function bmp24(){
  const bytes=new Uint8Array(70),view=new DataView(bytes.buffer);
  bytes[0]=0x42;bytes[1]=0x4d;view.setUint32(2,bytes.length,true);view.setUint32(10,54,true);
  view.setUint32(14,40,true);view.setInt32(18,2,true);view.setInt32(22,2,true);view.setUint16(26,1,true);view.setUint16(28,24,true);view.setUint32(34,16,true);
  bytes.set([255,0,0,255,255,255,0,0],54); // bottom row: blue, white
  bytes.set([0,0,255,0,255,0,0,0],62); // top row: red, green
  return bytes;
}

describe('BMP decoding',()=>{
  it('decodes bottom-up 24-bit rows to top-down RGBA pixels',()=>{
    const image=decodeBmp(bmp24());
    expect([image.width,image.height]).toEqual([2,2]);
    expect([...image.data]).toEqual([
      255,0,0,255, 0,255,0,255,
      0,0,255,255, 255,255,255,255,
    ]);
  });

  it('decodes indexed 8-bit pixels through the color table',()=>{
    const bytes=new Uint8Array(66),view=new DataView(bytes.buffer);
    bytes[0]=0x42;bytes[1]=0x4d;view.setUint32(2,66,true);view.setUint32(10,62,true);
    view.setUint32(14,40,true);view.setInt32(18,2,true);view.setInt32(22,-1,true);view.setUint16(26,1,true);view.setUint16(28,8,true);view.setUint32(46,2,true);
    bytes.set([0,0,255,0, 0,255,0,0],54); // red, green palette entries
    bytes.set([0,1,0,0],62);
    expect([...decodeBmp(bytes).data]).toEqual([255,0,0,255,0,255,0,255]);
  });

  it('decodes 16-bit bitfield channels',()=>{
    const bytes=new Uint8Array(70),view=new DataView(bytes.buffer);
    bytes[0]=0x42;bytes[1]=0x4d;view.setUint32(2,70,true);view.setUint32(10,66,true);
    view.setUint32(14,40,true);view.setInt32(18,1,true);view.setInt32(22,1,true);view.setUint16(26,1,true);view.setUint16(28,16,true);view.setUint32(30,3,true);
    view.setUint32(54,0xf800,true);view.setUint32(58,0x07e0,true);view.setUint32(62,0x001f,true);view.setUint16(66,0xf800,true);
    expect([...decodeBmp(bytes).data]).toEqual([255,0,0,255]);
  });

  it('rejects compressed and truncated BMP data with actionable errors',()=>{
    const compressed=bmp24();new DataView(compressed.buffer).setUint32(30,1,true);
    expect(()=>decodeBmp(compressed)).toThrow(/unsupported compression/i);
    expect(()=>decodeBmp(bmp24().slice(0,60))).toThrow(/truncated/i);
  });
});
