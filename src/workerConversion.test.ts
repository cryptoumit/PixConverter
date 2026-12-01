import { describe, expect, it } from 'vitest';
import { shouldUseConversionWorker } from './workerConversion';
import type { ImageInfo } from './converter';

const info=(format:ImageInfo['format'],animated=false):ImageInfo=>({format,width:10,height:10,preview:'',animated});

describe('conversion worker routing',()=>{
  it('uses the worker for compatible raster jobs when OffscreenCanvas is available',()=>{
    expect(shouldUseConversionWorker(info('PNG'),'WEBP',true)).toBe(true);
    expect(shouldUseConversionWorker(info('GIF',true),'APNG',true)).toBe(true);
  });
  it('falls back to the main thread for DOM-based conversions or unsupported browsers',()=>{
    expect(shouldUseConversionWorker(info('SVG'),'PNG',true)).toBe(false);
    expect(shouldUseConversionWorker(info('HEIC'),'PNG',true)).toBe(false);
    expect(shouldUseConversionWorker(info('GIF',true),'SVG',true)).toBe(false);
    expect(shouldUseConversionWorker(info('PNG'),'WEBP',false)).toBe(false);
  });
});
