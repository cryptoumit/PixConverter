export type BmpImage={width:number;height:number;data:Uint8ClampedArray};

const u16=(bytes:Uint8Array,offset:number)=>bytes[offset]|(bytes[offset+1]<<8);
const u32=(bytes:Uint8Array,offset:number)=>(bytes[offset]|(bytes[offset+1]<<8)|(bytes[offset+2]<<16)|(bytes[offset+3]<<24))>>>0;
const i32=(bytes:Uint8Array,offset:number)=>bytes[offset]|(bytes[offset+1]<<8)|(bytes[offset+2]<<16)|(bytes[offset+3]<<24);

function channel(value:number,mask:number){
  if(!mask)return 255;
  let shift=0;
  while(shift<32&&((mask>>>shift)&1)===0)shift++;
  const maximum=mask>>>shift,component=(value&mask)>>>shift;
  if(!maximum||((maximum&(maximum+1))!==0))throw new Error('This BMP uses unsupported color masks.');
  return Math.round(component*255/maximum);
}

export function decodeBmp(bytes:Uint8Array):BmpImage{
  if(bytes.length<54||bytes[0]!==0x42||bytes[1]!==0x4d)throw new Error('This BMP file is malformed.');
  const pixelOffset=u32(bytes,10),headerSize=u32(bytes,14);
  if(headerSize<40||14+headerSize>bytes.length)throw new Error('This BMP header type is not supported.');
  const width=i32(bytes,18),signedHeight=i32(bytes,22),planes=u16(bytes,26),bitsPerPixel=u16(bytes,28),compression=u32(bytes,30);
  if(width<=0||signedHeight===0||planes!==1)throw new Error('This BMP has invalid dimensions or color planes.');
  if(![1,4,8,16,24,32].includes(bitsPerPixel))throw new Error('This BMP color depth is not supported.');
  if(compression!==0&&compression!==3&&compression!==6)throw new Error('This BMP uses unsupported compression. Try an uncompressed BMP.');
  if(compression!==0&&bitsPerPixel!==16&&bitsPerPixel!==32)throw new Error('This BMP uses unsupported bitfield compression.');
  const height=Math.abs(signedHeight),pixelCount=width*height;
  if(!Number.isSafeInteger(pixelCount)||pixelCount>100_000_000)throw new Error('This image is too large to safely process.');
  const rowStride=Math.ceil(width*bitsPerPixel/32)*4,dataLength=rowStride*height;
  if(!Number.isSafeInteger(dataLength)||pixelOffset>bytes.length||dataLength>bytes.length-pixelOffset)throw new Error('This BMP pixel data is truncated.');

  const topDown=signedHeight<0,palette:{r:number;g:number;b:number}[]=[];
  if(bitsPerPixel<=8){
    const paletteCount=u32(bytes,46)||1<<bitsPerPixel,paletteStart=14+headerSize;
    if(paletteCount>(1<<bitsPerPixel)||paletteStart+paletteCount*4>pixelOffset||paletteStart+paletteCount*4>bytes.length)throw new Error('This BMP color table is malformed.');
    for(let i=0;i<paletteCount;i++){const p=paletteStart+i*4;palette.push({b:bytes[p],g:bytes[p+1],r:bytes[p+2]});}
  }

  let redMask=0,greenMask=0,blueMask=0,alphaMask=0;
  if(bitsPerPixel===16&&compression===0){redMask=0x7c00;greenMask=0x03e0;blueMask=0x001f;}
  else if(bitsPerPixel===32&&compression===0){redMask=0x00ff0000;greenMask=0x0000ff00;blueMask=0x000000ff;}
  else if(compression===3||compression===6){
    const masksStart=headerSize>=52?54:14+headerSize;
    const maskCount=compression===6?4:3;
    if(masksStart+maskCount*4>pixelOffset||masksStart+maskCount*4>bytes.length)throw new Error('BMP color masks are truncated.');
    redMask=u32(bytes,masksStart);greenMask=u32(bytes,masksStart+4);blueMask=u32(bytes,masksStart+8);
    if(maskCount===4)alphaMask=u32(bytes,masksStart+12);
    if(!redMask||!greenMask||!blueMask)throw new Error('This BMP has invalid color masks.');
  }

  const data=new Uint8ClampedArray(pixelCount*4);
  for(let y=0;y<height;y++){
    const sourceY=topDown?y:height-1-y,row=pixelOffset+sourceY*rowStride;
    for(let x=0;x<width;x++){
      let r:number,g:number,b:number,a=255;
      if(bitsPerPixel<=8){
        const byte=bytes[row+(bitsPerPixel===8?x:Math.floor(x*bitsPerPixel/8))];
        const shift=bitsPerPixel===8?0:8-bitsPerPixel-(x*bitsPerPixel%8);
        const color=palette[(byte>>>shift)&((1<<bitsPerPixel)-1)];
        if(!color)throw new Error('This BMP references a missing palette color.');
        ({r,g,b}=color);
      }else if(bitsPerPixel===24){const p=row+x*3;b=bytes[p];g=bytes[p+1];r=bytes[p+2];}
      else if(bitsPerPixel===16){const p=row+x*2,value=u16(bytes,p);r=channel(value,redMask);g=channel(value,greenMask);b=channel(value,blueMask);}
      else {const p=row+x*4,value=u32(bytes,p);r=channel(value,redMask);g=channel(value,greenMask);b=channel(value,blueMask);if(alphaMask)a=channel(value,alphaMask);}
      const dest=(y*width+x)*4;data[dest]=r;data[dest+1]=g;data[dest+2]=b;data[dest+3]=a;
    }
  }
  return {width,height,data};
}
