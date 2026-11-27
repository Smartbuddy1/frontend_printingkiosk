import {PDFDocument, degrees} from './assets/vendor/pdf-lib/pdf-lib.mjs';

// Keep sheet dimensions fixed; rotate actual PDF content, preserving vector text.
export async function rotatePdf(bytes, rotations) {
  const source = await PDFDocument.load(bytes);
  const result = await PDFDocument.create();
  for (let i = 0; i < source.getPageCount(); i++) {
    const page = source.getPage(i), turn = rotations[i] || 0;
    if (!turn) { result.addPage((await result.copyPages(source, [i]))[0]); continue; }
    const embedded = await result.embedPage(page);
    const native = ((page.getRotation().angle % 360) + 360) % 360;
    const w = embedded.width, h = embedded.height;
    const width = native % 180 ? h : w, height = native % 180 ? w : h;
    const angle = -(native + turn), rad = angle * Math.PI / 180;
    const points = [[0,0],[w,0],[0,h],[w,h]].map(([x,y]) => [x*Math.cos(rad)-y*Math.sin(rad),x*Math.sin(rad)+y*Math.cos(rad)]);
    const minX = Math.min(...points.map(p=>p[0])), minY = Math.min(...points.map(p=>p[1]));
    const bw = Math.max(...points.map(p=>p[0]))-minX, bh = Math.max(...points.map(p=>p[1]))-minY;
    const scale = Math.min(width/bw,height/bh);
    result.addPage([width,height]).drawPage(embedded,{x:(width-bw*scale)/2-minX*scale,y:(height-bh*scale)/2-minY*scale,width:w*scale,height:h*scale,rotate:degrees(angle)});
  }
  return result.save();
}
