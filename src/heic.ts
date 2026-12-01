import heifScriptUrl from 'libheif-js/libheif-wasm/libheif.js?url';
import wasmUrl from 'libheif-js/libheif-wasm/libheif.wasm?url';

type HeifImage = {
  get_width(): number;
  get_height(): number;
  is_primary?(): boolean;
  display(imageData: ImageData, callback: (result: ImageData | null) => void): void;
  free?(): void;
};

type HeifModule = { HeifDecoder: new () => { decode(data: Uint8Array): HeifImage[] } };
type HeifFactory = (options?: { locateFile?: (path: string) => string; wasmBinary?: Uint8Array }) => Promise<HeifModule>;
declare global { interface Window { libheif?: HeifFactory } }

let libheifPromise: Promise<HeifModule> | undefined;

function loadLibheif() {
  if (!libheifPromise) {
    libheifPromise = new Promise<void>((resolve, reject) => {
      if (window.libheif) { resolve(); return; }
      const script = document.createElement('script');
      script.src = heifScriptUrl;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('The local HEIC decoder could not be loaded.'));
      document.head.append(script);
    }).then(() => {
      if (!window.libheif) throw new Error('The local HEIC decoder did not initialize.');
      return fetch(wasmUrl).then(response => {
        if (!response.ok) throw new Error('The local HEIC decoder binary could not be loaded.');
        return response.arrayBuffer();
      }).then(binary => window.libheif!({ wasmBinary: new Uint8Array(binary), locateFile: () => wasmUrl }));
    });
  }
  return libheifPromise;
}

export async function decodeHeif(file: Blob) {
  const libheif = await loadLibheif();
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(new Uint8Array(await file.arrayBuffer())) as HeifImage[];
  const image = images.find(candidate => candidate.is_primary?.()) || images[0];
  if (!image) throw new Error('This HEIC/HEIF image could not be decoded.');

  const width = image.get_width();
  const height = image.get_height();
  if (!width || !height || width * height > 100_000_000) {
    image.free?.();
    throw new Error('This image is too large to safely process.');
  }

  try {
    const imageData = new ImageData(width, height);
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('HEIC decoding timed out. Try a smaller image.')), 30_000);
      image.display(imageData, result => {
        window.clearTimeout(timer);
        if (!result) reject(new Error('This HEIC/HEIF image could not be decoded.'));
        else resolve();
      });
    });
    return { width, height, data: imageData.data };
  } catch (error) {
    if (error instanceof Error && error.message.includes('timed out')) throw error;
    throw new Error('This HEIC/HEIF image could not be decoded. Try a different file.');
  } finally {
    image.free?.();
  }
}

export async function rgbaToPng(width: number, height: number, data: Uint8ClampedArray) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not start image processing.');
  const pixels = new Uint8ClampedArray(width * height * 4);
  pixels.set(data);
  context.putImageData(new ImageData(pixels, width, height), 0, 0);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Could not render a preview for this HEIC/HEIF image.')),
    'image/png',
  ));
}
