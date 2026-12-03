import { useEffect, useRef, useState } from 'react';
import { filesFromPaste, clipboardBlobToFile } from './clipboard';
import type { Format } from './converter';
import { useConversion } from './hooks/useConversion';
import { useImageQueue } from './hooks/useImageQueue';
import type { QueueItem } from './queueTypes';
import { ConversionSettings, type SettingsActions, type SettingsValues } from './components/ConversionSettings';
import { Icon } from './components/Icon';
import { ImageQueue } from './components/ImageQueue';
import { UploadZone } from './components/UploadZone';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const savedTheme = window.localStorage.getItem('pixconverter-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
    } catch {
      // Storage can be disabled; the system preference still provides a default.
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [target, setTarget] = useState<Format>('WEBP');
  const [quality, setQuality] = useState(82);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [keep, setKeep] = useState(true);
  const [upscale, setUpscale] = useState(false);
  const [background, setBackground] = useState('#ffffff');
  const [firstFrameOnly, setFirstFrameOnly] = useState(false);
  const [notice, setNotice] = useState('');
  const pickerRef = useRef<HTMLInputElement>(null);
  const { items, updateItems, addFiles, removeItem, clearItems } = useImageQueue();
  const conversion = useConversion(items, updateItems, { target, quality, width, height, keep, upscale, background }, setNotice);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('pixconverter-theme', theme);
    } catch {
      // Keep the selected theme for this session when storage is unavailable.
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#141a16' : '#f6f7f4');
  }, [theme]);

  const pasteFromClipboard = async () => {
    setNotice('');
    if (!navigator.clipboard?.read) {
      setNotice('Clipboard reading is unavailable here. Copy an image, then press Ctrl+V or Command+V while PixConverter is focused.');
      return;
    }
    try {
      const entries = await navigator.clipboard.read();
      const files: File[] = [];
      for (const [index, entry] of entries.entries()) {
        const type = entry.types.find(value => value.startsWith('image/'));
        if (!type) continue;
        const file = clipboardBlobToFile(await entry.getType(type), index + 1);
        if (file) files.push(file);
      }
      if (!files.length) {
        setNotice('No image was found in the clipboard. Copy an image and try again.');
        return;
      }
      await addFiles(files);
    } catch {
      setNotice('Could not read the clipboard. Check browser permission, or copy an image and press Ctrl+V or Command+V while PixConverter is focused.');
    }
  };

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const eventTarget = event.target instanceof HTMLElement ? event.target : null;
      if (eventTarget?.isContentEditable || eventTarget?.closest('input,textarea,select,[contenteditable="true"]')) return;
      const files = filesFromPaste(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      setNotice('');
      void addFiles(files);
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [addFiles]);

  const values: SettingsValues = { target, quality, width, height, keep, upscale, background, firstFrameOnly };
  const actions: SettingsActions = { setTarget, setQuality, setWidth, setHeight, setKeep, setUpscale, setBackground, setFirstFrameOnly };
  const eligibleCount = items.filter(item => item.status === 'ready' || item.status === 'cancelled' || item.status === 'error' && !!item.info && !item.result).length;
  const doneCount = conversion.done.length;
  const downloadItem = (item: QueueItem) => conversion.download(item);

  return <main className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brandmark"><Icon name="image" /></span><span>pix<span className="brand-light">converter</span></span></a><div className="topbar-actions"><button className="theme-toggle" type="button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'dark'} onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button><div className="local-pill"><Icon name="shield" /><span>Files stay on your device</span></div></div></header>
    <section className="intro"><div><div className="eyebrow"><span className="live-dot" /> PRIVATE BY DESIGN</div><h1>Convert images.<br /><span>Keep them local.</span></h1><p>A simple, private workspace for your images. Nothing leaves your device.</p></div><div className="intro-art"><div className="art-halo" /><div className="art-card art-back"><i /><i /><i /></div><div className="art-card art-front"><div className="art-sun" /><div className="art-mountain" /><div className="art-mountain second" /></div><div className="art-badge"><Icon name="spark" /></div></div></section>
    <UploadZone pickerRef={pickerRef} onFiles={files => { void addFiles(files); }} onPasteImage={() => { void pasteFromClipboard(); }} />
    <div className="workspace">
      <ImageQueue items={items} target={target} busy={conversion.busy} pickerRef={pickerRef} onRemove={removeItem} onDownload={downloadItem} onClear={clearItems} />
      <ConversionSettings
        items={items}
        values={values}
        actions={actions}
        busy={conversion.busy}
        cancelling={conversion.cancelling}
        progress={conversion.progress}
        eligibleCount={eligibleCount}
        doneCount={doneCount}
        notice={notice}
        onConvert={() => { void conversion.convertAll(); }}
        onCancel={conversion.cancel}
        onDownloadZip={() => { void conversion.downloadZip(); }}
      />
    </div>
    <footer><span>PixConverter <i>·</i> Made for your images</span><span>NO UPLOADS. NO ACCOUNTS. JUST CONVERT.</span></footer>
  </main>;
}
