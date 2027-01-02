'use strict';
const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const engine = process.env.SCANNER_ENGINE || 'chromium';
const url = process.env.SCANNER_TEST_URL || pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href;
let browser;
before(async()=>{browser=await require('playwright')[engine].launch({
  executablePath:process.env.SCANNER_BROWSER_PATH||(engine==='chromium'?process.env.CHROMIUM_PATH:undefined)
});});
after(async()=>{await browser?.close()});

async function setup(t,{width=320,height=420,locale='en',touch=false}={}){
  const context=await browser.newContext({viewport:{width,height},locale,hasTouch:touch,reducedMotion:'reduce',acceptDownloads:true});
  t.after(()=>context.close());
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  page.setDefaultTimeout(6000);
  await page.goto(url);
  return page;
}
async function sampleImages(page,n){
  const b64=await page.evaluate(num=>Array.from({length:num},(_,i)=>{
    const c=document.createElement('canvas');
    c.width=480+(i%2)*70;c.height=620-(i%2)*35;
    const x=c.getContext('2d');x.fillStyle='#303337';x.fillRect(0,0,c.width,c.height);
    if(i===2){x.fillStyle='#eee';x.fillRect(0,0,c.width,c.height);return c.toDataURL().split(',')[1]}
    const pad=35+i%4*8;
    x.fillStyle='#fcfaf4';x.beginPath();x.moveTo(pad,40);x.lineTo(c.width-pad,54);
    x.lineTo(c.width-pad-9,c.height-38);x.lineTo(pad-8,c.height-54);x.closePath();x.fill();
    x.fillStyle=['#bd3044','#12844d','#2b4fa6','#87663c'][i%4];
    x.fillRect(pad+38,100,145,48);x.fillRect(pad+42,211,174,143);
    x.font='20px sans-serif';x.fillStyle='white';x.fillText('Sample '+(i+1),pad+46,132);
    return c.toDataURL().split(',')[1];
  }),n);
  return b64.map((b,i)=>({name:'sample-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(b,'base64')}));
}
async function importBatch(page,n){
  await page.locator('#fileInputFallback').setInputFiles(await sampleImages(page,n));
  await page.locator('#editorDialog[open]').waitFor();
}
async function confirmPages(page,n){
  await importBatch(page,n);
  for(let i=0;i<n;i++){
    await page.waitForFunction(name=>document.querySelector('#importProgress').textContent.includes(name),'sample-'+i+'.png');
    await page.locator('#addPageBtn').click();
  }
  await page.locator('#editorDialog').waitFor({state:'hidden'});
}
function idOrder(page){return page.locator('.page-card').evaluateAll(nodes=>nodes.map(el=>el.dataset.id));}
async function mobileView(page,id){await page.locator('#mobileNav [data-target='+id+']').click();}
async function frames(page){await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}

test('Portrait preview, live guide and full image all exclude the sides of a landscape camera',async t=>{
  const page=await setup(t,{width:390,height:844,touch:true});
  await page.evaluate(()=>{
    const source=document.createElement('canvas');
    source.width=960;source.height=540;
    const ctx=source.getContext('2d');
    const paint=()=>{
      ctx.fillStyle='#f00';ctx.fillRect(0,0,960,540); // Outside the visible preview.
      ctx.fillStyle='#222';ctx.fillRect(300,0,360,540);
      ctx.fillStyle='#eee';ctx.fillRect(380,90,200,360);
    };
    Object.defineProperty(navigator,'mediaDevices',{value:{
      async getUserMedia(){
        const stream=source.captureStream(10);
        paint();setInterval(paint,100);
        return stream;
      },
      async enumerateDevices(){return []}
    }});
  });
  await page.locator('#mobileStartCameraBtn').click();
  await page.locator('#detectChip.good').waitFor();
  const guide=page.locator('#guideCanvas'),box=await guide.boundingBox();
  const visibleWidth=540*box.width/box.height;
  const edge=await guide.evaluate(c=>{
    const row=c.getContext('2d').getImageData(0,Math.floor(c.height/2),c.width,1).data;
    return Math.floor(row.findIndex((v,i)=>i%4===3&&v>160)/4)/c.width;
  });
  assert.ok(Math.abs(edge-(.5-100/visibleWidth))<.02,'guide follows the left edge of the paper');
  for(const zoom of [1,2]){
    if(zoom===2)await page.locator('#mobileZoomRange').evaluate(el=>{
      el.value='2';el.dispatchEvent(new Event('input'));
    });
    await page.locator('#shutterBtn').click();
    await page.locator('[data-editor-view=corners]').click();
    await page.locator('#fullImageBtn').click();
    await page.locator('[data-editor-view=preview]').click();
    await page.locator('[data-filter=none]').click();
    const pixel=await page.locator('#cropCanvas').evaluate(c=>
      Array.from(c.getContext('2d').getImageData(Math.floor(c.width*.05),Math.floor(c.height/2),1,1).data));
    assert.ok(zoom===1?pixel[0]<60:pixel[1]>210,`unexpected ${zoom}× edge pixel: ${pixel}`);
    await page.locator('#addPageBtn').click();
    await page.locator('#editorDialog').waitFor({state:'hidden'});
    assert.equal(await page.locator('.page-meta>span').last().textContent(),
      Math.round(visibleWidth/zoom)+'×'+540/zoom);
  }
  const track=await page.locator('#video').evaluateHandle(v=>v.srcObject.getVideoTracks()[0]);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await track.evaluate(t=>t.readyState),'ended');
  assert.ok(await page.locator('#mobileStartCameraBtn').isVisible());
  assert.equal(await page.locator('#pageCount').textContent(),'2');
});

test('Repeated result previews share one WebGL surface and keep saved pixels independent',async t=>{
  const page=await setup(t,{width:1180,height:740});
  const images=await page.evaluate(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    window.warpSurfaces=new Set();
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type==='webgl')window.warpSurfaces.add(this);
      return getContext.call(this,type,...args);
    };
    return ['red','blue'].map((color,i)=>{
      const c=document.createElement('canvas');
      c.width=180+i*30;c.height=240;
      const ctx=c.getContext('2d');
      ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);
      return c.toDataURL().split(',')[1];
    });
  });
  await page.locator('#fileInput').setInputFiles(images.map((data,i)=>({
    name:i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')
  })));
  for(const i of [0,1]){
    await page.waitForFunction(n=>document.querySelector('#importProgress').textContent.includes(n+'.png'),i);
    await page.locator('[data-editor-view=preview]').click();
    for(const filter of ['gray','color','none'])await page.locator('[data-filter='+filter+']').click();
    await page.locator('#addPageBtn').click();
  }
  await page.locator('#editorDialog').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.warpSurfaces.size),1);
  // Rotation reads the saved canvas, so a thumbnail cached before the second render cannot mask aliasing.
  await page.locator('[data-action=rotate]').first().click();
  await page.getByText('240×180',{exact:true}).waitFor();
  const colors=await page.locator('.page-thumb img').evaluateAll(images=>Promise.all(images.map(async img=>{
    await img.decode();
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.drawImage(img,0,0,1,1);
    return Array.from(ctx.getImageData(0,0,1,1).data);
  })));
  assert.ok(colors[0][0]>240&&colors[0][2]<15);
  assert.ok(colors[1][2]>240&&colors[1][0]<15);
});

