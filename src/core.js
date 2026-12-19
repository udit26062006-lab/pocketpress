/* PocketPress. Pure rules, geometry and file-format routines, shared with the tests. */
const Press = (() => {
  const U = {KB: 1000, MB: 1000000};
  function sizeText(n) {
    if (n < 1000) return n + ' B';
    const unit = n >= 1e6 ? 'MB' : 'KB';
    return Number((n / U[unit]).toFixed(unit === 'MB' ? 2 : 1)) + ' ' + unit;
  }

  // Extract only the supported constraints. Don't mistake a minimum for a cap.
  function parseRules(text) {
    const s = text.normalize('NFKC').toLowerCase().replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
      .replace(/(\d),(?=\d)/g, '$1.').replace(/kilobytes?|kbytes?/g, 'kb').replace(/megabytes?|mbytes?/g, 'mb');
    const matches = [...s.matchAll(/(\d+(?:\.\d+)?|\.\d+)\s*(kb|mb)\b/g)];
    const ranges = /\b(?:min(?:imum)?|at least|greater than|between|above)\b|\d\s*(?:[km]b)?\s*(?:to|[-–])\s*\d/.test(s);
    const hit = matches.reduce((b,m) => !b || Number(m[1])*U[m[2].toUpperCase()] > Number(b[1])*U[b[2].toUpperCase()] ? m : b, null);
    const dims = s.match(/\b(\d{1,6})\s*(?:px|pixels?)?\s*(?:[x×*]|by)\s*(\d{1,6})\s*(?:px|pixels?)?(?!\w)/);
    const axis = (word) => Number(s.match(new RegExp('\\b' + word + '\\s*[:=]?\\s*(\\d{1,6})'))?.[1]);
    const w = dims ? Number(dims[1]) : axis('width');
    const h = dims ? Number(dims[2]) : axis('height');
    const pdf = /\bpdf\b/.test(s), jpg = /\bjpe?g\b/.test(s);
    const error = message => ({error:message});
    if (pdf && jpg) return error('Paste the requirements for just one file, either JPG or PDF.');
    if (!pdf && !jpg && /\b(png|webp|tiff?|gif|docx?)\b/.test(s)) return error('PocketPress can export JPG or PDF. This rule asks for another format.');
    if (matches.length > 2 || (matches.length > 1 && !ranges)) return error('There are several file limits. Paste just one at a time.');
    if (matches.length === 1 && (/^\s*(?:minimum|min\b|or more|and above)/.test(s.slice(hit.index+hit[0].length)) || /(?:at least|min(?:imum)?\.?(?: file)?(?: size)?(?: of)?|above|greater than|>|≥)\s*[:=]?\s*$/.test(s.slice(0,hit.index))))
      return error('That looks like a minimum. Enter a maximum size instead.');
    if (/\d\s*(?:cm|mm|inches|inch)\b/.test(s)) return error('Please enter the width and height in pixels.');
    if (hit && (Number(hit[1])*U[hit[2].toUpperCase()] < 1000 || Number(hit[1])*U[hit[2].toUpperCase()] > 25000000))
      return error('Choose a limit from 1 KB to 25 MB.');
    if ((dims && (!w || !h)) || !!w !== !!h) return error('Include both width and height, like 300 × 400 px.');
    if (w && !validDims(w,h)) return error('Use up to 4096 pixels per side and 12 million pixels in total.');
    if (!hit && !w && !jpg && !pdf) return error('Include a size, dimensions or format, like “JPG under 200 KB”.');
    return {mode: pdf ? 'pdf' : (jpg || w ? 'jpg' : null), amount:hit ? Number(hit[1]) : null,
      unit:hit ? hit[2].toUpperCase() : null, width:pdf ? null : w || null, height:pdf ? null : h || null,
      note: (ranges ? 'Only the upper size limit is applied. Check any minimum yourself. ' : '') +
        (pdf && w ? 'Pixel dimensions apply only to JPGs.' : '')};
  }
  function validDims(w,h) {
    return [w,h].every(n=>Number.isInteger(n) && n>0 && n<=4096) && w*h<=12000000;
  }
  function scaled(w,h,k) {return [Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))];}
  function natural(w,h,maxSide) {
    return scaled(w,h, Math.min(1,maxSide/Math.max(w,h),Math.sqrt(11990000/(w*h))));
  }
  function placement(w,h,W,H,fill=false) {
    const k = (fill ? Math.max : Math.min)(W/w,H/h);
    return [(W-w*k)/2,(H-h*k)/2,w*k,h*k];
  }

  // Start with the largest canvas, then find the best JPEG quality within budget.
  // Fixed dimensions are never silently reduced. Every returned blob is measured.
  async function fitJPEG(w,h,budget,exact,renderer) {
    let width = w, height = h;
    for (let step=0;step<18;step++) {
      const encode = renderer(width,height);
      let hi = 0.97, lo = exact ? 0.03 : 0.48;
      const best = await encode(hi);
      if (best.size<=budget) return {blob:best,width,height,quality:hi};
      let small = await encode(lo);
      if (small.size<=budget) {
        for(let i=0;i<7;i++) {
          const q=(lo+hi)/2, trial=await encode(q);
          if (trial.size<=budget) {small=trial;lo=q;} else hi=q;
        }
        return {blob:small,width,height,quality:lo};
      }
      if (exact) throw Error('This limit is too small for those dimensions. Increase the size limit or turn off exact dimensions.');
      if (Math.max(width,height)<=24) break;
      const ratio = Math.min(0.86,0.93*Math.sqrt(budget / small.size));
      [width,height] = scaled(width,height,ratio);
    }
    throw Error('There is too little room for a clear image. Raise the limit or remove a page.');
  }

  // Each page embeds its original encoded JPEG bytes, avoiding a second lossy pass.
  // PDF cross-reference entries count bytes, including the binary data.
  function makePDF(photos) {
    const chunks = [], offsets=[0], utf8 = new TextEncoder();
    let bytes=0;
    function put(part) {
      const data=typeof part==='string' ? utf8.encode(part) : part;
      chunks.push(data); bytes+=data.size ?? data.byteLength;
    }
    function obj(id,body) {
      offsets[id]=bytes;
      put(id+' 0 obj\n'); for(const item of body) put(item); put('\nendobj\n');
    }
    put('%PDF-1.4\n%'); put(new Uint8Array([223,225,208,219,10]));
    obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
    obj(2,['<< /Type /Pages /Count '+photos.length+' /Kids ['+photos.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>']);
    photos.forEach(({width:w,height:h,blob},i)=>{
      const id=3+i*3, [W,H] = w>h ? [842,595] : [595,842];
      const [x,y,a,b]=placement(w,h,W-32,H-32);
      const draw='q\n'+a.toFixed(3)+' 0 0 '+b.toFixed(3)+' '+(x+16).toFixed(3)+' '+(y+16).toFixed(3)+' cm\n/Img Do\nQ\n';
      obj(id,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /XObject << /Img '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>']);
      obj(id+1,['<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+blob.size+' >>\nstream\n',blob,'\nendstream']);
      obj(id+2,['<< /Length '+draw.length+' >>\nstream\n',draw,'endstream']);
    });
    const xref=bytes;
    put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
    for (let i=1;i<offsets.length;i++) put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
    put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(chunks,{type:'application/pdf'});
  }
  function pdfAllowance(count) {
    const empty = {width:4096,height:4096,blob:new Blob()};
    return makePDF(Array(count).fill(empty)).size+count*22;
  }
  return {U, sizeText,parseRules,validDims,natural,placement,fitJPEG,makePDF,pdfAllowance};
})();
if (typeof module !== 'undefined' && module.exports) module.exports=Press;
