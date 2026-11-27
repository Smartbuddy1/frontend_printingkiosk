// Local-only orientation correction. A document's reading direction is separate
// from the user's paper layout choice. Preserve uncertain pages and manual Rotate.
const wrap = angle => ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
let queue = Promise.resolve();
function check(signal) { if (signal?.aborted) throw new DOMException('Session ended', 'AbortError'); }
function interruptible(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('Session ended', 'AbortError'));
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, {once:true});
    promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort));
  });
}
export function textCorrection(items, pageRotation = 0) {
  const weights = [0,0,0,0]; let total = 0, lines = 0;
  for (const item of items) {
    const letters = (item.str || '').replace(/\s/g, '').length;
    if (letters < 3 || !item.transform) continue;
    const angle = Math.atan2(item.transform[1], item.transform[0]) * 180 / Math.PI;
    if (Math.abs(angle - Math.round(angle/90)*90) > 5) continue;
    weights[wrap(angle)/90] += letters; total += letters; lines++;
  }
  const strongest = Math.max(...weights);
  if (total < 80 || lines < 4 || strongest / total < .85) return null;
  return wrap(weights.indexOf(strongest)*90 - pageRotation);
}
export function orientationCorrection(data) {
  const angle = data?.orientation_degrees, confidence = data?.orientation_confidence;
  if (![0,90,180,270].includes(angle) || !Number.isFinite(confidence) || confidence < 8) return null;
  // Tesseract.js detect reports the clockwise correction, not the input turn.
  return wrap(angle);
}
export function orientDocument(blob, signal, onProgress = () => {}) {
  const job = queue.catch(()=>{}).then(() => processDocument(blob, signal, onProgress));
  queue = job.catch(()=>{}); return job;
}
async function processDocument(blob, signal, onProgress) {
  check(signal);
  // Some upload servers use application/octet-stream even for valid documents.
  const head = new Uint8Array(await blob.slice(0,12).arrayBuffer());check(signal);
  const mime = head[0]===0x25 && head[1]===0x50 ? 'application/pdf'
    : head[0]===0x89 && head[1]===0x50 ? 'image/png'
    : head[0]===0xff && head[1]===0xd8 ? 'image/jpeg'
    : String.fromCharCode(...head.slice(8,12))==='WEBP' ? 'image/webp' : blob.type;
  if (mime !== blob.type) blob = new Blob([blob],{type:mime});
  let worker, loadingWorker, loadingPdf;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently:true});
  const report = {corrected:0, uncertain:0, pages:0, rotations:[]};
  async function detect() {
    if (!loadingWorker) {
      const {default: {createWorker}} = await import('./vendor/orientation/tesseract.mjs');
      check(signal);
      const dir = new URL('./vendor/orientation/', import.meta.url).href;
      loadingWorker = createWorker('osd', 0, {workerPath:dir+'worker.min.js', corePath:dir,
        langPath:dir.slice(0,-1), legacyCore:true, legacyLang:true, cacheMethod:'none',
        workerBlobURL:false, errorHandler:()=>{}}).then(async w => {
          if (signal?.aborted) { await w.terminate(); check(signal); }
          worker = w; return w;
        });
    }
    await interruptible(loadingWorker, signal); check(signal);
    try {
      const result = await interruptible(worker.detect(canvas), signal);
      return orientationCorrection(result.data);
    } catch (error) { check(signal); return null; }
  }
  try {
    if (blob.type === 'application/pdf') {
      const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
      const bytes = new Uint8Array(await blob.arrayBuffer()); check(signal);
      loadingPdf = pdfjs.getDocument({data:bytes.slice()});
      const pdf = await interruptible(loadingPdf.promise,signal);
      for (let index=1;index<=pdf.numPages;index++) {
        check(signal);onProgress(index,pdf.numPages);
        const page = await pdf.getPage(index), text = await page.getTextContent();
        let turn = textCorrection(text.items,page.rotate);
        if (turn === null) {
          const base = page.getViewport({scale:1}), scale = Math.min(2,1800/Math.max(base.width,base.height));
          const viewport = page.getViewport({scale});
          canvas.width = Math.ceil(viewport.width);canvas.height = Math.ceil(viewport.height);
          await page.render({canvasContext:ctx,viewport,background:'rgb(255,255,255)'}).promise;
          check(signal);turn = await detect();
        }
        report.rotations.push(turn || 0);report.pages++;
        if(turn === null)report.uncertain++;else if(turn)report.corrected++;
        page.cleanup();
      }
      check(signal);
      if (!report.corrected) return {blob, report};
      const {PDFDocument,degrees} = await import('./vendor/pdf-lib/pdf-lib.mjs');
      const output = await PDFDocument.load(bytes);
      output.getPages().forEach((page,index) => {
        if(report.rotations[index])page.setRotation(degrees(wrap(page.getRotation().angle+report.rotations[index])));
      });
      const corrected = new Blob([await output.save()],{type:'application/pdf'});check(signal);
      return {blob:corrected,report};
    }
    if (!['image/png','image/jpeg','image/webp'].includes(blob.type)) return {blob,report};
    // Browser decoding honours EXIF first. OCR detects residual content rotation.
    const bitmap = await createImageBitmap(blob,{imageOrientation:'from-image'});
    try {
      const scale = Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      onProgress(1,1);const turn = await detect();check(signal);
      report.pages=1;report.rotations=[turn||0];report.uncertain=turn===null?1:0;report.corrected=turn?1:0;
      canvas.width = turn%180?bitmap.height:bitmap.width;canvas.height = turn%180?bitmap.width:bitmap.height;
      ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate((turn||0)*Math.PI/180);
      ctx.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
      const corrected = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));check(signal);
      if(!corrected)throw new Error('Image could not be prepared.');
      return {blob:corrected,report};
    } finally { bitmap.close(); }
  } finally {
    if(worker)await worker.terminate();
    if(loadingPdf)await loadingPdf.destroy();
    canvas.width=canvas.height=0;
  }
}
