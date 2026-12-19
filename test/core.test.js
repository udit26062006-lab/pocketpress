const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseRules, validDims, placement, natural, fitJPEG, makePDF, pdfAllowance} = require('../src/core.js');

test('reads a typical form requirement and accepts the multiplication sign', () => {
  assert.deepEqual(parseRules('JPG under 100 KB, 300 × 400 px'),{
    mode:'jpg', amount:100, unit:'KB', width:300, height:400, note:''
  });
  assert.equal(parseRules('width: 125 height: 213').height,213);
  assert.equal(parseRules('1,200px by 800px').width,1200);
  assert.equal(parseRules('Maximum file size: 1.5 MB').amount,1.5);
  assert.equal(parseRules('1,25 megabytes').amount,1.25);
});

test('uses the upper limit of a range and explains minimums', () => {
  const r=parseRules('JPEG between 30 KB and 100 KB');
  assert.equal(r.amount,100);
  assert.match(r.note,/minimum/);
  assert.equal(parseRules('20-100 kb').amount,100);
  for (const s of ['minimum 10 KB','at least 20KB','min. 1 MB','200 KB or more','≥100 KB'])
    assert.ok(parseRules(s).error,s);
});

test('does not invent settings for unsupported, ambiguous or invalid rules', () => {
  for (const s of ['hello','PDF and JPG','PNG only','Max 3 MB, max 2 MB','0 KB','36 MB','5000x5000 px','width 200','photo 3.5 x 4.5 cm under 100 KB'])
    assert.ok(parseRules(s).error,s);
  assert.equal(parseRules('PDF up to 1 MB, 200x200 px').width,null);
});

test('avoids stretching an image for both padding and centre crop', () => {
  assert.deepEqual(placement(600,300,300,400),[0,125,300,150]);
  assert.deepEqual(placement(600,300,300,400,true),[-250,0,800,400]);
  assert.deepEqual(natural(5000,2500,2400),[2400,1200]);
  assert.deepEqual(natural(200,300,2400),[200,300]);
  assert.equal(validDims(4096,4096),false);
  assert.equal(validDims(0,200),false);
  assert.equal(validDims(300,400),true);
});

// A predictable stand-in for the canvas encoder, with a fixed header cost.
const fake = (w,h) => async q => ({size:650+Math.ceil(w*h*q)});
test('chooses the highest quality that fits without changing exact pixels',async()=>{
  const r=await fitJPEG(300,400,85000,true,fake);
  assert.deepEqual([r.width,r.height],[300,400]);
  assert.ok(r.blob.size<=85000 && r.blob.size>=83000);
});
test('shrinks a large photo if necessary and preserves proportions',async()=>{
  const r=await fitJPEG(2400,1200,49999,false,fake);
  assert.ok(r.blob.size<50000 && r.width<2400 && Math.abs(r.width-2*r.height)<=1);
});
test('reports an impossible limit instead of silently breaking it',async()=>{
  await assert.rejects(fitJPEG(2000,3000,9000,true,fake),/too small/);
  await assert.rejects(fitJPEG(800,800,100,false,fake),/too little/);
});

test('PDF byte offsets, overhead and media boxes work for mixed pages',async()=>{
  for(const n of [1,2,20]){
    const parts=Array.from({length:n},(_,i)=>({
      width:i%2?800:1200,height:i%2?1200:800,blob:new Blob([new Uint8Array([255,216,0,202,10,255,217])])
    }));
    const pdf=makePDF(parts);
    const bytes=Buffer.from(await pdf.arrayBuffer()).toString('latin1');
    assert.equal(pdf.type,'application/pdf');
    assert.equal((bytes.match(/\/Type \/Page\b/g)||[]).length,n);
    assert.ok(pdf.size<=pdfAllowance(n)+parts.reduce((sum,p)=>sum+p.blob.size,0));
    const xref=Number(bytes.split('startxref\n')[1].split('\n')[0]);
    assert.equal(bytes.slice(xref,xref+4),'xref');
    const rows=bytes.slice(xref).split('\n').slice(3,3+2+3*n);
    rows.forEach((row,j)=>assert.ok(bytes.slice(Number(row.slice(0,10))).startsWith((j+1)+' 0 obj')));
    assert.ok(bytes.includes('/MediaBox [0 0 842 595]'));
    if(n>1) assert.ok(bytes.includes('/MediaBox [0 0 595 842]'));
  }
});
test('standalone page is up to date and has no remote asset dependencies',()=>{
  const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
  const built=read('src/page.html').replace(/<!-- embed:([.\w-]+) -->/g,(_,name)=>read('src/'+name));
  assert.equal(built,read('index.html'));
  assert.doesNotMatch(built,/(?:src|href)="https?:/i);
  assert.match(built,/connect-src 'none'/);
});
