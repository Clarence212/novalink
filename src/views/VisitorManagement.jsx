import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CalendarDays, Camera, Clipboard, Download, History as HistoryIcon, IdCard, LogIn, LogOut, Plus,
  QrCode, Search, ShieldCheck, UsersRound, X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import { ConfirmDialog, EmptyState, PageHeader, StatCard } from '../components/ui/Primitives';

const localDate = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
};

const inputClass = 'w-full rounded-xl border border-slate-600 bg-slate-700 px-3 py-2 text-xs text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-blue-500';
const primaryButton = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-600 bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50';
const statusClass = {
  active: 'border-blue-200 bg-blue-50 text-blue-800',
  used: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-700',
  expired: 'border-red-200 bg-red-50 text-red-800',
};
const ID_TYPES = [
  'Driver License', 'PhilSys National ID', 'Passport', 'UMID',
  'Postal ID', 'Voter ID', 'PhilHealth ID', 'SSS ID', 'Other Government ID',
];
const PassStatus = ({ value }) => <span className={`rounded-full border px-2 py-1 text-[10px] font-bold uppercase ${statusClass[value] || statusClass.cancelled}`}>{value}</span>;
const Field = ({ label, children }) => <label className="block space-y-1"><span className="text-xs font-medium text-slate-400">{label}</span>{children}</label>;

const PassQr = ({ passCode }) => {
  const [source, setSource] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(passCode, { width: 240, margin: 2, errorCorrectionLevel: 'M' })
      .then((image) => { if (active) setSource(image); })
      .catch(() => { if (active) setSource(''); });
    return () => { active = false; };
  }, [passCode]);
  return <div className="flex h-44 w-44 shrink-0 items-center justify-center rounded-xl bg-white p-2">
    {source ? <img src={source} alt={`Visitor pass QR code ${passCode}`} className="h-full w-full object-contain" /> : <span className="text-xs text-slate-500">Preparing QR…</span>}
  </div>;
};

