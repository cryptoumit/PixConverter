import { convert, type Format, type ImageInfo } from './converter';

type ConvertOptions={quality:number;width:number;height:number;keep:boolean;upscale:boolean;background:string};
type Request={id:number;file:File;info:ImageInfo;target:Format;options:ConvertOptions};
type Response={id:number;blob?:Blob;error?:string};
const workerScope=self as unknown as {
  addEventListener(type:'message',listener:(event:MessageEvent<Request>)=>void):void;
  postMessage(message:Response):void;
};

workerScope.addEventListener('message',async event=>{
  const {id,file,info,target,options}=event.data;
  try{
    const blob=await convert(file,info,target,options);
    workerScope.postMessage({id,blob});
  }catch(error){
    workerScope.postMessage({id,error:error instanceof Error?error.message:'Conversion failed in the background worker.'});
  }
});
