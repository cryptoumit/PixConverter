declare module 'gifenc' {
  export type GifPalette = number[][];
  export type GifEncoder = {
    writeFrame(index: Uint8Array, width: number, height: number, options: {palette:GifPalette; delay?:number; repeat?:number; dispose?:number; transparent?:boolean; transparentIndex?:number}): void;
    finish(): void;
    bytes(): Uint8Array;
  };
  export function GIFEncoder(options?: {auto?:boolean}): GifEncoder;
  export function quantize(data: Uint8Array | Uint8ClampedArray, maxColors: number, options?: {format?:string; oneBitAlpha?:boolean}): GifPalette;
  export function applyPalette(data: Uint8Array | Uint8ClampedArray, palette: GifPalette, format?:string): Uint8Array;
}