const QrCamera = ({ onCode }) => {
  const reactId = useId();
  const elementId = `visitor-qr-camera-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const onCodeRef = useRef(onCode);
  const lastCodeRef = useRef({ code: '', at: 0 });
  const scanLockedRef = useRef(false);
  const rearmTimerRef = useRef(null);
  const decodedHandlerRef = useRef(null);
  const missHandlerRef = useRef(null);
  const scannerRef = useRef(null);
  const [cameras, setCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [switchingCamera, setSwitchingCamera] = useState(false);
  useEffect(() => { onCodeRef.current = onCode; }, [onCode]);
  decodedHandlerRef.current = (decoded) => {
    if (rearmTimerRef.current) clearTimeout(rearmTimerRef.current);
    rearmTimerRef.current = null;
    if (scanLockedRef.current) return;
    const now = Date.now();
    scanLockedRef.current = true;
    if (decoded === lastCodeRef.current.code && now - lastCodeRef.current.at < 2500) return;
    lastCodeRef.current = { code: decoded, at: now };
    onCodeRef.current(decoded);
  };
  missHandlerRef.current = () => {
    if (!scanLockedRef.current || rearmTimerRef.current) return;
    rearmTimerRef.current = setTimeout(() => {
      scanLockedRef.current = false;
      rearmTimerRef.current = null;
    }, 1500);
  };
  useEffect(() => {
    let active = true;
    const qrConfig = { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 };
    const begin = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        const scanner = new Html5Qrcode(elementId, { verbose: false });
        scannerRef.current = scanner;
        await scanner.start({ facingMode: 'environment' }, qrConfig, (value) => decodedHandlerRef.current?.(value), () => missHandlerRef.current?.());
        if (!active) return;
        const devices = await Html5Qrcode.getCameras();
        if (active) setCameras(devices || []);
      } catch (error) {
        if (active) setCameraError(error?.message || 'Could not open the camera. Check browser camera permission and use localhost or HTTPS.');
      }
    };
    begin();
    return () => {
      active = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (rearmTimerRef.current) clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
      if (scanner?.isScanning) scanner.stop().then(() => scanner.clear()).catch(() => {});
      else scanner?.clear?.();
    };
  }, [elementId]);
  const changeCamera = async (event) => {
    const deviceId = event.target.value;
    setSelectedCamera(deviceId);
    const scanner = scannerRef.current;
    if (!scanner) return;
    setSwitchingCamera(true);
    setCameraError('');
    try {
      if (scanner.isScanning) await scanner.stop();
      await scanner.start(deviceId || { facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 }, (value) => decodedHandlerRef.current?.(value), () => missHandlerRef.current?.());
    } catch (error) {
      setCameraError(error?.message || 'Could not switch to that camera.');
    } finally { setSwitchingCamera(false); }
  };
  return <div>
    <label className="mb-2 flex items-center gap-3 text-xs text-slate-300"><span className="shrink-0 font-semibold">Camera</span><select value={selectedCamera} onChange={changeCamera} disabled={switchingCamera || cameras.length === 0} className="min-h-10 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-slate-100 outline-none focus:border-blue-500"><option value="">Automatic (recommended)</option>{cameras.map((camera, index) => <option key={camera.id} value={camera.id}>{camera.label || `Camera ${index + 1}`}</option>)}</select></label>
    {switchingCamera && <p className="mb-2 text-xs text-blue-300">Switching camera…</p>}
    <div id={elementId} className="min-h-56 overflow-hidden rounded-xl bg-black" />
    {cameras.length === 0 && !cameraError && <p className="mt-2 text-xs text-slate-500">Allow camera access to list available cameras.</p>}
    {cameraError && <p className="mt-2 text-xs text-amber-300">{cameraError}</p>}
  </div>;
};

const IdPhotoCamera = ({ onImage, onClose }) => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((stream) => {
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => setError('Camera unavailable. Allow camera access or choose an ID photo instead.'));
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  const capture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) onImage(new File([blob], 'visitor-id.png', { type: 'image/png' }));
    }, 'image/png');
  };
  return <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-3">
    <video ref={videoRef} autoPlay playsInline className="max-h-80 w-full rounded-lg bg-black" />
    {error && <p className="text-xs text-amber-300">{error}</p>}
    <div className="flex gap-2"><button type="button" onClick={capture} className={primaryButton}><Camera className="h-4 w-4" /> Capture ID</button><button type="button" onClick={onClose} className={secondaryButton}>Close camera</button></div>
  </div>;
};

const makeOcrVariants = async (file) => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(3, Math.max(0.4, 2200 / Math.max(bitmap.width, bitmap.height)));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const original = document.createElement('canvas');
  original.width = width;
  original.height = height;
  const originalContext = original.getContext('2d', { willReadFrequently: true });
  if (!originalContext) throw new Error('Image processing is unavailable.');
  originalContext.imageSmoothingEnabled = true;
  originalContext.imageSmoothingQuality = 'high';
  originalContext.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const enhanced = document.createElement('canvas');
  enhanced.width = width;
  enhanced.height = height;
  const enhancedContext = enhanced.getContext('2d', { willReadFrequently: true });
  const image = originalContext.getImageData(0, 0, width, height);
  let totalLuminance = 0;
  for (let index = 0; index < image.data.length; index += 4) {
    const luminance = image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114;
    totalLuminance += luminance;
    const contrast = Math.max(0, Math.min(255, (luminance - 128) * 1.45 + 128));
    image.data[index] = contrast;
    image.data[index + 1] = contrast;
    image.data[index + 2] = contrast;
  }
  enhancedContext.putImageData(image, 0, 0);

  const threshold = Math.max(105, Math.min(190, totalLuminance / (width * height)));
  const binary = document.createElement('canvas');
  binary.width = width;
  binary.height = height;
  const binaryContext = binary.getContext('2d', { willReadFrequently: true });
  const binaryImage = enhancedContext.getImageData(0, 0, width, height);
  for (let index = 0; index < binaryImage.data.length; index += 4) {
    const value = binaryImage.data[index] > threshold ? 255 : 0;
    binaryImage.data[index] = value;
    binaryImage.data[index + 1] = value;
    binaryImage.data[index + 2] = value;
  }
  binaryContext.putImageData(binaryImage, 0, 0);
  return [{ image: enhanced, psm: '11' }, { image: enhanced, psm: '6' }, { image: original, psm: '11' }, { image: binary, psm: '11' }];
};

const extractIdFields = (text, identityDocumentType) => {
    const editDistance = (left, right) => {
      const a = left.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
      const b = right.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
      let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
      for (let row = 1; row <= a.length; row += 1) {
        const current = [row];
        for (let column = 1; column <= b.length; column += 1) {
          current[column] = Math.min(current[column - 1] + 1, previous[column] + 1, previous[column - 1] + (a[row - 1] === b[column - 1] ? 0 : 1));
        }
        previous = current;
      }
      return previous[b.length];
    };
    const labelValue = (aliases) => {
      const lines = text.split('\n');
      const commonLabels = /^(?:FULL NAME|NAME|SURNAME|LAST NAME|FAMILY NAME|GIVEN NAMES?|FIRST NAME|MIDDLE NAME|ADDRESS|RESIDENCE|LICENSE|LICENSE NO|ID NUMBER|DATE OF BIRTH|SEX|NATIONALITY|DOCUMENT NUMBER)$/i;
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex];
        const tokens = [...line.matchAll(/[A-Z0-9]+/gi)];
        for (const alias of aliases) {
          const expected = alias.toUpperCase().match(/[A-Z0-9]+/g) || [];
          const found = tokens.slice(0, expected.length);
          if (found.length !== expected.length) continue;
          const closeLabel = expected.every((word, index) => {
            const allowance = word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0;
            return editDistance(found[index][0].toUpperCase(), word) <= allowance;
          });
          if (!closeLabel) continue;
          const lastToken = found[found.length - 1];
          const sameLine = line.slice(lastToken.index + lastToken[0].length).replace(/^[:#\s-]+/, '').trim();
          if (sameLine) return sameLine;
          for (let nextLine = lineIndex + 1; nextLine < lines.length; nextLine += 1) {
            const value = lines[nextLine].trim();
            if (value && !commonLabels.test(value)) return value;
            if (value && commonLabels.test(value)) break;
          }
        }
      }
      return '';
    };
    const getAamva = (tag) => text.match(new RegExp(`(?:^|\\n)${tag}([A-Z0-9 ,.'/-]+)\\s*(?=\\n|$)`, 'i'))?.[1]?.trim() || '';
    const aamvaLast = getAamva('DCS');
    const aamvaFirst = getAamva('DAC');
    const aamvaMiddle = getAamva('DAD');
    const cleanName = (value) => String(value || '').toUpperCase().replace(/[01586]/g, (digit) => ({ 0: 'O', 1: 'I', 5: 'S', 8: 'B', 6: 'G' })[digit]).replace(/[^A-Z ,.'-]/g, ' ').replace(/\s+/g, ' ').trim();
    const labeledName = labelValue(['FULL NAME', 'LICENSEE', 'DRIVER NAME', 'NAME']);
    const surname = labelValue(['SURNAME', 'LAST NAME', 'FAMILY NAME']);
    const givenName = labelValue(['GIVEN NAMES', 'GIVEN NAME', 'FIRST NAME']);
    const middleName = labelValue(['MIDDLE NAME']);
    const numberLabel = /\b(?:DRIVER'?S?\s+LICENSE|LICENSE|LIC|DL|ID|PASSPORT)\s*(?:NO\.?|NUMBER|#)\s*[:#-]?\s*([A-Z0-9-]{5,24})\b/i;
    const nationalNumber = text.match(/\b(?:CRN|PCN|PHILSYS\s*(?:CARD\s*)?NUMBER)\s*[:#-]?\s*([A-Z0-9-]{6,24})\b/i)?.[1];
    const labeledNumber = labelValue(['DRIVER LICENSE NO', 'DRIVERS LICENSE NO', 'LICENSE NO', 'LICENSE NUMBER', 'DL NO', 'ID NO', 'PASSPORT NO', 'CRN', 'PCN', 'PHILSYS NUMBER']);
    const address = labelValue(['ADDRESS', 'RESIDENCE', 'ADDR'])
      || text.match(/\b(?:ADDRESS|RESIDENCE|ADDR)\s*[:#-]\s*([A-Z0-9 ,.'#/-]{5,150})(?=\n|$)/im)?.[1]?.trim()
      || getAamva('DAG');
    const ignoredNameWords = new Set(['REPUBLIC', 'PHILIPPINES', 'PHILIPPINE', 'GOVERNMENT', 'LICENSE', 'LICENCE', 'DRIVER', 'IDENTIFICATION', 'IDENTITY', 'NATIONAL', 'PHILSYS', 'CARD', 'PASSPORT', 'NAME', 'SURNAME', 'GIVEN', 'FIRST', 'MIDDLE', 'LAST', 'ADDRESS', 'RESIDENCE', 'DATE', 'BIRTH', 'SEX', 'HEIGHT', 'WEIGHT', 'SIGNATURE', 'CLASS', 'EXPIRY', 'EXPIRES', 'ISSUED', 'VALID', 'UNTIL', 'COUNTRY', 'AUTHORITY', 'OFFICE']);
    const nameLineCandidates = text.split('\n').map((line) => {
      const words = (line.toUpperCase().match(/[A-Z0-9][A-Z0-9'-]*/g) || [])
        .filter((word) => !ignoredNameWords.has(word) && word.length > 1 && !/^\d+$/.test(word));
      const nameWords = words.map((word) => word.replace(/[01586]/g, (digit) => ({ 0: 'O', 1: 'I', 5: 'S', 8: 'B', 6: 'G' })[digit]));
      if (nameWords.length < 2 || nameWords.length > 4) return null;
      const candidate = nameWords.join(' ');
      if (candidate.length < 6 || candidate.length > 70) return null;
      return { candidate, score: 30 - Math.abs(nameWords.length - 2) * 4 + Math.min(candidate.length, 30) / 10 };
    }).filter(Boolean).sort((left, right) => right.score - left.score);
    const looseWords = (text.toUpperCase().match(/[A-Z][A-Z'-]{2,}/g) || []).filter((word) => !ignoredNameWords.has(word));
    const fallbackName = nameLineCandidates[0]?.candidate
      || [...new Set(looseWords)].sort((left, right) => right.length - left.length).slice(0, 2).join(' ');
    const fallbackNumber = (text.toUpperCase().match(/[A-Z0-9-]{5,24}/g) || [])
      .filter((value) => !/^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(value))
      .map((value) => ({ value, digits: (value.match(/\d/g) || []).length, letters: (value.match(/[A-Z]/g) || []).length }))
      .filter((item) => item.digits >= 3 || (item.digits >= 2 && item.letters >= 3))
      .sort((left, right) => (right.digits * 3 + Math.min(right.letters, 4)) - (left.digits * 3 + Math.min(left.letters, 4)))[0]?.value || '';
    const fallbackIdWord = (text.toUpperCase().match(/[A-Z0-9-]{5,24}/g) || [])
      .filter((value) => !/^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(value) && !ignoredNameWords.has(value) && !fallbackName.split(/\s+/).includes(value))
      .sort((left, right) => right.length - left.length)[0] || '';
    const name = [aamvaFirst, aamvaMiddle, aamvaLast].filter(Boolean).join(' ')
      || [givenName, middleName, surname].filter(Boolean).join(' ')
      || labeledName
      || fallbackName;
    const numberText = getAamva('DAQ') || nationalNumber || labeledNumber.match(/[A-Z0-9-]{5,24}/i)?.[0] || text.match(numberLabel)?.[1] || fallbackNumber || fallbackIdWord;
    const numberDigits = (numberText.match(/\d/g) || []).length;
    const normalizedNumber = numberDigits >= 3
      ? numberText.toUpperCase().replace(/(?<=\d)[OQ](?=\d)/g, '0').replace(/(?<=\d)[IL](?=\d)/g, '1').replace(/(?<=\d)S(?=\d)/g, '5').replace(/\s/g, '')
      : numberText.toUpperCase().replace(/\s/g, '');
    return {
      visitorName: cleanName(name).slice(0, 120),
      identityDocumentType,
      identityDocumentNumber: normalizedNumber.slice(0, 80),
      identityAddress: String(address || '').replace(/\s+/g, ' ').slice(0, 190),
    };
};

const readLicenseImage = async (file, identityDocumentType) => {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const variants = await makeOcrVariants(file);
    const candidates = [];
    for (const variant of variants) {
      await worker.setParameters({ tessedit_pageseg_mode: variant.psm, preserve_interword_spaces: '1', user_defined_dpi: '300' });
      const result = await worker.recognize(variant.image);
      const text = String(result?.data?.text || '').replace(/\r/g, '\n').trim();
      const fields = extractIdFields(text, identityDocumentType);
      const confidence = Number(result?.data?.confidence || 0);
      const score = confidence
        + (fields.visitorName ? 45 : 0)
        + (fields.identityDocumentNumber ? 50 : 0)
        + (fields.identityAddress ? 12 : 0)
        + Math.min(text.length / 40, 8);
      candidates.push({ fields, text, confidence, score });
    }
    candidates.sort((left, right) => right.score - left.score);
    const best = candidates[0] || { fields: extractIdFields('', identityDocumentType), text: '', confidence: 0 };
    const pickField = (key) => candidates.find((candidate) => candidate.fields[key])?.fields[key] || '';
    return {
      visitorName: pickField('visitorName'),
      identityDocumentType,
      identityDocumentNumber: pickField('identityDocumentNumber'),
      identityAddress: pickField('identityAddress'),
      recognizedText: candidates.map((candidate, index) => `OCR pass ${index + 1}${index === 0 ? ' (best match)' : ''}:\n${candidate.text}`).join('\n\n').slice(0, 3500) || best.text,
      confidence: Math.round(best.confidence),
    };
  } finally {
    await worker.terminate();
  }
};

const ResidentPasses = () => {
  const { visitorPasses, visitorPassesReady, createVisitorPass, cancelVisitorPass, showToast } = useApp();
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState('');
  const [cancellingPass, setCancellingPass] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [today, setToday] = useState(localDate);
  const [form, setForm] = useState({ visitorName: '', contactNumber: '', purpose: '', vehiclePlate: '', visitDate: localDate() });
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDate()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const submit = async (event) => {
    event.preventDefault(); setBusy('create');
    const result = await createVisitorPass(form); setBusy('');
    if (result.success) { setForm({ visitorName: '', contactNumber: '', purpose: '', vehiclePlate: '', visitDate: localDate() }); setShowForm(false); }
  };
  const cancel = async (id) => { setBusy(id); await cancelVisitorPass(id); setBusy(''); setCancellingPass(null); };
  const passIsExpired = (pass) => pass.status === 'expired' || pass.visitDate < today;
  const isInHistory = (pass) => passIsExpired(pass) || pass.status === 'cancelled' || (pass.status === 'used' && Boolean(pass.exitTime));
  const activePasses = visitorPasses.filter((pass) => !isInHistory(pass));
  const historyPasses = visitorPasses.filter(isInHistory);
  const copyCode = async (code) => {
    try { await navigator.clipboard.writeText(code); showToast('Visitor pass code copied.', 'success'); }
    catch { showToast(`Pass code: ${code}`, 'info'); }
  };

  return <div className="resident-feature-page mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
    <PageHeader eyebrow="Visitor access" title="Visitor Passes" description="Create a pass for your visitor. Their QR code is scanned at the gate when they enter and leave." actions={<button type="button" disabled={!visitorPassesReady} onClick={() => setShowForm((value) => !value)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-5 w-5" /> Create visitor pass</button>} />
    <section className="resident-feature-banner grid gap-5 p-5 sm:grid-cols-3 sm:p-7" aria-label="How visitor passes work">
      {[{ number: '1', title: 'Enter visitor details', text: 'Add their name, contact number, purpose, and visit date.', icon: IdCard }, { number: '2', title: 'Share the QR code', text: 'Show or send the pass to your visitor before arrival.', icon: QrCode }, { number: '3', title: 'Scan at the gate', text: 'Security scans the same QR at entry and when leaving.', icon: ShieldCheck }].map((step) => <div key={step.number} className="flex items-start gap-4"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-blue-100 bg-white text-blue-700 shadow-sm"><step.icon className="h-6 w-6" /></span><div><p className="text-sm font-extrabold uppercase tracking-wider text-blue-800">Step {step.number}</p><h2 className="mt-1 text-lg font-extrabold text-slate-900">{step.title}</h2><p className="mt-1 text-base leading-6 text-slate-700">{step.text}</p></div></div>)}
    </section>
    {!visitorPassesReady && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-base leading-7 text-amber-950">Visitor passes are not ready yet. The administrator needs to apply the visitor-pass database migration before they can be used.</div>}
    {showForm && visitorPassesReady && <form onSubmit={submit} className="resident-feature-panel p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><IdCard className="h-5 w-5" /></span><div><h3 className="text-xl font-extrabold text-slate-900">Visitor information</h3><p className="text-base text-slate-600">The pass is valid on the selected visit date only.</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Visitor name"><input required maxLength="120" className={inputClass} value={form.visitorName} onChange={(e) => setForm({ ...form, visitorName: e.target.value })} /></Field>
        <Field label="Contact number"><input required maxLength="30" className={inputClass} value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} /></Field>
        <Field label="Purpose"><input required maxLength="120" className={inputClass} placeholder="Personal visit, delivery, service…" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} /></Field>
        <Field label="Vehicle plate (optional)"><input maxLength="30" className={inputClass} value={form.vehiclePlate} onChange={(e) => setForm({ ...form, vehiclePlate: e.target.value.toUpperCase() })} /></Field>
        <Field label="Visit date"><input required type="date" min={localDate()} className={inputClass} value={form.visitDate} onChange={(e) => setForm({ ...form, visitDate: e.target.value })} /></Field>
      </div>
      <div className="mt-5 flex flex-wrap gap-3"><button disabled={busy === 'create'} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800 disabled:opacity-60"><Plus className="h-5 w-5" /> Generate QR pass</button><button type="button" onClick={() => setShowForm(false)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div>
    </form>}
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="ui-eyebrow">Visitor access</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">{showHistory ? 'Pass history' : 'Active passes'}</h2></div><div className="flex items-center gap-3"><span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{showHistory ? historyPasses.length : activePasses.length} {showHistory ? 'history' : 'active'}</span><button type="button" onClick={() => setShowHistory((value) => !value)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold ${showHistory ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}><HistoryIcon className="h-4 w-4" />{showHistory ? 'Active passes' : `History (${historyPasses.length})`}</button></div></div>
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {(showHistory ? historyPasses : activePasses).map((pass) => {
        const visitDayPassed = passIsExpired(pass);
        const qrVisible = !showHistory && !visitDayPassed && pass.status !== 'cancelled';
        const displayStatus = visitDayPassed ? 'expired' : pass.status;
        return <article key={pass.id} className="resident-feature-panel relative overflow-hidden p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-blue-700 via-blue-500 to-cyan-400" />
        <div className="flex items-start justify-between gap-3 pt-1"><div><p className="text-sm font-extrabold uppercase tracking-wider text-blue-800">Visitor</p><h3 className="mt-1 text-xl font-extrabold text-slate-950">{pass.visitorName}</h3><p className="mt-1 text-base text-slate-600">{pass.contactNumber}</p></div><PassStatus value={displayStatus} /></div>
        {qrVisible && <div className="mt-5 grid gap-4 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="order-2 min-w-0 sm:order-1"><p className="text-sm font-extrabold uppercase tracking-wider text-blue-800">Show this at the gate</p><p className="mt-1 text-base leading-6 text-slate-600">Security scans this code at arrival and departure.</p><div className="mt-4 rounded-xl border border-slate-200 bg-white px-3 py-2.5"><p className="text-sm font-bold text-slate-500">Pass code</p><p className="mt-1 break-all font-mono text-lg font-black tracking-wider text-slate-900">{pass.passCode}</p></div><button type="button" onClick={() => copyCode(pass.passCode)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 text-base font-bold text-blue-800 hover:bg-blue-50"><Clipboard className="h-4 w-4" /> Copy pass code</button></div><div className="qr-code-canvas order-1 flex justify-center rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:order-2"><PassQr passCode={pass.passCode} /></div></div>}
        {showHistory && <div className="mt-5 flex flex-col items-start gap-4 border-l-4 border-rose-400 pl-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-extrabold uppercase tracking-wide text-rose-800">{displayStatus === 'expired' ? 'Expired QR record' : 'Inactive QR record'}</p><p className="mt-1 text-sm leading-6 text-slate-600">This QR is kept for your records and can no longer be used at the gate.</p><p className="mt-2 break-all font-mono text-sm font-bold text-slate-800">{pass.passCode}</p></div><div className="qr-code-canvas rounded-xl border border-slate-200 bg-white p-2"><PassQr passCode={pass.passCode} /></div></div>}
        {visitDayPassed && !showHistory && <p className="mt-5 border-l-4 border-rose-400 pl-4 text-base leading-6 text-rose-900">This pass has expired. Its record and QR are in History.</p>}
        <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2"><div><dt className="text-sm font-bold uppercase tracking-wide text-slate-500">Visit date</dt><dd className="mt-1 text-base font-bold text-slate-900">{pass.visitDate}</dd></div><div><dt className="text-sm font-bold uppercase tracking-wide text-slate-500">Purpose</dt><dd className="mt-1 text-base font-semibold text-slate-800">{pass.purpose}</dd></div>{pass.vehiclePlate && <div className="sm:col-span-2"><dt className="text-sm font-bold uppercase tracking-wide text-slate-500">Vehicle plate</dt><dd className="mt-1 font-mono text-base font-bold text-slate-800">{pass.vehiclePlate}</dd></div>}</dl>
        {pass.status === 'active' && !visitDayPassed && !showHistory && <button type="button" disabled={busy === pass.id} onClick={() => setCancellingPass(pass)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-base font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"><X className="h-4 w-4" /> Cancel pass</button>}
      </article>;
      })}
    </div>
    {(showHistory ? historyPasses : activePasses).length === 0 && visitorPassesReady && <div className="resident-feature-panel"><EmptyState icon={showHistory ? HistoryIcon : UsersRound} title={showHistory ? 'No pass history yet' : 'No active visitor passes'} description={showHistory ? 'Used, cancelled, and expired passes will be kept here.' : 'Create a pass when a visitor needs one-time access to the community.'} action={!showHistory && <button type="button" onClick={() => setShowForm(true)} className="rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Create a visitor pass</button>} /></div>}
    </section>
    <ConfirmDialog open={Boolean(cancellingPass)} title="Cancel this visitor pass?" description={cancellingPass ? `${cancellingPass.visitorName} will no longer be able to use ${cancellingPass.passCode}.` : ''} impact="Cancellation takes effect immediately and the same code cannot be reactivated." confirmLabel="Cancel Pass" busy={Boolean(cancellingPass && busy === cancellingPass.id)} onCancel={() => setCancellingPass(null)} onConfirm={() => cancel(cancellingPass.id)} />
  </div>;
};

const GateVisitorManagement = () => {
  const {
    visitorLogs, visitorPassesReady, visitorIdScanReady, currentUser,
    addVisitorLog, updateVisitorExit, scanVisitorId, scanVisitorPass,
  } = useApp();
  const [reportDate, setReportDate] = useState(localDate());
  const [search, setSearch] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [showQrCamera, setShowQrCamera] = useState(false);
  const [showIdCamera, setShowIdCamera] = useState(false);
  const [busy, setBusy] = useState('');
  const [passCode, setPassCode] = useState('');
  const [idMessage, setIdMessage] = useState('');
  const [recognizedIdText, setRecognizedIdText] = useState('');
  const [capturedIdImage, setCapturedIdImage] = useState(null);
  const [idPreviewUrl, setIdPreviewUrl] = useState('');
  const [idImageProcessed, setIdImageProcessed] = useState(false);
  const [idForm, setIdForm] = useState({ visitorName: '', identityDocumentType: ID_TYPES[0], identityDocumentNumber: '', identityAddress: '', contactNumber: '', purpose: '', destinationAddress: '', vehiclePlate: '' });
  const [manualForm, setManualForm] = useState({ visitorName: '', contactNumber: '', purpose: '', destinationAddress: '', vehiclePlate: '' });
  const isSecurity = currentUser?.role === 'security';
  const canViewHistory = ['admin', 'security'].includes(currentUser?.role);
  const dayLogs = useMemo(() => visitorLogs.filter((log) => log.entryDate === reportDate), [reportDate, visitorLogs]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return dayLogs.filter((log) => !term || [log.visitorName, log.destinationAddress, log.vehiclePlate, log.hostName, log.identityDocumentNumber].some((value) => String(value || '').toLowerCase().includes(term)));
  }, [dayLogs, search]);
  const onSite = dayLogs.filter((log) => !log.exitTime).length;
  const residentPassEntries = dayLogs.filter((log) => log.entrySource === 'resident_pass').length;
  useEffect(() => {
    if (!capturedIdImage) { setIdPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(capturedIdImage);
    setIdPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [capturedIdImage]);
  const processQr = async (value) => {
    const code = String(value || '').match(/NVL-[A-HJ-NP-Z2-9]{8}/i)?.[0]?.toUpperCase() || String(value || '').trim().toUpperCase();
    if (!code || busy) return;
    setBusy('qr'); setPassCode(code);
    await scanVisitorPass(code);
    setBusy(''); setPassCode('');
  };
  const processIdPhoto = async (file) => {
    if (!file) return;
    setIdImageProcessed(true);
    setRecognizedIdText('');
    setIdForm((current) => ({ visitorName: '', identityDocumentType: current.identityDocumentType, identityDocumentNumber: '', identityAddress: '', contactNumber: '', purpose: '', destinationAddress: '', vehiclePlate: '' }));
    setBusy('ocr'); setIdMessage('Reading ID on this device…');
    try {
      const extracted = await readLicenseImage(file, idForm.identityDocumentType);
      const { recognizedText, ...fields } = extracted;
      setRecognizedIdText(recognizedText);
      setIdForm((current) => ({ ...current, ...fields, identityDocumentType: current.identityDocumentType }));
      setIdMessage(fields.visitorName || fields.identityDocumentNumber
        ? 'Closest guesses from the photo are filled in. Check them against the captured image before recording.'
        : 'No readable words were found in this photo. Retake it closer and steadier; the captured image stays available here.');
    } catch {
      setRecognizedIdText('');
      setIdMessage('Could not read this image. Try a clear, well-lit photo with the full ID in frame.');
    } finally { setBusy(''); }
  };
  const chooseIdImage = (file) => {
    if (!file) return;
    setCapturedIdImage(file);
    setRecognizedIdText('');
    setIdImageProcessed(false);
    setIdMessage('Photo captured. Review it, then choose Scan ID image.');
  };
  const scanCapturedIdImage = () => processIdPhoto(capturedIdImage);
  const submitIdScan = async (event) => {
    event.preventDefault(); setBusy('id');
    const result = await scanVisitorId(idForm);
    setBusy('');
    if (result.success) {
      setIdMessage(result.direction === 'exit' ? 'Exit time recorded. The ID may now be cleared.' : 'Entry time recorded. Scan the same ID again when the visitor leaves.');
      setIdForm({ visitorName: '', identityDocumentType: idForm.identityDocumentType, identityDocumentNumber: '', identityAddress: '', contactNumber: '', purpose: '', destinationAddress: '', vehiclePlate: '' });
      setIdImageProcessed(false);
      setRecognizedIdText('');
      setCapturedIdImage(null);
    }
  };
  const submitManual = async (event) => {
    event.preventDefault(); setBusy('manual'); const result = await addVisitorLog(manualForm); setBusy('');
    if (result.success) { setManualForm({ visitorName: '', contactNumber: '', purpose: '', destinationAddress: '', vehiclePlate: '' }); setShowManual(false); }
  };
  const checkout = async (id) => { setBusy(id); await updateVisitorExit(id); setBusy(''); };

  return <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
    <PageHeader eyebrow={isSecurity ? 'Gate operations' : 'Visitor records'} title="Visitor Management" description={isSecurity ? 'Scan resident pass QR codes or a visitor ID to record arrival and departure times.' : 'Review visitor entries, arrival times, and checkout history.'} actions={<>{isSecurity && <button type="button" onClick={() => setShowManual((value) => !value)} className={secondaryButton}><Plus className="h-4 w-4" /> Manual Entry</button>}{canViewHistory && <a href={`/backend/api/visitor_report.php?date=${encodeURIComponent(reportDate)}`} className={primaryButton}><Download className="h-4 w-4" /> Daily CSV</a>}</>} />

    {isSecurity && <div className="grid gap-5 xl:grid-cols-2">
      <section className="space-y-4 rounded-2xl border border-blue-700/50 bg-blue-950/20 p-5">
        <div><h3 className="flex items-center gap-2 text-sm font-bold text-blue-200"><QrCode className="h-4 w-4" /> Resident pass QR</h3><p className="mt-1 text-[11px] text-slate-400">Scan once when the visitor enters and scan the same QR again when they leave. The code expires at the end of its visit date.</p></div>
        {!visitorPassesReady && <p className="text-xs text-amber-300">Migration 003_visitor_passes must be applied before pass scanning is available.</p>}
        {showQrCamera ? <QrCamera onCode={processQr} /> : <button type="button" disabled={!visitorPassesReady} onClick={() => setShowQrCamera(true)} className={primaryButton}><Camera className="h-4 w-4" /> Open QR camera</button>}
        {showQrCamera && <button type="button" onClick={() => setShowQrCamera(false)} className={secondaryButton}>Close camera</button>}
        <form onSubmit={(event) => { event.preventDefault(); processQr(passCode); }} className="flex gap-2 border-t border-slate-700 pt-4"><input disabled={!visitorPassesReady || Boolean(busy)} required maxLength="20" className={`${inputClass} font-mono uppercase tracking-wider`} placeholder="Scan or enter NVL-XXXXXXXX" value={passCode} onChange={(event) => setPassCode(event.target.value.toUpperCase())} /><button disabled={!visitorPassesReady || Boolean(busy)} className={primaryButton}>{busy === 'qr' ? 'Saving…' : 'Record scan'}</button></form>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-700 bg-slate-800 p-5">
        <div><h3 className="flex items-center gap-2 text-sm font-bold text-slate-100"><IdCard className="h-4 w-4 text-blue-300" /> Visitor without a pass</h3><p className="mt-1 text-[11px] text-slate-400">Take or choose the photo first. Then review it and press Scan ID image. The reader enlarges and enhances the image, tries four OCR passes, and makes close word guesses. Keep the ID straight, in focus, and free of glare. The photo stays in this browser.</p></div>
        {!visitorIdScanReady && <p className="text-xs text-amber-300">Apply migration 012_visitor_qr_id_checkin to enable ID-based check-in.</p>}
        <Field label="Type of ID"><select value={idForm.identityDocumentType} onChange={(event) => setIdForm({ ...idForm, identityDocumentType: event.target.value })} className={inputClass}>{ID_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></Field>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!visitorIdScanReady || Boolean(busy)} onClick={() => setShowIdCamera((value) => !value)} className={secondaryButton}><Camera className="h-4 w-4" /> {showIdCamera ? 'Hide ID camera' : 'Take ID photo'}</button>
          <label className={`${secondaryButton} cursor-pointer`}><IdCard className="h-4 w-4" /> Choose ID photo<input type="file" accept="image/*" capture="environment" className="sr-only" disabled={!visitorIdScanReady || Boolean(busy)} onChange={(event) => { chooseIdImage(event.target.files?.[0]); event.target.value = ''; }} /></label>
        </div>
        {showIdCamera && <IdPhotoCamera onClose={() => setShowIdCamera(false)} onImage={(file) => { chooseIdImage(file); setShowIdCamera(false); }} />}
        {capturedIdImage && idPreviewUrl && <div className="flex flex-col gap-3 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:flex-row sm:items-center"><img src={idPreviewUrl} alt="Captured visitor ID for review" className="max-h-56 w-full rounded-lg object-contain sm:w-64" /><div className="space-y-2"><p className="text-xs text-slate-300">Review the captured image before scanning. {capturedIdImage.name}</p><button type="button" disabled={Boolean(busy)} onClick={scanCapturedIdImage} className={primaryButton}><Search className="h-4 w-4" /> {busy === 'ocr' ? 'Reading image…' : 'Scan ID image'}</button></div></div>}
        {busy === 'ocr' && <p className="text-xs text-blue-300">{idMessage}</p>}
        {idMessage && busy !== 'ocr' && <p className="text-xs text-slate-300">{idMessage}</p>}
        {idImageProcessed && <form onSubmit={submitIdScan} className="space-y-3 border-t border-slate-700 pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name on ID"><input required maxLength="120" className={inputClass} value={idForm.visitorName} onChange={(event) => setIdForm({ ...idForm, visitorName: event.target.value })} /></Field>
            <Field label="ID / license number"><input required maxLength="80" className={inputClass} value={idForm.identityDocumentNumber} onChange={(event) => setIdForm({ ...idForm, identityDocumentNumber: event.target.value.toUpperCase() })} /></Field>
            <Field label="Address on ID (optional)"><input maxLength="190" className={inputClass} value={idForm.identityAddress} onChange={(event) => setIdForm({ ...idForm, identityAddress: event.target.value })} /></Field>
            <Field label="Contact number (optional)"><input maxLength="30" className={inputClass} value={idForm.contactNumber} onChange={(event) => setIdForm({ ...idForm, contactNumber: event.target.value })} /></Field>
            <Field label="Purpose (optional)"><input maxLength="120" className={inputClass} value={idForm.purpose} onChange={(event) => setIdForm({ ...idForm, purpose: event.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Resident / destination (optional)"><input maxLength="190" className={inputClass} value={idForm.destinationAddress} onChange={(event) => setIdForm({ ...idForm, destinationAddress: event.target.value })} /></Field></div>
          </div>
          <button disabled={busy === 'id' || !visitorIdScanReady} className={primaryButton}><ShieldCheck className="h-4 w-4" /> {busy === 'id' ? 'Recording…' : 'Record ID scan'}</button>
        </form>}
        {recognizedIdText && <details className="rounded-lg border border-slate-700 px-3 py-2"><summary className="cursor-pointer text-xs font-semibold text-slate-300">Show text detected on ID</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-slate-500">{recognizedIdText}</pre></details>}
      </section>
    </div>}

    {isSecurity && showManual && <form onSubmit={submitManual} className="rounded-2xl border border-slate-700 bg-slate-800 p-5"><h3 className="mb-4 text-sm font-bold text-slate-200">Manual gate entry</h3><div className="grid gap-3 sm:grid-cols-2"><Field label="Visitor name"><input required maxLength="120" className={inputClass} value={manualForm.visitorName} onChange={(e) => setManualForm({ ...manualForm, visitorName: e.target.value })} /></Field><Field label="Contact number"><input required maxLength="30" className={inputClass} value={manualForm.contactNumber} onChange={(e) => setManualForm({ ...manualForm, contactNumber: e.target.value })} /></Field><Field label="Purpose"><input required maxLength="120" className={inputClass} value={manualForm.purpose} onChange={(e) => setManualForm({ ...manualForm, purpose: e.target.value })} /></Field><Field label="Vehicle plate (optional)"><input maxLength="30" className={inputClass} value={manualForm.vehiclePlate} onChange={(e) => setManualForm({ ...manualForm, vehiclePlate: e.target.value.toUpperCase() })} /></Field><div className="sm:col-span-2"><Field label="Destination address or homeowner"><input required maxLength="190" className={inputClass} value={manualForm.destinationAddress} onChange={(e) => setManualForm({ ...manualForm, destinationAddress: e.target.value })} /></Field></div></div><div className="mt-4 flex gap-2"><button disabled={busy === 'manual'} className={primaryButton}>Save Entry</button><button type="button" onClick={() => setShowManual(false)} className={secondaryButton}>Cancel</button></div></form>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Entries" value={dayLogs.length} detail="Recorded today" icon={UsersRound} tone="blue" /><StatCard label="On-site" value={onSite} detail="Awaiting checkout" icon={LogIn} tone="emerald" /><StatCard label="Checked out" value={dayLogs.length - onSite} detail="Completed visits" icon={LogOut} tone="amber" /><StatCard label="Resident-pass entries" value={residentPassEntries} detail="QR check-ins" icon={ShieldCheck} tone="violet" /></div>

    <div className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-800">
      <div className="flex flex-col gap-3 border-b border-slate-700 p-4 md:flex-row md:items-center"><label className="flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-700 px-3 py-2 text-xs text-slate-400"><CalendarDays className="h-4 w-4" /><input type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} className="bg-transparent text-slate-200 outline-none" /></label><label className="flex flex-1 items-center gap-2 rounded-xl border border-slate-600 bg-slate-700 px-3 py-2"><Search className="h-4 w-4 text-slate-500" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search visitor, ID, destination, host, or vehicle…" className="w-full bg-transparent text-xs text-slate-200 outline-none placeholder:text-slate-500" /></label></div>
      <div className="overflow-x-auto"><table data-responsive-table="true" className="w-full min-w-[1100px] text-xs"><thead><tr className="border-b border-slate-700 text-left text-[10px] uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Visitor</th><th className="px-5 py-3">ID</th><th className="px-5 py-3">Purpose</th><th className="px-5 py-3">Destination</th><th className="px-5 py-3">Source</th><th className="px-5 py-3">Entry</th><th className="px-5 py-3">Exit</th><th className="px-5 py-3">Status</th>{isSecurity && <th className="px-5 py-3">Action</th>}</tr></thead><tbody className="divide-y divide-slate-700/50">{filtered.map((log) => <tr key={log.id} className="hover:bg-slate-700/30"><td data-label="Visitor" className="px-5 py-3"><div className="font-medium text-slate-200">{log.visitorName}</div><div className="text-slate-500">{log.contactNumber || 'No contact'}{log.vehiclePlate ? ` · ${log.vehiclePlate}` : ''}</div></td><td data-label="ID" className="px-5 py-3 text-slate-400">{log.identityDocumentType ? <><div>{log.identityDocumentType}</div><div className="font-mono text-slate-500">{log.identityDocumentNumber}</div></> : '—'}</td><td data-label="Purpose" className="px-5 py-3 text-slate-400">{log.purpose || '—'}</td><td data-label="Destination" className="px-5 py-3 text-slate-400">{log.destinationAddress || '—'}</td><td data-label="Source" className="px-5 py-3"><span className="rounded-full bg-slate-700 px-2 py-1 text-[10px] text-slate-300">{log.identityDocumentType ? 'ID scan' : log.entrySource === 'resident_pass' ? 'Resident pass' : 'Gate entry'}</span></td><td data-label="Entry" className="px-5 py-3 text-slate-400">{log.entryTimeDisplay || log.entryTime}</td><td data-label="Exit" className="px-5 py-3 text-slate-500">{log.exitTimeDisplay || '—'}</td><td data-label="Status" className="px-5 py-3">{log.exitTime ? <span className="text-slate-400">Exited</span> : <span className="font-semibold text-emerald-300">On-site</span>}</td>{isSecurity && <td data-label="Action" className="px-5 py-3">{!log.exitTime && <button type="button" disabled={busy === log.id} onClick={() => checkout(log.id)} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"><LogOut className="h-3 w-3" /> Quick Checkout</button>}</td>}</tr>)}{filtered.length === 0 && <tr><td colSpan={isSecurity ? 9 : 8}><EmptyState icon={UsersRound} title="No visitor entries" description="No visitor activity matches this date and search." /></td></tr>}</tbody></table></div>
    </div>
  </div>;
};

export const VisitorManagement = () => {
  const { currentUser } = useApp();
  return currentUser?.role === 'resident' ? <ResidentPasses /> : <GateVisitorManagement />;
};
