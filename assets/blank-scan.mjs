// Compare small marks with their local paper background, rather than absolute
// white. A scanner's grey paper/shading must not count as document content.
// This is deliberately conservative: uncertain/dark pages are retained.
export function isBlankRaster(data, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 32 || height < 32 || data.length !== width * height * 4) return false;
  const stride = width + 1, integral = new Float64Array(stride * (height + 1));
  let total = 0;
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const shade = 255 - (255 - Math.min(data[i], data[i + 1], data[i + 2])) * data[i + 3] / 255;
      row += shade; total += shade;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  if (total / (width * height) < 180) return false;
  const mean = (x, y, r) => {
    const l = Math.max(0, x-r), t = Math.max(0, y-r), rr = Math.min(width, x+r+1), b = Math.min(height, y+r+1);
    return (integral[b*stride+rr] - integral[t*stride+rr] - integral[b*stride+l] + integral[t*stride+l]) / ((rr-l)*(b-t));
  };
  // Ignore only the outer scanner frame (0.4%, at most 7 pixels), not page margins.
  const edge = Math.max(1, Math.min(7, Math.floor(Math.min(width,height)*0.004)));
  const mask = new Uint8Array(width*height), queue = new Int32Array(width*height);
  for (let y=edge; y<height-edge; y++) for (let x=edge; x<width-edge; x++) {
    if (mean(x,y,12) - mean(x,y,1) >= 6) mask[y*width+x] = 1;
  }
  let smallMarks = 0;
  for (let pos=0; pos<mask.length; pos++) {
    if (!mask[pos]) continue;
    let head=0, tail=1, minX=width, maxX=0, minY=height, maxY=0;
    queue[0]=pos; mask[pos]=0;
    while(head<tail) {
      const at=queue[head++], x=at%width, y=Math.floor(at/width);
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const nx=x+dx,ny=y+dy;
        if(nx<0||nx>=width||ny<0||ny>=height)continue;
        const next=ny*width+nx;
        if(mask[next]){mask[next]=0;queue[tail++]=next;}
      }
    }
    if(tail>=24 && maxX-minX>=2 && maxY-minY>=2) return false;
    smallMarks += tail;
    if(smallMarks>=128) return false;
  }
  return true;
}
export async function removeBlankScanPages(blob, signal, onSummary = () => {}) {
  const check = () => { if (signal?.aborted) throw new Error('Scan cancelled.'); };
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const blank = () => isBlankRaster(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  const empty = () => { throw Object.assign(new Error('No document detected. Turn the page over and scan the printed side.'), {code:'BLANK_SCAN'}); };
  check();
  if (blob.type === 'image/png') {
    const image = await createImageBitmap(blob);
    try { const scale=Math.min(1,1800/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));ctx.drawImage(image,0,0,canvas.width,canvas.height);check();const isBlank=blank();onSummary({scannedPages:1,blankPages:isBlank?1:0,keptPages:isBlank?0:1});if(isBlank)empty();return blob; }
    finally { image.close();canvas.width=canvas.height=0; }
  }
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const task = pdfjs.getDocument({data:bytes.slice()});
  const abort = () => { void task.destroy(); };
  signal?.addEventListener('abort',abort,{once:true});
  try {
    check();const doc=await task.promise,keep=[];
    for(let i=1;i<=doc.numPages;i++) {
      check();const page=await doc.getPage(i),size=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(2,1800/Math.max(size.width,size.height))});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:ctx,viewport,background:'rgb(255,255,255)'}).promise;
      check();if(!blank())keep.push(i-1);page.cleanup();
    }
    onSummary({scannedPages:doc.numPages,blankPages:doc.numPages-keep.length,keptPages:keep.length});
    if(!keep.length)empty();
    if(keep.length===doc.numPages)return blob;
    const {PDFDocument}=await import('./vendor/pdf-lib/pdf-lib.mjs');
    const original=await PDFDocument.load(bytes),result=await PDFDocument.create();
    for(const page of await result.copyPages(original,keep))result.addPage(page);
    check();return new Blob([await result.save()],{type:'application/pdf'});
  } finally {signal?.removeEventListener('abort',abort);await task.destroy();canvas.width=canvas.height=0;}
}
