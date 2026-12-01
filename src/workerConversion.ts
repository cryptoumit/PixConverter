import type { Format, ImageInfo } from './converter';

type ConvertOptions={quality:number;width:number;height:number;keep:boolean;upscale:boolean;background:string};
type WorkerResponse={id:number;blob?:Blob;error?:string};
type Pending={resolve:(blob:Blob)=>void;reject:(error:Error)=>void};

let worker:Worker|undefined;
let nextId=0;
const pending=new Map<number,Pending>();

export function shouldUseConversionWorker(info:ImageInfo,target:Format,available=typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'){
  return available&&info.format!=='SVG'&&info.format!=='HEIC'&&!(info.animated&&target==='SVG');
}

function getWorker(){
  if(worker)return worker;
  const instance=new Worker(new URL('./converter.worker.ts',import.meta.url),{type:'module'});
  instance.onmessage=(event:MessageEvent<WorkerResponse>)=>{
    const request=pending.get(event.data.id);
    if(!request)return;
    pending.delete(event.data.id);
    if(event.data.blob)request.resolve(event.data.blob);
    else request.reject(new Error(event.data.error||'Background conversion failed.'));
  };
  const fail=(message:string)=>{
    instance.terminate();
    if(worker===instance)worker=undefined;
    for(const request of pending.values())request.reject(new Error(message));
    pending.clear();
  };
  instance.onerror=()=>fail('The background conversion worker stopped unexpectedly. Try converting again.');
  instance.onmessageerror=()=>fail('The background conversion worker returned an unreadable result. Try converting again.');
  worker=instance;
  return instance;
}

export function convertInWorker(file:File,info:ImageInfo,target:Format,options:ConvertOptions){
  const id=++nextId;
  return new Promise<Blob>((resolve,reject)=>{
    pending.set(id,{resolve,reject});
    try{getWorker().postMessage({id,file,info,target,options});}
    catch(error){pending.delete(id);reject(error instanceof Error?error:new Error('Could not start the background conversion worker.'));}
  });
}
