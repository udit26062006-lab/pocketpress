(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {U, sizeText, parseRules, validDims, natural, placement, fitJPEG, makePDF, pdfAllowance} = Press;
  const presets = [...document.querySelectorAll('[data-kb]')];
  let pages=[], active=0, mode='jpg', busy=false, result=null, runOnPick=false;
  const amount = () => Math.floor(Number($('amount').value)*U[$('unit').value]+1e-8);
  const sized = () => mode==='jpg' && $('exact').checked;
  const capText = () => Number($('amount').value)+' '+$('unit').value;
  const allow = n => n>=1000 && n<=25000000;
  function message(text='',error=false) {
    $('message').textContent=text;
    $('message').hidden=!text;
    $('message').classList.toggle('error',error);
  }
  function lock(flag,task) {
    busy=flag;
    $('workspace').classList.toggle('busy',flag);
    $('workspace').inert=flag;
    $('workspace').setAttribute('aria-busy',String(flag));
    if (flag) $('actionText').textContent=task;
    else controls();
  }
  function controls(){
    const multi=pages.length>1;
    $('jpg').disabled=multi;
    $('jpg').title=multi?'Remove other pages to save one JPG':'';
    $('jpg').setAttribute('aria-pressed',String(mode==='jpg'));
    $('pdf').setAttribute('aria-pressed',String(mode==='pdf'));
    $('sizing').hidden=mode==='pdf';
    $('dims').hidden=!sized();
    $('pdfNote').hidden=mode!=='pdf';
    $('limitLabel').textContent=mode==='pdf'?'Maximum PDF size':'Maximum file size';
    presets.forEach(b=>b.setAttribute('aria-pressed',String(amount()===1000*Number(b.dataset.kb))));
    if (!busy) $('actionText').textContent=allow(amount())?'Fit to '+capText():'Fit to limit';
    $('go').hidden=!!result;
    $('download').hidden=$('original').hidden=$('result').hidden=!result;
  }
  function discard(){
    if (!result) return;
    URL.revokeObjectURL(result.url);
    result.previews.forEach(url=>URL.revokeObjectURL(url));
    result=null;
    $('download').removeAttribute('href');
    render();
  }
  function change(){
    discard();
    message();
    controls();
  }
  function render(){
    const item=pages[active], multi=pages.length>1;
    $('drop').classList.toggle('has-image',!!item);
    $('loaded').hidden=!item; $('empty').hidden=!!item;
    $('film').hidden=$('order').hidden=!multi;
    $('add').hidden=pages.length>=20;
    $('film').replaceChildren();
    if(!item){
      $('photo').removeAttribute('src');
      controls();return;
    }
    const src= i => result ? result.previews[i] : pages[i].thumb;
    $('photo').src=src(active);
    $('photo').alt=(result?'Fitted ':'Original ')+item.file.name;
    $('fileName').textContent=item.file.name;
    const info=result ? result.parts[active] : item;
    $('meta').textContent=info.width+' × '+info.height+' px · '+sizeText(result?info.blob.size:item.file.size);
    $('count').textContent=result?(multi?'Fitted pages':'Fitted preview'):(multi?pages.length+' photos':'Original');
    if(multi) {
      $('earlier').disabled=active===0;
      $('later').disabled=active===pages.length-1;
      $('position').textContent=(active+1)+' / '+pages.length;
      pages.forEach((p,i)=>{
        const btn=document.createElement('button'), img=document.createElement('img');
        btn.setAttribute('aria-pressed',String(active===i));
        btn.setAttribute('aria-label','Show page '+(i+1));
        img.src=src(i);img.alt='';
        btn.append(img); btn.onclick=()=>{active=i;render();$('film').children[i].focus({preventScroll:true});};
        $('film').append(btn);
      });
      const cell=$('film').children[active];
      $('film').scrollLeft=cell.offsetLeft-$('film').offsetLeft-($('film').clientWidth-cell.offsetWidth)/2;
    }
    controls();
  }
  function load(url){
    return new Promise((resolve,reject)=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(Error('This photo could not be opened. Choose a valid JPG, PNG or WebP.'));
      image.src=url;
    });
  }
  async function withSource(file,fn){
    const url=URL.createObjectURL(file);
    let image;
    try {
      image=await load(url);
      if(!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>65000000)
        throw Error('Choose a photo with fewer than 65 million pixels.');
      return await fn(image);
    } finally {if(image) image.removeAttribute('src'); URL.revokeObjectURL(url);}
  }
  function jpg(canvas,quality){
    return new Promise((resolve,reject)=>canvas.toBlob(b=>{
      if(b && b.type==='image/jpeg') resolve(b);
      else reject(Error('This device could not create the JPG. Try a smaller photo.'));
    },'image/jpeg',quality));
  }
  function paint(canvas,img,rotation,W,H,fill) {
    canvas.width=W;canvas.height=H;
    const c=canvas.getContext('2d',{alpha:false});
    if(!c) throw Error('Could not prepare this photo. Try a smaller one.');
    c.fillStyle='#fff'; c.fillRect(0,0,W,H);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
    c.translate(W/2,H/2); c.rotate(rotation*Math.PI/2);
    const [a,b]=rotation%2 ? [H,W] : [W,H];
    const [x,y,w,h]=placement(img.naturalWidth,img.naturalHeight,a,b,fill);
    c.drawImage(img,x-a/2,y-b/2,w,h);
    return q=>jpg(canvas,q);
  }
  async function prepare(file,rotation=0) {
    return withSource(file,async img=>{
      const [width,height]=rotation%2?[img.naturalHeight,img.naturalWidth]:[img.naturalWidth,img.naturalHeight];
      const [w,h]=natural(width,height,850),canvas=document.createElement('canvas');
      const thumb=await paint(canvas,img,rotation,w,h,false)(.86);
      canvas.width=1;
      return {file,rotation,width,height,thumb:URL.createObjectURL(thumb)};
    });
  }
  async function addFiles(list, auto=false){
    if (busy || !list.length) return;
    if (pages.length+list.length>20) return message('Choose up to 20 photos at a time.',true);
    if (list.some(f=>!/^image\/(jpeg|png|webp)$/i.test(f.type) && (f.type || !/\.(jpe?g|png|webp)$/i.test(f.name))))
      return message('Choose JPG, PNG or WebP images. Existing PDFs cannot be imported.',true);
    if (list.some(f=>f.size>40000000)) return message('Please use photos smaller than 40 MB each.',true);
    change();lock(true,'Reading photos…');
    const fresh=[];
    try {
      for (const f of list) fresh.push(await prepare(f));
      active=pages.length; pages.push(...fresh);
      if(pages.length>1) mode='pdf';
      render();
    } catch(e) {
      fresh.forEach(p=>URL.revokeObjectURL(p.thumb));
      message(e.message,true);return;
    } finally {lock(false);}
    if(auto) await run();
  }
  function pick(auto=false) {
    runOnPick=auto;
    $('picker').value='';
    $('picker').click();
  }
  $('choose').onclick=()=>pick();
  $('add').onclick=()=>pick();
  $('drop').onclick=e=>{if(!pages.length && !e.target.closest('button,input')) pick();};
  $('picker').onchange=e=>addFiles([...e.target.files],runOnPick);
  document.addEventListener('paste',e=>{
    if(document.querySelector('dialog[open]') || busy) return;
    const files=[...e.clipboardData.files];
    if (files.length){e.preventDefault();addFiles(files);}
  });
  for (const name of ['dragover','drop']) document.addEventListener(name,e=>e.preventDefault());
  $('drop').ondragover=()=>$('drop').classList.add('drag');
  $('drop').ondragleave=e=>{if(!$('drop').contains(e.relatedTarget)) $('drop').classList.remove('drag');};
  $('drop').ondrop=e=>{$('drop').classList.remove('drag');addFiles([...e.dataTransfer.files]);};

  $('sample').onclick=async()=>{
    if(busy)return;
    lock(true,'Making sample…');
    const svg=new XMLSerializer().serializeToString($('lake'));
    const examples=[];
    try {
      const image=new Blob([svg],{type:'image/svg+xml'});
      await withSource(image,async(img)=>{
        const c=document.createElement('canvas');c.width=2400;c.height=1760;
        const ctx=c.getContext('2d');
        for(let n=0;n<(mode==='pdf'?2:1);n++){
          if(n){ctx.translate(c.width,0);ctx.scale(-1,1);ctx.filter='hue-rotate(42deg)';}
          ctx.drawImage(img,0,0,c.width,c.height);
          examples.push(new File([await jpg(c,.99)],n?'Evening.jpg':'Lake.jpg',{type:'image/jpeg'}));
        }
        c.width=1;
      });
    } catch(e){message(e.message,true);return;}
    finally{lock(false);}
    await addFiles(examples);
  };
  $('clear').onclick=()=>{
    change();pages.forEach(p=>URL.revokeObjectURL(p.thumb));pages=[];active=0;$('picker').value='';render();
  };
  $('remove').onclick=()=>{
    change();URL.revokeObjectURL(pages[active].thumb);pages.splice(active,1);
    active=Math.max(0,Math.min(active,pages.length-1));
    $('picker').value='';render();
  };
  $('rotate').onclick=async()=>{
    const old=pages[active];
    change();lock(true,'Rotating…');
    try {
      pages[active]=await prepare(old.file,(old.rotation+1)%4);
      URL.revokeObjectURL(old.thumb);render();
    } catch(e){message(e.message,true);}
    finally {lock(false);}
  };
  function move(by){
    change();
    const next=active+by;
    if (next<0 || next>=pages.length) return;
    [pages[next],pages[active]]=[pages[active],pages[next]];active=next;render();
  }
  $('earlier').onclick=()=>move(-1);
  $('later').onclick=()=>move(1);
  $('preview').onclick=()=>{$('large').src=$('photo').src;$('viewer').showModal();};
  $('viewer').onclose=()=>$('large').removeAttribute('src');
  $('jpg').onclick=()=>{mode='jpg';change();};
  $('pdf').onclick=()=>{mode='pdf';change();};
  for(const id of ['unit','amount','exact','width','height','crop','pad']) $(id).oninput=change;
  function setSize(n,u){$('amount').value=n;$('unit').value=u;}
  for(const p of presets) p.onclick=()=>{
    const kb=Number(p.dataset.kb);
    setSize(kb>=1000 ? kb/1000 : kb,kb>=1000?'MB':'KB');change();
  };
  $('original').onclick=change;

  async function run() {
    if(busy) return;
    const cap=amount(), exact=sized(), w=Number($('width').value), h=Number($('height').value);
    if(!allow(cap)) return message('Enter a limit from 1 KB to 25 MB.',true);
    if(exact&&!validDims(w,h)) return message('Use whole pixels from 1 to 4096 per side and up to 12 million pixels total.',true);
    if(!pages.length) return pick(true);
    message();lock(true,'Fitting photo…');
    const pdf=mode==='pdf', parts=[], canvas=document.createElement('canvas');
    try {
      let left=cap-1-(pdf?pdfAllowance(pages.length):0);
      if(left<pages.length*680) throw Error('Increase the size limit or remove some pages.');
      for(const [i,page] of pages.entries()){
        if(pdf) $('actionText').textContent='Fitting page '+(i+1)+' of '+pages.length+'…';
        const budget=Math.floor(left/(pages.length-i));
        const [W,H]=exact?[w,h]:natural(page.width,page.height,pdf?2400:4096);
        const part=await withSource(page.file,img=>
          fitJPEG(W,H,budget,exact,(x,y)=>paint(canvas,img,page.rotation,x,y,exact&&$('crop').checked)));
        parts.push(part);left-=part.blob.size;
      }
      const output=pdf?makePDF(parts):parts[0].blob;
      if(output.size>=cap) throw Error('This file is too large. Please increase the limit.');
      const url=URL.createObjectURL(output);
      result={url,parts,previews:parts.map(p=>URL.createObjectURL(p.blob))};
      const base=pages[0].file.name.replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N}_. -]/gu,'').slice(0,80).trim()||'photo';
      $('download').href=url;
      $('download').download=pdf?'PocketPress.pdf':base+'-fit.jpg';
      $('downloadText').textContent=pdf?'Download PDF':'Download JPG';
      const size=output.size;
      const shown=sizeText(size);
      const precise=parseFloat(shown)*(U[shown.split(' ')[1]]||1)>=cap;
      $('resultSize').textContent=(precise ? size.toLocaleString()+' bytes' : shown)+' · Under '+capText();
      const info=pdf?parts.length+(parts.length===1?' page':' pages'):parts[0].width+' × '+parts[0].height+' px';
      const low=parts.some(p=>p.quality<.23||Math.max(p.width,p.height)<250);
      $('resultInfo').textContent=info+(low?' · Check the detail before using.':precise?'':' · '+size.toLocaleString()+' bytes');
      render();
    } catch(e){message(e.message,true);}
    finally{canvas.width=1;lock(false);}
  }
  $('go').onclick=run;
  function readRules(){
    const input=$('raw').value.trim(), r=parseRules(input);
    if(pages.length>1 && r.mode==='jpg') r.error='Keep a single photo to use JPG rules.';
    $('apply').disabled=!!r.error;
    if(!input) $('parsed').textContent='The detected settings will appear here.';
    else if(r.error) $('parsed').textContent=r.error;
    else $('parsed').textContent=[r.mode?.toUpperCase(),r.amount && 'Up to '+r.amount+' '+r.unit,r.width && r.width+' × '+r.height+' px',r.note].filter(Boolean).join(' · ');
    return r;
  }
  $('raw').oninput=readRules;
  $('paste').onclick=()=>{$('raw').value='';readRules();$('rules').showModal();$('raw').focus();};
  $('example').onclick=()=>{$('raw').value=pages.length>1?'PDF under 1 MB':'JPG under 100 KB, 300 × 400 px';readRules();};
  $('apply').onclick=()=>{
    const r=readRules();if(r.error)return;
    if(r.mode)mode=r.mode;
    if(r.amount)setSize(r.amount,r.unit);
    if(r.width){$('width').value=r.width;$('height').value=r.height;$('exact').checked=true;}
    $('rules').close();change();if(r.note) message(r.note);
  };
  $('helpBtn').onclick=()=>$('help').showModal();
  for(const btn of document.querySelectorAll('.close')) btn.onclick=()=>btn.closest('dialog').close();
  for(const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const box=dialog.getBoundingClientRect();
    if(e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) dialog.close();
  });
  $('shareBtn').onclick=async()=>{
    const url=location.protocol==='file:'?'https://github.com/udit26062006-lab/pocketpress':location.origin+location.pathname;
    if(navigator.share){
      try{await navigator.share({title:'PocketPress',url});return;}
      catch(e){if(e.name==='AbortError')return;}
    }
    $('address').value=url;$('copy').textContent='Copy link';$('shareDialog').showModal();
  };
  $('copy').onclick=async()=>{
    $('address').select();
    try{await navigator.clipboard.writeText($('address').value);$('copy').textContent='Copied';}
    catch{$('copy').textContent='Copy the selected link';}
  };
  render();
})();