test('Bulk add keeps each original editable, pauses at an ambiguous page and is opt-in',async t=>{
  const page=await setup(t);
  await importBatch(page,4);
  await page.locator('[data-editor-view=preview]').click();
  await page.locator('[data-filter=gray]').click();
  const button=page.locator('#batchAddBtn');
  assert.ok(await button.isVisible());
  await button.click();
  await page.waitForFunction(()=>document.querySelector('#importProgress').textContent.includes('sample-2.png'));
  assert.equal(await page.locator('#pageCount').textContent(),'2');
  assert.ok(await page.locator('#batchReview').isVisible());
  assert.ok(await page.locator('[data-editor-view=corners]').evaluate(el=>el.classList.contains('active')));
  await page.locator('#skipImageBtn').click();
  await page.waitForFunction(()=>document.querySelector('#importProgress').textContent.includes('sample-3.png'));
  assert.equal(await button.isVisible(),false);
  await page.locator('#stopImportBtn').click();
  await mobileView(page,'pagesSection');
  // Saved sources are decoded asynchronously. Exercise a slow decode, as happens on some runners.
  await page.evaluate(()=>{
    const original=window.createImageBitmap.bind(window);
    window.createImageBitmap=async (...args)=>{
      await new Promise(resolve=>setTimeout(resolve,250));
      return original(...args);
    };
  });
  await page.locator('.page-card [data-action=preview]').nth(1).click();
  const reopened=page.locator('#editorDialog[open]');
  await reopened.waitFor();
  await reopened.locator('[data-filter=gray].active').waitFor();
  await page.locator('[data-editor-view=corners]').click();
  const geometry=await page.locator('#cropCanvas').evaluate(canvas=>({width:canvas.width,height:canvas.height,left:document.querySelector('.corner-handle').style.left}));
  assert.ok(geometry.width>60&&geometry.height>100&&parseFloat(geometry.left)>0);
  assert.ok(await page.locator('#saveAsNewPageBtn').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#pageCount').textContent(),'2');
});

async function dragInput(page,touch){
  if(touch&&engine==='chromium'){
    const cdp=await page.context().newCDPSession(page);
    let point;
    const send=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:1}]:[]});
    return {start:p=>{point=p;return send('touchStart',p)}, move:async p=>{
      for(let i=1;i<=8;i++)await send('touchMove',{x:point.x+(p.x-point.x)*i/8,y:point.y+(p.y-point.y)*i/8});
      point=p;
    }, end:()=>send('touchEnd'),cancel:()=>send('touchCancel')};
  }
  return {start:async p=>{await page.mouse.move(p.x,p.y);await page.mouse.down()},move:p=>page.mouse.move(p.x,p.y,{steps:8}),
    end:()=>page.mouse.up(),cancel:async()=>{await page.keyboard.press('Escape');await page.mouse.up()}};
}

