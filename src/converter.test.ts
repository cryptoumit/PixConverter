import {describe,expect,it} from 'vitest';
import {zipStore} from './converter';

describe('local ZIP writer',()=>{
  it('writes a readable store archive containing the requested file',async()=>{
    const archive=await zipStore([{name:'sample.txt',blob:new Blob(['hello'])}]);
    const bytes=new Uint8Array(await archive.arrayBuffer());
    expect(archive.type).toBe('application/zip');
    expect(new DataView(bytes.buffer).getUint32(0,true)).toBe(0x04034b50);
    expect(new TextDecoder().decode(bytes)).toContain('sample.txt');
    expect(new TextDecoder().decode(bytes)).toContain('hello');
    expect(new DataView(bytes.buffer).getUint32(bytes.length-22,true)).toBe(0x06054b50);
  });
});
