import {useEffect,useRef,useState} from 'react';
import {convert,ext,inspect,zipStore,type Format,type ImageInfo} from './converter';
import {runBatch} from './batch';
import {clipboardBlobToFile,filesFromPaste} from './clipboard';
import {convertInWorker,shouldUseConversionWorker} from './workerConversion';
type Item={id:string;file:File;info?:ImageInfo;status:'checking'|'ready'|'working'|'done'|'error'|'cancelled';result?:Blob;error?:string;outName?:string;outW?:number;outH?:number};
const formats:Exclude<Format,'HEIC'|'BMP'>[]=['PNG','APNG','JPEG','WEBP','GIF','AVIF','SVG'];
const fmtName=(f:Format)=>f==='JPEG'?'JPG':f;
const size=(n:number)=>n<1024?`${n} B`:n<1048576?`${(n/1024).toFixed(1)} KB`:`${(n/1048576).toFixed(2)} MB`;
const uid=()=>Math.random().toString(36).slice(2,10);
function Icon({name}:{name:string}){const paths:Record<string,string>={shield:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z',image:'M4 4h16v16H4z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM20 15l-5-5L5 20',plus:'M12 5v14 M5 12h14',x:'M18 6 6 18 M6 6l12 12',stop:'M6 6h12v12H6z',download:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',arrow:'M7 7h10v10 M17 7 7 17',spark:'M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5.6 5.6l2.1 2.1 M16.3 16.3l2.1 2.1 M18.4 5.6l-2.1 2.1 M7.7 16.3l-2.1 2.1'};return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]||paths.image}/></svg>}
export default function App(){
  const [items,setItems]=useState<Item[]>([]),[target,setTarget]=useState<Format>('WEBP'),[quality,setQuality]=useState(82),[width,setWidth]=useState(''),[height,setHeight]=useState(''),[keep,setKeep]=useState(true),[upscale,setUpscale]=useState(false),[background,setBackground]=useState('#ffffff'),[firstFrameOnly,setFirstFrameOnly]=useState(false),[busy,setBusy]=useState(false),[cancelling,setCancelling]=useState(false),[progress,setProgress]=useState<{processed:number;total:number;cancelled:boolean}|null>(null),[drag,setDrag]=useState(false),[notice,setNotice]=useState('');
  const cancelCurrent=useRef<(()=>void)|null>(null);
  const picker=useRef<HTMLInputElement>(null); const done=items.filter(i=>i.status==='done'&&i.result);
  const add=async(files:FileList|File[])=>{const fresh=Array.from(files).map(file=>({id:uid(),file,status:'checking' as const}));setItems(a=>[...a,...fresh]);for(const entry of fresh){try{const info=await inspect(entry.file);setItems(a=>a.map(i=>i.id===entry.id?{...i,info,status:'ready'}:i));}catch(e){setItems(a=>a.map(i=>i.id===entry.id?{...i,status:'error',error:e instanceof Error?e.message:'Could not read image.'}:i));}}};
  const pasteFromClipboard=async()=>{
    setNotice('');
    if(!navigator.clipboard?.read){setNotice('Clipboard reading is unavailable here. Copy an image, then press Ctrl+V or Command+V while PixConverter is focused.');return;}
    try{
      const entries=await navigator.clipboard.read();
      const files:File[]=[];
      for(const [index,entry] of entries.entries()){
        const type=entry.types.find(value=>value.startsWith('image/'));
        if(!type)continue;
        const file=clipboardBlobToFile(await entry.getType(type),index+1);
        if(file)files.push(file);
      }
      if(!files.length){setNotice('No image was found in the clipboard. Copy an image and try again.');return;}
      await add(files);
    }catch{setNotice('Could not read the clipboard. Check browser permission, or copy an image and press Ctrl+V or Command+V while PixConverter is focused.');}
  };
  useEffect(()=>{
    const handlePaste=(event:ClipboardEvent)=>{
      const target=event.target instanceof HTMLElement?event.target:null;
      if(target?.isContentEditable||target?.closest('input,textarea,select,[contenteditable="true"]'))return;
      const files=filesFromPaste(event.clipboardData);
      if(!files.length)return;
      event.preventDefault();setNotice('');void add(files);
    };
    document.addEventListener('paste',handlePaste);
    return()=>document.removeEventListener('paste',handlePaste);
  },[]);
  useEffect(()=>()=>items.forEach(i=>i.info&&URL.revokeObjectURL(i.info.preview)),[]);
  const remove=(id:string)=>setItems(a=>a.filter(i=>{if(i.id===id&&i.info)URL.revokeObjectURL(i.info.preview);return i.id!==id;}));
  const convertAll=async()=>{
    setBusy(true);setCancelling(false);setNotice('');setProgress(null);
    const queue=items.filter(i=>i.status==='ready'||i.status==='cancelled'||i.status==='error'&&!!i.info&&!i.result);
    if(!queue.length){setBusy(false);return;}
    const controller=new AbortController();
    const isAnimationBatch=target==='GIF'||target==='APNG'||queue.some(i=>i.info?.animated);
    const workerCount=Math.min(isAnimationBatch?1:2,queue.length);
    let processed=0;
    const settle=()=>{processed++;setProgress({processed,total:queue.length,cancelled:controller.signal.aborted});};
    cancelCurrent.current=()=>{
      if(controller.signal.aborted)return;
      controller.abort();setCancelling(true);
    };
    setProgress({processed:0,total:queue.length,cancelled:false});
    await runBatch(queue,workerCount,controller.signal,async i=>{
        if(!i.info){settle();return;}
        setItems(a=>a.map(x=>x.id===i.id?{...x,status:'working',error:undefined}:x));
        try{
          const options={quality,width:Number(width)||0,height:Number(height)||0,keep,upscale,background};
          const blob=shouldUseConversionWorker(i.info,target)?await convertInWorker(i.file,i.info,target,options):await convert(i.file,i.info,target,options);
          if(controller.signal.aborted){setItems(a=>a.map(x=>x.id===i.id?{...x,status:'cancelled',error:undefined}:x));settle();return;}
          const base=i.file.name.replace(/\.[^.]+$/,'');let outName=`${base}.${ext[target]}`;let outW=i.info.width,outH=i.info.height;
          if(target!=='SVG'){const s=Math.min(Number(width)?Number(width)/outW:Infinity,Number(height)?Number(height)/outH:Infinity,upscale?Infinity:1);if(Number.isFinite(s)&&s>0){outW=Math.max(1,Math.round(outW*s));outH=Math.max(1,Math.round(outH*s));}}
          setItems(a=>{const used=new Set(a.filter(x=>x.id!==i.id&&x.status==='done').map(x=>x.outName));if(used.has(outName))outName=`${base}-${i.id.slice(0,4)}.${ext[target]}`;return a.map(x=>x.id===i.id?{...x,status:'done',result:blob,outName,outW,outH}:x);});
        }catch(e){setItems(a=>a.map(x=>x.id===i.id?controller.signal.aborted?{...x,status:'cancelled',error:undefined}:{...x,status:'error',error:e instanceof Error?e.message:'Conversion failed.'}:x));}
        settle();
    },skipped=>{
      const skippedIds=new Set(skipped.map(item=>item.id));
      setItems(current=>current.map(item=>skippedIds.has(item.id)?{...item,status:'cancelled',error:undefined}:item));
      processed+=skipped.length;
      setProgress({processed,total:queue.length,cancelled:true});
    });
    setProgress({processed,total:queue.length,cancelled:controller.signal.aborted});
    cancelCurrent.current=null;setBusy(false);setCancelling(false);
  };
  const download=(item:Item)=>{if(!item.result)return;const url=URL.createObjectURL(item.result),a=document.createElement('a');a.href=url;a.download=item.outName||'converted';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const downloadZip=async()=>{try{const unique=new Map<string,number>();const files=done.map(i=>{const name=i.outName||'image';const n=(unique.get(name)||0)+1;unique.set(name,n);return{name:n===1?name:name.replace(/(\.[^.]+)$/g,`-${n}$1`),blob:i.result!};});const blob=await zipStore(files),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pixconverter-images.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setNotice('Could not create the ZIP archive. Download the files individually instead.');}};
  const ratio=(v:string,which:'w'|'h')=>{const n=v.replace(/\D/g,'');if(!keep||!items[0]?.info){which==='w'?setWidth(n):setHeight(n);return;}const info=items[0].info;if(which==='w'){setWidth(n);setHeight(n?String(Math.round(Number(n)*info.height/info.width)):'');}else{setHeight(n);setWidth(n?String(Math.round(Number(n)*info.width/info.height)):'');}};
  const supported='PNG / APNG · JPEG · WebP · GIF · BMP · HEIC / HEIF · SVG · AVIF (browser dependent)';
  const animationTargets=['GIF','APNG','WEBP'].includes(target);
  const needsFirstFrame=items.some(i=>i.info?.animated)&&!animationTargets;
  return <main className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brandmark"><Icon name="image"/></span><span>pix<span className="brand-light">converter</span></span></a><div className="local-pill"><Icon name="shield"/><span>Files stay on your device</span></div></header>
    <section className="intro"><div><div className="eyebrow"><span className="live-dot"/> PRIVATE BY DESIGN</div><h1>Convert images.<br/><span>Keep them local.</span></h1><p>A simple, private workspace for your images. Nothing leaves your device.</p></div><div className="intro-art"><div className="art-halo"/><div className="art-card art-back"><i/><i/><i/></div><div className="art-card art-front"><div className="art-sun"/><div className="art-mountain"/><div className="art-mountain second"/></div><div className="art-badge"><Icon name="spark"/></div></div></section>
    <section className={`dropzone ${drag?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void add(e.dataTransfer.files);}}><input ref={picker} type="file" accept=".png,.apng,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.heic,.heif,.svg,image/png,image/apng,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,image/heif,image/svg+xml" multiple hidden onChange={e=>{if(e.target.files)void add(e.target.files);e.target.value='';}}/><div className="upload-icon"><Icon name="plus"/></div><div><h2>Drop your images here</h2><p>or <button className="text-button" onClick={()=>picker.current?.click()}>browse files</button> from your device</p><small>{supported}</small></div><div className="drop-actions"><button className="paste-button" onClick={()=>void pasteFromClipboard()}>Paste image</button><button className="browse-button" onClick={()=>picker.current?.click()}>Choose images <span>↗</span></button></div></section>
    <div className="workspace">
      <section className="queue-panel"><div className="section-head"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Image queue <span className="count">{items.length}</span></h2></div>{items.length>0&&<button className="clear-button" disabled={busy} onClick={()=>{items.forEach(i=>i.info&&URL.revokeObjectURL(i.info.preview));setItems([]);}}>Clear all</button>}</div>
        {items.length===0?<div className="empty-state"><div className="empty-stack"><span/><span/><span><Icon name="image"/></span></div><b>Your images will show up here</b><p>Start by adding one or more images above.</p></div>:<div className="file-list">{items.map(i=><article className="file-row" key={i.id}><div className="thumb">{i.info?<img src={i.info.preview} alt=""/>:<Icon name="image"/>}</div><div className="file-main"><div className="file-name" title={i.file.name}>{i.file.name}</div><div className="file-meta">{i.status==='done'&&i.result?`${fmtName(target)} · ${i.outW} × ${i.outH} · ${size(i.result.size)} (${i.result.size<=i.file.size?'−':'+'}${size(Math.abs(i.file.size-i.result.size))})`:i.info?`${i.info.format==='SVG'?'VECTOR SVG':i.info.format}${i.info.animated&&i.info.animation?` · ${i.info.animation.frameCount} frames`:''} · ${i.info.width} × ${i.info.height} · ${size(i.file.size)}`:size(i.file.size)}</div>{i.error&&<div className="error-text">{i.error}</div>}</div><div className={`status ${i.status}`}><span/>{i.status==='ready'?'Ready':i.status==='working'?'Converting':i.status==='done'?'Done':i.status==='error'?'Needs attention':i.status==='checking'?'Checking':i.status==='cancelled'?'Cancelled':'Queued'}</div>{i.status==='done'&&i.result?<button className="icon-button" aria-label={`Download ${i.outName}`} onClick={()=>download(i)}><Icon name="download"/></button>:null}<button className="icon-button remove" aria-label={`Remove ${i.file.name}`} disabled={busy} onClick={()=>remove(i.id)}><Icon name="x"/></button></article>)}</div>}
        {items.length>0&&<button className="add-more" onClick={()=>picker.current?.click()}><Icon name="plus"/> Add more images</button>}
      </section>
      <aside className="settings-panel"><div className="section-head"><div><span className="eyebrow">MAKE IT YOURS</span><h2>Conversion settings</h2></div><span className="settings-mark"><Icon name="spark"/></span></div>
        <label className="field-label" htmlFor="format">Output format</label><div className="select-wrap"><select id="format" value={target} onChange={e=>{setTarget(e.target.value as Format);setFirstFrameOnly(false);}}>{formats.map(f=><option key={f} value={f}>{fmtName(f)}{f==='AVIF'?' · browser support varies':''}</option>)}</select><span>⌄</span></div>
        {target==='SVG'&&items.some(i=>i.info&&i.info.format!=='SVG')&&<div className="info-note"><span>i</span><p>SVG output embeds your original image inside an SVG container. It does not convert the image into editable vector paths.</p></div>}
        {items.some(i=>i.info?.unsupportedAnimation)&&<div className="info-note warning"><span>!</span><p>Animated AVIF cannot currently be decoded for conversion. Still AVIF images remain supported where your browser can decode them.</p></div>}
        {needsFirstFrame&&<div className="info-note warning"><span>!</span><p>{target} is a still-image format. Animated inputs will be reduced to their first frame.</p><label className="frame-confirm"><input type="checkbox" checked={firstFrameOnly} onChange={e=>setFirstFrameOnly(e.target.checked)}/> Convert first frame only</label></div>}
        {animationTargets&&items.some(i=>i.info?.animated)&&<div className="info-note"><span>↻</span><p>Animation frames and timing will be kept. Animated GIF output uses a 256-color palette; WebP and APNG preserve full color.</p></div>}
        {['JPEG','WEBP','AVIF'].includes(target)&&<div className="setting-block"><div className="range-title"><label className="field-label" htmlFor="quality">Quality</label><span className="quality-value">{quality}<small>%</small></span></div><input id="quality" className="range" type="range" min="10" max="100" value={quality} onChange={e=>setQuality(Number(e.target.value))}/><div className="range-captions"><span>Smaller file</span><span>Better quality</span></div></div>}
        <div className="divider"/><div className="settings-subhead"><div><span className="field-label">Resize images</span><small>Optional · leave blank to keep original</small></div><span className="resize-icon">↔</span></div>
        <div className="dimensions"><label><span>Width</span><div className="dimension-input"><input aria-label="Output width" inputMode="numeric" placeholder="—" value={width} onChange={e=>ratio(e.target.value,'w')}/><small>px</small></div></label><span className="dimension-x">×</span><label><span>Height</span><div className="dimension-input"><input aria-label="Output height" inputMode="numeric" placeholder="—" value={height} onChange={e=>ratio(e.target.value,'h')}/><small>px</small></div></label></div>
        <label className="check-row"><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)}/><span className="custom-check"/><span>Keep aspect ratio</span></label><label className="check-row"><input type="checkbox" checked={upscale} onChange={e=>setUpscale(e.target.checked)}/><span className="custom-check"/><span>Allow upscaling</span></label>
        {target==='JPEG'&&<div className="background-row"><label className="field-label" htmlFor="background">JPEG background</label><div><input type="color" id="background" value={background} onChange={e=>setBackground(e.target.value)}/><span>{background.toUpperCase()}</span></div></div>}
        {busy?<button className="cancel-button" disabled={cancelling} onClick={()=>cancelCurrent.current?.()}>{cancelling?<><span className="spinner"/> Cancelling…</>:<><Icon name="stop"/> Cancel conversion</>}</button>:<button className="convert-button" disabled={needsFirstFrame&&!firstFrameOnly||!items.some(i=>i.status==='ready'||i.status==='cancelled'||i.status==='error'&&!!i.info&&!i.result)} onClick={()=>void convertAll()}><Icon name="spark"/> {items.some(i=>i.status==='error'&&!!i.info&&!i.result)?'Convert / retry':'Convert'} {items.filter(i=>i.status==='ready'||i.status==='cancelled'||i.status==='error'&&!!i.info&&!i.result).length} {items.filter(i=>i.status==='ready'||i.status==='cancelled'||i.status==='error'&&!!i.info&&!i.result).length===1?'image':'images'} <span className="button-arrow">→</span></button>}
        {progress&&<div className="batch-progress" role="status" aria-live="polite"><div><span>{busy?(cancelling?'Cancelling conversion…':'Converting files…'):progress.cancelled?'Conversion cancelled':'Conversion complete'}</span><span>{progress.processed} / {progress.total}</span></div><progress max={progress.total} value={progress.processed} aria-label="Files processed"/></div>}
        {done.length>0&&<button className="zip-button" onClick={()=>void downloadZip()}><Icon name="download"/> Download all as ZIP <span>{done.length} files</span></button>}
        {notice&&<div className="error-text zip-error">{notice}</div>}
        <div className="privacy-note"><Icon name="shield"/><p><b>Private by default.</b> Your images are processed in your browser and never uploaded.</p></div>
      </aside>
    </div>
    <footer><span>PixConverter <i>·</i> Made for your images</span><span>NO UPLOADS. NO ACCOUNTS. JUST CONVERT.</span></footer>
  </main>
}