for(const phone of [true,false])test('Page move shifts neighbors live and canceled gestures preserve PDF: '+(phone?'phone':'desktop'),async t=>{
  const touch=phone&&engine==='chromium';
  const page=await setup(t,{width:phone?320:1280,height:phone?420:760,touch});
  await confirmPages(page,3);
  if(phone)await mobileView(page,'exportSection');
  await page.locator('#generateBtn').click();
  const review=page.locator('#previewPdfLink');
  await review.waitFor();
  const pdf=await review.getAttribute('href');
  if(phone)await mobileView(page,'pagesSection');
  const ids=await idOrder(page),cards=page.locator('#pageGrid>.page-card');
  const grips=cards.locator('.drag-hint');
  const first=await cards.first().boundingBox();
  const center=async loc=>{const b=await loc.boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2}};
  const a=await center(grips.first()),b=await center(grips.nth(2));
  const drag=await dragInput(page,touch);
  await drag.start(a);await drag.move(b);await frames(page);
  const ghost=page.locator('.page-drag-ghost'),second=await cards.nth(1).boundingBox();
  assert.ok(await ghost.isVisible());
  assert.ok(Math.abs(first.x-second.x)<2,'the next card must fill the gap before drop');
  const gr=await ghost.boundingBox();
  assert.ok(Math.abs((gr.x-first.x)-(b.x-a.x))<2,'keep the grab point under the pointer');
  assert.deepEqual(await idOrder(page),ids,'do not reorder the data before the drop');
  await drag.cancel();await frames(page);
  assert.equal(await ghost.count(),0);
  assert.deepEqual(await idOrder(page),ids);
  assert.equal(await review.getAttribute('href'),pdf);
  await drag.start(a);await drag.move(b);await frames(page);await drag.end();
  assert.deepEqual(await idOrder(page),[ids[1],ids[2],ids[0]]);
  assert.equal(await review.getAttribute('href'),null);
  if(phone)await mobileView(page,'exportSection');
  await page.locator('#generateBtn').click();await review.waitFor();
  const download=page.waitForEvent('download');
  await page.locator('#downloadBtn').click();
  assert.match((await download).suggestedFilename(),/\.pdf$/);
});

