import { PDFDocument, PDFName, PDFArray, PDFNumber } from './vendor/pdf-lib/pdf-lib.mjs';

// Fit upright content to the chosen sheet. The print engine may rotate the
// entire sheet to feed it through the printer; it must not rotate content alone.
export async function prepareUprightPrintRequest(request) {
  if (!request.uprightLayout) return request;
  let bytes;
  if (request.fileContentBase64) bytes = Uint8Array.from(atob(request.fileContentBase64), c => c.charCodeAt(0));
  else {
    const response = await fetch(request.fileUrl);
    if (!response.ok) throw new Error('Document could not be prepared for printing.');
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  const sizes = {A3:[841.89,1190.55],A4:[595.28,841.89],A5:[419.53,595.28],LETTER:[612,792],LEGAL:[612,1008]};
  let [width,height] = sizes[String(request.paperSize).toUpperCase()] || sizes.A4;
  if (request.orientation === 'landscape') [width,height] = [height,width];
  let output;
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    output = await PDFDocument.load(bytes,{updateMetadata:false});
    for (const page of output.getPages()) {
      const turn = ((page.getRotation().angle % 360) + 360) % 360;
      const [w,h] = turn % 180 ? [height,width] : [width,height];
      const crop = page.getCropBox();
      const scale = Math.min(w/crop.width,h/crop.height);
      const x = (w-crop.width*scale)/2-crop.x*scale;
      const y = (h-crop.height*scale)/2-crop.y*scale;
      // Keep original vectors, rotation, forms and annotations on the page.
      page.scaleContent(scale,scale);
      page.scaleAnnotations(scale,scale);
      page.translateContent(x,y);
      const annotations = page.node.Annots();
      const move = array => {
        if (!(array instanceof PDFArray)) return;
        for (let i=0;i<array.size();i++) {
          const n = array.lookup(i);
          if (n instanceof PDFNumber) array.set(i,PDFNumber.of(n.asNumber()+(i%2?y:x)));
        }
      };
      for(let i=0;i<(annotations?.size() || 0);i++) {
        const annotation = annotations.lookup(i);
        for (const key of ['Rect','QuadPoints','Vertices','L','CL']) move(annotation.lookup(PDFName.of(key)));
        const ink = annotation.lookup(PDFName.of('InkList'));
        if (ink instanceof PDFArray) for(let j=0;j<ink.size();j++) move(ink.lookup(j));
      }
      page.setMediaBox(0,0,w,h);page.setCropBox(0,0,w,h);
      page.setTrimBox(0,0,w,h);page.setBleedBox(0,0,w,h);page.setArtBox(0,0,w,h);
    }
  } else {
    output = await PDFDocument.create({updateMetadata:false});
    let image;
    if (bytes[0]===0x89 && bytes[1]===0x50) image = await output.embedPng(bytes);
    else if (bytes[0]===0xff && bytes[1]===0xd8) image = await output.embedJpg(bytes);
    else return request;
    const page = output.addPage([width,height]), margin = 72;
    const scale = Math.min((width-2*margin)/image.width,(height-2*margin)/image.height);
    page.drawImage(image,{x:(width-image.width*scale)/2,y:(height-image.height*scale)/2,width:image.width*scale,height:image.height*scale});
  }
  // Sumatra's portrait setting fits the already composed sheet to the physical
  // feed direction. The chosen landscape layout is baked into the PDF above.
  return {...request,fileName:request.fileName.replace(/\.[^.]+$/,'')+'.pdf',
    fileContentBase64:await output.saveAsBase64(),fileUrl:undefined,orientation:'portrait'};
}
