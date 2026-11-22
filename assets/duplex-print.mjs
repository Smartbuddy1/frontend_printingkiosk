import { PDFDocument } from './vendor/pdf-lib/pdf-lib.mjs';

// One PDF preserves page pairing across file boundaries. Never pad between files.
export async function mergeDuplexRequests(requests, jobId, selectPages, read = async request => {
  if (request.fileContentBase64) return Uint8Array.from(atob(request.fileContentBase64), c => c.charCodeAt(0));
  if (!request.fileUrl) throw new Error('Document is unavailable for double-sided printing.');
  const response = await fetch(request.fileUrl);
  if (!response.ok) throw new Error('Could not load a document for double-sided printing.');
  return new Uint8Array(await response.arrayBuffer());
}) {
  if (requests.length < 2 || requests.some(r => r.sides !== 'duplex')) throw new Error('Invalid duplex document selection.');
  const first = requests[0];
  for (const r of requests) {
    if (['copies','paperSize','orientation','colorMode'].some(key => r[key] !== first[key])) throw new Error('Combined duplex documents must use the same print settings.');
  }
  const output = await PDFDocument.create();
  let totalBytes = 0;
  for (const request of requests) {
    const bytes = await read(request);
    totalBytes += bytes.length;
    if (totalBytes > 100 * 1024 * 1024) throw new Error('Combined documents exceed the 100 MB print limit.');
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      const source = await PDFDocument.load(bytes);
      const indices = Array.from(selectPages(request.pageRange, source.getPageCount()), n => n - 1);
      for (const page of await output.copyPages(source, indices)) output.addPage(page);
    } else {
      let image;
      if (bytes[0] === 0x89 && bytes[1] === 0x50) image = await output.embedPng(bytes);
      else if (bytes[0] === 0xff && bytes[1] === 0xd8) image = await output.embedJpg(bytes);
      else throw new Error('Combined double-sided printing supports PDF, JPG and PNG. Convert other files to PDF first.');
      const sizes = {A3:[841.89,1190.55],A4:[595.28,841.89],A5:[419.53,595.28],LETTER:[612,792],LEGAL:[612,1008]};
      let [width,height] = sizes[String(first.paperSize).toUpperCase()] || sizes.A4;
      if (first.orientation === 'landscape') [width,height] = [height,width];
      const page = output.addPage([width,height]);
      const scale = Math.min(width/image.width,height/image.height);
      page.drawImage(image,{x:(width-image.width*scale)/2,y:(height-image.height*scale)/2,width:image.width*scale,height:image.height*scale});
    }
  }
  const content = await output.saveAsBase64();
  if (content.length > Math.ceil(100 * 1024 * 1024 * 4 / 3)) throw new Error('Combined PDF exceeds the print limit.');
  return {jobId,fileName:'Duplex-documents.pdf',fileContentBase64:content,pageCount:output.getPageCount(),
    copies:first.copies,colorMode:first.colorMode,paperSize:first.paperSize,orientation:first.orientation,
    sides:'duplex',pageRange:'all',waitForCompletion:true,
    ...(requests.some(r => r.digilockerTransient) ? {digilockerTransient:true} : {})};
}