test('Custom size stays synchronized, labels exact bytes and does not claim oversized PDF is ready',async t=>{
  const page=await setup(t);
  await confirmPages(page,1);
  await mobileView(page,'exportSection');
  await page.getByRole('radio',{name:'1 MiB',exact:true}).check();
  assert.match(await page.locator('#limitCap').innerText(),/1,048,576 B/);
  await page.getByRole('radio',{name:'Custom',exact:true}).check();
  const input=page.locator('#limitAmount'), unit=page.locator('#limitUnit'), generate=page.locator('#generateBtn');
  assert.ok(await generate.isDisabled());
  await unit.selectOption('MB');await input.fill('1');
  assert.match(await page.locator('#limitCap').innerText(),/1,000,000 B/);
  await input.fill('0.0000001');assert.ok(await generate.isDisabled());
  await unit.selectOption('KB');await input.fill('500');
  assert.match(await page.locator('#limitCap').innerText(),/500,000 B/);
  await page.setViewportSize({width:1280,height:760});
  assert.equal(await page.locator('#limitSelect').inputValue(),'custom');
  assert.equal(await input.inputValue(),'500');
  await page.locator('#langBtn').click();
  await page.setViewportSize({width:320,height:420});
  assert.ok(await page.getByRole('radio',{name:'任意指定',exact:true}).isChecked());
  await input.fill('0.001');await generate.click();
  const result=page.locator('#limitResult');
  await result.waitFor();
  assert.match(await result.innerText(),/容量上限を超えています.* \/ 1 B/);
  await page.waitForFunction(()=>document.querySelector('#downloadBtn').getBoundingClientRect().bottom<=document.querySelector('#mobileNav').getBoundingClientRect().top);
  await input.fill('0.002');assert.equal(await result.isVisible(),false);
});

