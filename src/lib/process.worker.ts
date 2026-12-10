import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

self.onmessage = async ({data}) => {
  if (data.inspect) {
    const counts: number[] = [];
    for (const file of data.items as File[]) {
      try {
        const document = await PDFDocument.load(await file.arrayBuffer());
        counts.push(document.getPageCount());
      } catch {
        counts.push(0);
      }
    }
    self.postMessage({counts});
    return;
  }
  try {
    const pdf = await PDFDocument.create();
    const {items,slug,selections,layout,groups,order,watermark} = data;
    if (groups) {
      const source = await PDFDocument.load(await (items[0] as Blob).arrayBuffer());
      const count = source.getPageCount();
      const blobs: Blob[] = [];
      let total = 0;
      for (const group of groups as number[][]) {
        if (!group.length || group.some(i=>!Number.isInteger(i) || i<0 || i>=count)) {
          self.postMessage({error:true,limit:count});
          return;
        }
        const part = await PDFDocument.create();
        for (const page of await part.copyPages(source, group)) part.addPage(page);
        total += group.length;
        blobs.push(new Blob([(await part.save()).slice().buffer], {type:'application/pdf'}));
      }
      self.postMessage({blobs, pages: total});
      return;
    }
    const sizes: Record<string,[number,number]> = {a4:[595.28,841.89],letter:[612,792],legal:[612,1008],a5:[419.53,595.28]};
    for (const [fileIndex,file] of (items as Blob[]).entries()) {
      if (slug==='images-to-pdf') {
        // Below 100% quality the page sends JPEG; otherwise lossless PNG.
        const png = file.type==='image/jpeg' ? await pdf.embedJpg(await file.arrayBuffer()) : await pdf.embedPng(await file.arrayBuffer());
        const {pageSize,orientation,fill,margin} = layout;
        let [width,height] = sizes[pageSize] ?? [png.width+2*margin,png.height+2*margin];
        const landscape = orientation==='landscape' || (orientation==='auto' && png.width>png.height);
        if (sizes[pageSize] && landscape!==(width>height)) [width,height]=[height,width];
        const box = [width-2*margin,height-2*margin];
        const scale = sizes[pageSize] ? (fill?Math.max:Math.min)(box[0]/png.width,box[1]/png.height) : 1;
        const w = png.width*scale, h = png.height*scale;
        pdf.addPage([width,height]).drawImage(png,{x:(width-w)/2,y:(height-h)/2,width:w,height:h});
        continue;
      }
      const source = await PDFDocument.load(await file.arrayBuffer());
      const count = source.getPageCount();
      // Rotate tool: the organized list sets page order, duplicates, blank pages (page -1) and extra rotation.
      const entries: {page:number;rotation:number}[] = order ?? (selections?.[fileIndex] ?? []).map((page:number)=>({page,rotation:0}));
      if (!entries.length || entries.every(e=>e.page===-1) || entries.some(e=>!Number.isInteger(e.page) || e.page<-1 || e.page>=count || e.rotation%90)) {
        self.postMessage({error:true,limit:count});
        return;
      }
      const pages = await pdf.copyPages(source, entries.filter(e=>e.page>=0).map(e=>e.page));
      let k = 0, size: [number,number] = [595.28,841.89];
      for (const entry of entries) {
        if (entry.page<0) {
          // A blank page takes the size of the page before it.
          const blank = pdf.addPage(size);
          if (entry.rotation) blank.setRotation(degrees(entry.rotation));
          continue;
        }
        const page = pages[k++];
        if (entry.rotation) page.setRotation(degrees((page.getRotation().angle+entry.rotation)%360));
        pdf.addPage(page);
        size = [page.getWidth(),page.getHeight()];
      }
    }
    if (watermark?.text) {
      // Standard fonts only encode WinAnsi (Latin) text; anything else throws and is reported as an error.
      const font = await pdf.embedFont(StandardFonts.HelveticaBold);
      const angle = Math.PI/4;
      for (const page of pdf.getPages()) {
        const {width,height} = page.getSize();
        const size = Math.min(width,height)*watermark.size/100;
        const w = font.widthOfTextAtSize(watermark.text,size);
        page.drawText(watermark.text,{x:width/2-w/2*Math.cos(angle)+size/3*Math.sin(angle),y:height/2-w/2*Math.sin(angle)-size/3*Math.cos(angle),
          size,font,color:rgb(.45,.45,.45),opacity:watermark.opacity/100,rotate:degrees(45)});
      }
    }
    const bytes = await pdf.save();
    self.postMessage({blob: new Blob([bytes.slice().buffer], {type:'application/pdf'}), pages:pdf.getPageCount()});
  } catch {
    self.postMessage({error:true});
  }
};
