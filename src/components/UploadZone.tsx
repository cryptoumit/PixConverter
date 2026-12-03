import { useState, type RefObject } from 'react';
import { Icon } from './Icon';

const supported = 'PNG / APNG · JPEG · WebP · GIF · BMP · HEIC / HEIF · SVG · AVIF (browser dependent)';

type Props = {
  pickerRef: RefObject<HTMLInputElement>;
  onFiles: (files: FileList | File[]) => void;
  onPasteImage: () => void;
};

export function UploadZone({ pickerRef, onFiles, onPasteImage }: Props) {
  const [dragging, setDragging] = useState(false);
  return <section className={`dropzone ${dragging ? 'dragging' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); onFiles(event.dataTransfer.files); }}>
    <input ref={pickerRef} type="file" accept=".png,.apng,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.heic,.heif,.svg,image/png,image/apng,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,image/heif,image/svg+xml" multiple hidden onChange={event => { if (event.target.files) onFiles(event.target.files); event.target.value = ''; }} />
    <div className="upload-icon"><Icon name="plus" /></div>
    <div><h2>Drop your images here</h2><p>or <button className="text-button" onClick={() => pickerRef.current?.click()}>browse files</button> from your device</p><small>{supported}</small></div>
    <div className="drop-actions"><button className="paste-button" onClick={onPasteImage}><Icon name="paste" /><span>Paste Image from Clipboard</span></button><button className="browse-button" onClick={() => pickerRef.current?.click()}>Choose images <span>↗</span></button></div>
  </section>;
}