test('Broken images stop automatic acceptance; the next valid image stays manual',async t=>{
  const page=await setup(t,{width:1280,height:720});
  const files=await sampleImages(page,4);
  files[1]={name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not an image')};
  await page.locator('#fileInput').setInputFiles(files);
  await page.locator('#batchAddBtn').click();
  await page.waitForFunction(()=>document.querySelector('#importProgress').textContent.includes('sample-2.png'));
  assert.equal(await page.locator('#pageCount').textContent(),'1');
  await page.locator('[data-editor-view=preview]').click();
  assert.ok(await page.locator('#batchAddBtn').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#pageCount').textContent(),'1');
});

test('A drop outside or viewport resize keeps original order and export',async t=>{
  const page=await setup(t,{width:1180,height:740});
  await confirmPages(page,3);
  await page.locator('#generateBtn').click();
  const review=page.locator('#previewPdfLink');await review.waitFor();
  const pdf=await review.getAttribute('href');
  const ids=await idOrder(page), first=page.locator('#pageGrid .drag-hint').first();
  await first.scrollIntoViewIfNeeded();const drag=await dragInput(page,false);
  const points=async()=>{const a=await first.boundingBox(),b=await page.locator('#pageGrid .drag-hint').nth(2).boundingBox();
    return [{x:a.x+a.width/2,y:a.y+a.height/2},{x:b.x+b.width/2,y:b.y+b.height/2}];};
  let [a,b]=await points();
  await drag.start(a);await drag.move(b);await frames(page);
  assert.ok(await page.locator('.page-drag-ghost').isVisible());
  await drag.move({x:3,y:235});await drag.end();await frames(page);
  assert.deepEqual(await idOrder(page),ids);
  assert.equal(await review.getAttribute('href'),pdf);
  [a,b]=await points();
  await drag.start(a);await drag.move(b);await frames(page);
  // Browser resize delivery may lag a release event. The next pointerup already sees new dimensions.
  await page.evaluate(()=>{
    const original=Object.getOwnPropertyDescriptor(window,'innerWidth');
    Object.defineProperty(window,'innerWidth',{value:1024,configurable:true});
    window.restoreScannerTestWidth=()=>{
      if(original)Object.defineProperty(window,'innerWidth',original);
      else delete window.innerWidth;
      delete window.restoreScannerTestWidth;
    };
  });
  await drag.end();
  await page.evaluate(()=>window.restoreScannerTestWidth());
  await page.setViewportSize({width:1024,height:740});
  assert.equal(await page.locator('.page-drag-ghost').count(),0);
  assert.deepEqual(await idOrder(page),ids);
  assert.equal(await review.getAttribute('href'),pdf);
});

test('Phone cards scroll outside the grip and auto-scroll from the grip',async t=>{
  if(engine!=='chromium')return t.skip('CDP touch sequences are supported by Chromium');
  const page=await setup(t,{width:320,height:420,touch:true});
  await confirmPages(page,12);
  await mobileView(page,'pagesSection');
  const cards=page.locator('#pageGrid>.page-card'),ids=await idOrder(page);
  const thumb=await cards.first().locator('.page-thumb').boundingBox();
  const swipe=await dragInput(page,true);
  await swipe.start({x:thumb.x+9,y:thumb.y+thumb.height-13});
  await swipe.move({x:thumb.x+9,y:thumb.y+18});await swipe.end();
  await page.waitForFunction(()=>scrollY>35);
  assert.deepEqual(await idOrder(page),ids);
  assert.equal(await page.locator('.page-drag-ghost').count(),0);
  const grip=cards.first().locator('.drag-hint');
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  const r=await grip.boundingBox(),nav=await page.locator('#mobileNav').boundingBox();
  await swipe.start({x:r.x+r.width/2,y:r.y+r.height/2});
  await swipe.move({x:r.x+r.width/2,y:nav.y-11});
  await page.waitForFunction(()=>scrollY>180);
  await swipe.cancel();
  assert.deepEqual(await idOrder(page),ids);
  assert.equal(await page.locator('.page-drag-ghost').count(),0);
});


test('Transparent import remains readable in an unlimited PDF and uses one JPEG encode per page',async t=>{
  const page=await setup(t,{width:1280,height:800});
  const images=await page.evaluate(()=>[false,true].map(opaque=>{
    const c=document.createElement('canvas');c.width=360;c.height=480;
    const ctx=c.getContext('2d');
    if(opaque){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
    ctx.fillStyle='#151515';ctx.fillRect(120,120,120,240);
    ctx.fillStyle='rgba(0,0,255,.5)';ctx.fillRect(270,120,60,240);
    return c.toDataURL().split(',')[1];
  }));
  await page.locator('#fileInput').setInputFiles(images.map((data,i)=>({name:'paper-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
  for(const i of [0,1]){
    await page.waitForFunction(n=>document.querySelector('#importProgress').textContent.includes('paper-'+n+'.png'),i);
    await page.locator('[data-editor-view=corners]').click();
    await page.locator('#fullImageBtn').click();
    await page.locator('[data-filter=none]').click();
    await page.locator('#addPageBtn').click();
  }
  await page.locator('#editorDialog').waitFor({state:'hidden'});
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    window.jpegEncodes=[];
    HTMLCanvasElement.prototype.toBlob=function(fn,type,quality){
      if(type==='image/jpeg')window.jpegEncodes.push([this.width,this.height,quality]);
      return original.call(this,fn,type,quality);
    };
  });
  await page.locator('#generateBtn').click();
  await page.locator('#previewPdfLink').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.jpegEncodes),[[360,480,.881875],[360,480,.881875]]);
  const pendingDownload=page.waitForEvent('download');
  await page.locator('#downloadBtn').click();
  const file=await pendingDownload;
  const downloaded=require('node:fs').readFileSync(await file.path()).toString('base64');
  const pixels=await page.evaluate(async b64=>{
    const pdf=Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0));
    const text=new TextDecoder('latin1').decode(pdf);
    const samples=[];
    for(const m of text.matchAll(/\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)){
      const offset=m.index+m[0].length;
      const bm=await createImageBitmap(new Blob([pdf.slice(offset,offset+Number(m[1]))],{type:'image/jpeg'}));
      const c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;const ctx=c.getContext('2d');ctx.drawImage(bm,0,0);bm.close();
      samples.push([[40,40],[180,240],[300,240]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3)));
    }
    return samples;
  },downloaded);
  assert.equal(pixels.length,2);
  for(const [paper,ink,blue] of pixels){
    assert.ok(paper.every(v=>v>240),paper.join(','));
    assert.ok(ink.every(v=>v<40),ink.join(','));
    assert.ok(blue[0]>105&&blue[0]<155&&blue[1]>105&&blue[1]<155&&blue[2]>240,blue.join(','));
  }
});

