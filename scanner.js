/* Scan pages stay in memory only; cancel/reset invalidates every pending capture. */
let scanGeneration = 0;
let scanController = null;
let scanAutoStartTimer = null;
let scanDemoScenario = 'both';
let scanSource = 'duplex';
function isScanService() {
  return services.some(service => service.id === state.selectedService && (service.mode === 'scan' || service.id === 'scan'));
}
function resetScanner() {
  scanGeneration++;
  clearTimeout(scanAutoStartTimer); scanAutoStartTimer = null;
  scanController?.abort();
  scanController = null;
  state.scanBusy = false;
  state.scanError = '';
  state.scanNotice = '';
  state.scanRetryDelay = 2500;
  state.scanPaymentDeadline = 0;
  scanSource = 'duplex';
}
function scannerIllustration() {
  return `<svg class="scanner-art hp-feeder-art" viewBox="0 0 560 390" role="img" aria-label="HP LaserJet Pro MFP 4104dw: document feeds sideways from the right-hand top tray into the left scanner housing">
    <ellipse cx="280" cy="366" rx="205" ry="16" fill="#dce5ef"/>
    <path d="M95 178h358v167q0 15-15 15H110q-15 0-15-15Z" fill="#e6e9ec" stroke="#a9b4c0" stroke-width="2"/>
    <path d="M98 287h352M227 331h95" stroke="#a6b1bc" stroke-width="3"/>
    <rect x="225" y="330" width="98" height="15" rx="5" fill="#c1c9d0"/>
    <rect x="169" y="176" width="238" height="51" rx="3" fill="#293440"/>
    <path d="M180 220h217l-22-35H204Z" fill="#505c68"/>
    <path d="M85 142h380v32H85Z" fill="#f5f7f8" stroke="#a9b4c0" stroke-width="2"/>
    <path d="m291 100 144-19 29 60-174 13Z" fill="#414953"/>
    <path d="m317 78 108-16 15 34-123 21Z" fill="#5c6570"/>
    <g class="hp-adf-sheet"><path d="m297 78 115-16 22 46-115 17Z" fill="white" stroke="#b1c0d0" stroke-width="2"/><path d="m322 85 69-10m-65 20 69-10m-65 20 51-7" stroke="#9eb1c7" stroke-width="3"/></g>
    <path d="m88 111 32-65h178l16 65-7 39H87Z" fill="#f4f6f7" stroke="#a9b4c0" stroke-width="2"/>
    <path d="m249 55 41-2 10 54-47 3Z" fill="#424c58"/>
    <path d="M91 112h216" stroke="#cbd2da" stroke-width="2"/>
    <rect x="76" y="133" width="91" height="66" rx="8" fill="#18232d" stroke="#96a4b3" stroke-width="2"/>
    <rect x="85" y="142" width="73" height="45" rx="2" fill="#b8d5eb"/>
    <rect x="92" y="151" width="16" height="18" rx="2" fill="#fff"/><rect x="115" y="151" width="16" height="18" rx="2" fill="#fff"/><path d="M141 154h10m-10 7h10" stroke="#617f9c" stroke-width="3"/>
    <circle cx="276" cy="259" r="14" fill="#bdc6cd"/><text x="276" y="264" text-anchor="middle" fill="white" font-family="Arial" font-size="16" font-style="italic">hp</text>
    <rect x="412" y="239" width="23" height="9" rx="4" fill="#c6d1da"/><circle cx="429" cy="243" r="2" fill="#28ad88"/>
    <text x="111" y="280" fill="#65778a" font-size="10" font-family="Segoe UI,Arial">LaserJet Pro MFP 4104dw</text>
    <path class="hp-feed-arrow" d="M414 33h-69m13-8-13 8 13 8" fill="none" stroke="#087df0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}
function renderScanPopup() {
  if (!state.scanBusy) return '';
  return `<div class="scan-capture-overlay" role="dialog" aria-modal="true" aria-label="Scanning document"><section class="scan-capture-dialog is-scanning">${scannerIllustration()}<h2>Scanning document...</h2><p>Leave your document in place until scanning finishes.</p><button class="secondary-button" data-action="scan-cancel">Cancel scan</button></section></div>`;
}
function renderScanSources() { return ''; }
// Driver diagnostics can contain file paths and setup commands. Never render them
// on customer screens, including responses from older scanner bridges.
function scannerFeedback(error) {
  if (error.code === 'BLANK_SCAN') return {notice: 'No printed content was detected on either side. Place a printed document in the feeder and scan again.', delay: 8000};
  if (error.code === 'FEEDER_EMPTY' || /^No document detected\./.test(error.message || '')) {
    return {notice: 'Place your document in the top feeder. Scanning will start automatically.', delay: 2500};
  }
  const faults = {
    DUPLEX_UNSUPPORTED: 'Both-side scanning is unavailable. Please ask staff to check the scanner.',
    PAPER_JAM: 'Paper is stuck in the feeder. Clear the jam, reload your document and try again.',
    COVER_OPEN: 'Close the scanner cover, then try again.',
    OFFLINE: 'Scanner is disconnected. Check its connection, then try again.',
    BUSY: 'Scanner is busy. Please wait a moment and try again.',
    TIMEOUT: 'Scanning took too long. Check your document and try again.',
    INCOMPLETE_SCAN: 'The scan was interrupted. Reload all pages and try again.'
  };
  if (faults[error.code]) return {error: faults[error.code], delay: 8000};
  if (error.code === 'PAPER_LIMIT') return {error: error.message, delay: 8000};
  return {notice: 'Scan could not be completed. Please try again.', delay: 8000};
}
function renderScannerFeedback() {
  if (state.scanBusy) return '';
  if (!state.scanError && !state.scanNotice) {
    const info = state.step === 2 ? activePreviewFile()?.scanSummary : null;
    return info ? `<p class="scan-result" role="status">${info.scannedPages} side${info.scannedPages===1?'':'s'} scanned &middot; ${info.blankPages} blank skipped &middot; ${info.keptPages} page${info.keptPages===1?'':'s'} ready to print</p>` : '';
  }
  const fault = Boolean(state.scanError);
  return `<div class="${fault ? 'scan-error' : 'scan-notice'}" role="${fault ? 'alert' : 'status'}"><p>${escapeHtml(state.scanError || state.scanNotice)}</p><button type="button" class="secondary-button" data-action="scan-capture">Scan again</button></div>`;
}
function renderScanStep() {
  if (!state.scanBusy && !scanAutoStartTimer) {
    const generation = scanGeneration;
    scanAutoStartTimer = setTimeout(() => {
      scanAutoStartTimer = null;
      if (generation === scanGeneration && isScanService() && state.step === 1) captureScanPage();
    }, state.scanRetryDelay || 2500);
  }
  return `<div class="stage scan-stage scan-reference-layout">
    <div class="scan-reference-left">
      <button type="button" class="secondary-button scan-home-button" data-action="reset-session">&larr; Home</button>
      <section class="scan-guide">${scannerIllustration()}<strong>Use the top document feeder</strong></section>
    </div>
    <section class="scan-instructions">
      <header><h1>Scan &amp; Print</h1><p>Load your document into the automatic document feeder.</p></header>
      <h2><span class="scan-ready-icon" aria-hidden="true">${uiIcon('printer', 26)}</span>${state.scanBusy ? 'Checking document...' : 'Ready to scan'}</h2>
      ${renderScanSources()}
      <ol><li>Remove staples, align the sheets and adjust the feeder guides.</li><li>Both sides scan automatically. Blank sides are skipped.</li><li aria-live="polite">${state.scanBusy ? 'Checking for your document...' : 'Waiting for document...'}</li></ol>
      ${renderScannerFeedback()}
    </section>${state.step === 2 ? renderScanPopup() : ""}
  </div>`;
}
async function sampleScan(signal, source) {
  await new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new Error('Scan cancelled.')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1800);
    signal.addEventListener('abort', abort, { once: true });
  });
  if (source === 'duplex') {
    const {PDFDocument,rgb} = await import('./assets/vendor/pdf-lib/pdf-lib.mjs');
    const doc = await PDFDocument.create();
    const count = source === 'duplex' ? 2 : 1;
    for(let index=0;index<count;index++) {
      const page=doc.addPage([595,842]);
      const hasContent=scanDemoScenario!=='all-blank' && !(scanDemoScenario==='one-blank' && index===1) && !(scanDemoScenario==='front-blank' && index===0);
      if(hasContent){
        page.drawText(index===0?'DOCUMENT - FRONT':'DOCUMENT - BACK',{x:55,y:745,size:23,color:rgb(.04,.14,.33)});
        page.drawText('Printing Kiosk - sample document',{x:55,y:705,size:15});
        page.drawText(index===0?'Name: Sample Customer':'Additional details and declaration',{x:55,y:645,size:17});
        page.drawText('This printed side will appear in your preview.',{x:55,y:600,size:15});
      } else page.drawRectangle({x:0,y:0,width:595,height:842,color:rgb(.95,.95,.95)});
    }
    return new Blob([await doc.save()],{type:'application/pdf'});
  }
  const canvas = document.createElement('canvas');
  canvas.width = 794; canvas.height = 1123;
  const ctx = canvas.getContext('2d');
  const sample = new Image();
  sample.src = './assets/samples/identity-scan.svg';
  await sample.decode();
  if (signal.aborted) throw new Error('Scan cancelled.');
  ctx.drawImage(sample, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
async function captureScanPage() {
  if (!isScanService() || ![1, 2].includes(state.step) || state.scanBusy || jobFiles().length >= MAX_FILES_PER_JOB) return;
  const generation = scanGeneration;
  const selectedSource = scanSource;
  clearTimeout(scanAutoStartTimer); scanAutoStartTimer = null;
  const controller = new AbortController();
  scanController = controller;
  state.scanBusy = true; state.scanError = ''; state.scanNotice = ''; render();
  const timeout = setTimeout(() => controller.abort(), 310000);
  let previewUrl;
  try {
    let blob;
    if (DEMO_KIOSK_MODE) blob = await sampleScan(controller.signal, selectedSource);
    else {
      const response = await fetch(`${BACKEND_URL}/api/scanner/capture`, { method: 'POST', headers: { 'X-Kiosk-Scanner': 'capture', 'X-Kiosk-Scan-Source': selectedSource }, signal: controller.signal });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw Object.assign(new Error(failure.error || 'Scanner unavailable.'), {code: failure.code});
      }
      blob = await response.blob();
    }
    if (generation !== scanGeneration || controller.signal.aborted) return;
    if (!blob || !['image/png', 'application/pdf'].includes(blob.type) || blob.size > 20 * 1024 * 1024) throw new Error('Scanner returned an unsupported page. Please try again.');
    const {removeBlankScanPages} = await import('./assets/blank-scan.mjs');
    let scanSummary;
    blob = await removeBlankScanPages(blob, controller.signal, summary => { scanSummary = summary; });
    if (generation !== scanGeneration || controller.signal.aborted) return;
    const printContentBase64 = await readFileAsBase64(blob);
    if (generation !== scanGeneration || controller.signal.aborted) return;
    previewUrl = URL.createObjectURL(blob);
    const pdf = blob.type === 'application/pdf';
    let pages = 1;
    if (pdf) {
      const pdfjs = await import('./assets/vendor/pdfjs/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = './assets/vendor/pdfjs/pdf.worker.min.mjs';
      const task = pdfjs.getDocument({data: new Uint8Array(await blob.arrayBuffer())});
      try { pages = (await task.promise).numPages; } finally { await task.destroy(); }
      if (generation !== scanGeneration || controller.signal.aborted) return;
    }

    const file = { name: `scan-${Date.now()}.${pdf ? 'pdf' : 'png'}`, type: pdf ? 'PDF' : 'PNG', pages, previewKind: pdf ? 'pdf' : 'image', previewUrl, printContentBase64, source: 'Scanned document', scanSummary };
    const error = enforceUploadPaperSufficiency([...jobFiles(), file]);
    if (error) throw Object.assign(new Error(error), {code: 'PAPER_LIMIT'});
    setJobFiles([...jobFiles(), file]); state.previewFileIndex = jobFiles().length - 1; state.step = 2; previewUrl = null;
  } catch (error) {
    if (generation === scanGeneration) {
      const feedback = scannerFeedback(controller.signal.aborted ? {code: 'TIMEOUT'} : error);
      state.scanError = feedback.error || '';
      state.scanNotice = feedback.notice || '';
      state.scanRetryDelay = feedback.delay;
    }
  } finally {
    clearTimeout(timeout);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (generation === scanGeneration) { state.scanBusy = false; scanController = null; render(); }
  }
}
function handleScannerAction(target) {
  if (!isScanService()) return false;
  if (target.dataset.action === 'scan-capture') { captureScanPage(); return true; }
  if (target.dataset.action === 'scan-review' && !state.scanBusy && jobFiles().length) { state.step = 2; render(); return true; }
  if (target.dataset.action === 'scan-add' && state.step === 2) { captureScanPage(); return true; }
  if (target.dataset.action === 'scan-cancel') { const source = scanSource, deadline = state.scanPaymentDeadline; resetScanner(); scanSource = source; state.scanPaymentDeadline = deadline; state.scanError = 'Scan cancelled. Reload your document before trying again.'; state.scanRetryDelay = 8000; render(); return true; }
  if (target.dataset.action === 'scan-remove' && !state.scanBusy) {
    const index = Number(target.dataset.index), files = [...jobFiles()];
    if (Number.isInteger(index) && index >= 0 && index < files.length) { revokePreviewUrl(files[index]); files.splice(index, 1); setJobFiles(files); render(); }
    return true;
  }
  return false;
}