test('A crossed crop cannot be previewed or saved; Full image recovers and an existing PDF stays intact',async t=>{
  const page=await setup(t,{width:1280,height:800});
  await confirmPages(page,1);
  await page.locator('#generateBtn').click();
  const link=page.locator('#previewPdfLink');await link.waitFor();
  const uri=await link.getAttribute('href');
  await page.locator('[data-action=preview]').first().click();
  await page.locator('[data-editor-view=corners]').click();
  await page.locator('#fullImageBtn').click();
  const handle=page.locator('[data-corner="0"]');
  const box=await handle.boundingBox(), canvas=await page.locator('#cropCanvas').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(canvas.x+canvas.width*.76,canvas.y+canvas.height*.76,{steps:5});
  await page.mouse.up();
  await page.locator('#cornerError').waitFor();
  for(const s of ['#addPageBtn','#saveAsNewPageBtn','[data-editor-view=preview]'])assert.ok(await page.locator(s).isDisabled(),s);
  assert.equal(await page.locator('#pageCount').textContent(),'1');
  await page.keyboard.press('Escape');
  assert.equal(await link.getAttribute('href'),uri);
  await page.locator('[data-action=preview]').first().click();
  await page.locator('[data-editor-view=corners]').click();
  await page.locator('#fullImageBtn').click();
  assert.ok(await page.locator('#saveAsNewPageBtn').isEnabled());
  await page.locator('#saveAsNewPageBtn').click();
  await page.locator('#editorDialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('#pageCount').textContent(),'2');
  assert.equal(await link.getAttribute('href'),null);
});

test('Partial imports retain readable counts and failed names and permit an explicit retry',async t=>{
  // Cover both the smallest phone and desktop, including the ordinary file picker.
  for(const {width,height,locale} of [{width:320,height:568,locale:'ja'},{width:1360,height:820,locale:'en'}]){
    const page=await setup(t,{width,height,locale,touch:width<=600});
    const [first,last]=await sampleImages(page,2);
    const unreadable={name:'unreadable-form.png',mimeType:'image/png',buffer:Buffer.alloc(0)};
    await page.locator('#fileInputFallback').setInputFiles([first,unreadable,last]);
    await page.locator('#editorDialog[open]').waitFor();
    await page.locator('#addPageBtn').click();
    await page.locator('#importProgress').filter({hasText:last.name}).waitFor();
    await page.locator('#addPageBtn').click();
    const report=page.locator('#importReportDialog[open]');
    await report.waitFor();
    assert.equal(await page.locator('.page-card').count(),2);
    assert.equal(await page.locator('#importReportNames').innerText(),unreadable.name);
    assert.match(await page.locator('#importReportSummary').innerText(),locale==='ja'?/追加 2件・失敗 1件.*未処理 0件/:/Added: 2 · Failed: 1.*Unprocessed: 0/);
    assert.equal(await page.locator('#importReportTitle').getAttribute('id'),await report.getAttribute('aria-labelledby'));
    await page.keyboard.press('Escape');
    if(width<=600)await mobileView(page,'pagesSection');
    const trigger=page.locator('#importReportBtn');
    await trigger.focus(); await page.keyboard.press('Enter'); await report.waitFor();
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#importRetryBtn').click()]);
    await picker.setFiles([]);
    assert.ok(await report.isVisible());
    assert.equal(await page.locator('#importReportNames').innerText(),unreadable.name);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'importReportBtn');
    await trigger.click(); await report.waitFor();
    const [retry]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#importRetryBtn').click()]);
    await retry.setFiles([{...last,name:unreadable.name}]);
    await page.locator('#editorDialog[open]').waitFor();
    await page.locator('#addPageBtn').click();
    await page.locator('#editorDialog').waitFor({state:'hidden'});
    assert.equal(await page.locator('.page-card').count(),3);
    assert.equal(await trigger.isVisible(),false);
  }
});

test('Over-limit selections report unprocessed count without opening every image',async t=>{
  const page=await setup(t,{width:390,height:844,locale:'en',touch:true});
  const [first]=await sampleImages(page,1);
  await page.locator('#fileInput').setInputFiles(Array.from({length:31},(_,i)=>({...first,name:'image-'+i+'.png'})));
  await page.locator('#editorDialog[open]').waitFor();
  await page.locator('#skipImageBtn').click();
  await page.locator('#importProgress').filter({hasText:'image-1.png'}).waitFor();
  await page.locator('#stopImportBtn').click();
  await page.locator('#importReportDialog[open]').waitFor();
  assert.match(await page.locator('#importReportSummary').innerText(),/Added: 0 · Failed: 0 · Skipped: 1 · Unprocessed: 30/);
  assert.ok(await page.locator('#importReportLimit').isVisible());
  assert.equal(await page.locator('.page-card').count(),0);
});

test('Editor and confirmation have accessible titles; filter selection follows the editor state',async t=>{
  const page=await setup(t,{width:844,height:390,locale:'en',touch:true});
  const [sample]=await sampleImages(page,1);
  await page.locator('#fileInput').setInputFiles(sample);
  await page.getByRole('dialog',{name:'Correct page'}).waitFor();
  assert.equal(await page.locator('.filter-btn[aria-pressed=true]').getAttribute('data-filter'),'auto');
  await page.locator('[data-filter=gray]').click();
  assert.equal(await page.locator('.filter-btn[aria-pressed=true]').getAttribute('data-filter'),'gray');
  await page.locator('#addPageBtn').click();
  await page.locator('#editorDialog').waitFor({state:'hidden'});
  await page.locator('[data-action=preview]').click();
  await page.getByRole('dialog',{name:'Preview page'}).waitFor();
  assert.equal(await page.locator('.filter-btn[aria-pressed=true]').getAttribute('data-filter'),'gray');
  await page.keyboard.press('Escape');
  await page.locator('[data-action=delete]').click();
  const title=await page.locator('#confirmTitle').innerText();
  assert.ok(await page.getByRole('dialog',{name:title}).isVisible());
  await page.locator('#confirmCancel').click();
  assert.equal(await page.locator('.page-card').count(),1);
});

test('Missed file drops are canceled at narrow and wide viewport sizes',async t=>{
  const page=await setup(t,{width:700,height:720});
  await confirmPages(page,1);
  const order=await idOrder(page);
  for(const width of [320,700,1360]){
    await page.setViewportSize({width,height:720});
    const result=await page.evaluate(()=>{
      const data=new DataTransfer();
      data.items.add(new File(['not an image'], 'paper.png',{type:'image/png'}));
      return ['dragover','drop'].map(type=>{
        const event=new DragEvent(type,{dataTransfer:data,bubbles:true,cancelable:true});
        document.body.dispatchEvent(event);
        return event.defaultPrevented;
      });
    });
    assert.deepEqual(result,[true,true]);
    assert.deepEqual(await idOrder(page),order);
    assert.equal(await page.locator('#editorDialog').isVisible(),false);
  }
});
