'use strict';
// Dependency-free regression tests run the actual inline app in an isolated DOM/canvas harness.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { webcrypto } = require('node:crypto');
let html = fs.readFileSync(process.argv[2] || require('node:path').join(__dirname, '../src/index.template.html'), 'utf8');
if (!html.includes('// APP:BEGIN')) {
  const payload = html.match(/const b='([^']+)'/);
  assert.ok(payload, 'Self-extract variant contains a gzip payload');
  html = require('node:zlib').gunzipSync(Buffer.from(payload[1], 'base64')).toString('utf8');
}
const app = html.slice(html.indexOf('// APP:BEGIN'), html.indexOf('\napplyI18n();'));
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness({ realDetection = false } = {}) {
  const elements = new Map(), revoked = [], downloads = [], shared = [];
  function element(tag = '') {
    const classes = new Set(), listeners = new Map();
    const el = { tag, dataset: {}, style: {}, value: '', textContent: '', innerHTML: '', disabled: false, open: false,
      classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x), toggle(x, on = !classes.has(x)) { on ? classes.add(x) : classes.delete(x); } },
      addEventListener(name, fn) { listeners.set(name, fn); }, fire(name, event = {}) { return listeners.get(name)?.({ type: name, target: el, preventDefault() {}, ...event }); },
      removeEventListener(name) { listeners.delete(name); }, hasListener(name) { return listeners.has(name); }, setPointerCapture(id) { this.capture=id; }, releasePointerCapture() { this.capture=null; }, setAttribute(name, value) { this[name] = value; }, appendChild(child) { (this.children ||= []).push(child); }, remove() {}, focus() {},
      removeAttribute(name) { delete this[name]; },
      contains(node) { return this===node||(this.children||[]).some(child=>child.contains(node)); },
      replaceChildren(...children) { this.children=children; },
      click() { if (tag === 'a') downloads.push({ url: this.href, name: this.download }); return this.fire('click'); },
      showModal() { this.open = true; }, close() { this.open = false; this.fire('close'); },
      getBoundingClientRect() { return { width: 900, height: 600, top: 0, left: 0 }; }
    };
    if (tag === 'canvas') {
      el.width = 0; el.height = 0;
      const ctx = { drawImage() {}, fillRect() {}, translate() {}, rotate() {},
        getImageData() { return { data: el.pixels || new Uint8ClampedArray(el.width * el.height * 4) }; },
        createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
        putImageData(data) { el.pixels = data.data; }
      };
      el.getContext = kind => kind === 'webgl' ? null : ctx;
      el.toBlob = (fn, type) => fn(new Blob([new Uint8Array([255,216,255,217])], { type }));
      el.toDataURL = () => 'data:image/jpeg;base64,/9j/2Q==';
    }
    return el;
  }
  const $ = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const document = { ...element(), querySelector: selector => selector==="dialog:modal"?(["#editorDialog","#confirmDialog","#helpDialog","#importReportDialog"].map($).find(el=>el.open)||null):$(selector), querySelectorAll: () => [], createElement: element, documentElement: {}, body: element() };
  const c = vm.createContext({ document, window: element(), addEventListener() {},
    navigator: { language: 'en', canShare: () => true, share: async x => shared.push(x) },
    localStorage: { getItem: () => null }, crypto: webcrypto, innerWidth: 1200, matchMedia: () => ({ matches: false }),
    requestAnimationFrame() {}, cancelAnimationFrame() {}, performance, Blob, File, Uint8Array, Uint8ClampedArray,
    URL: { revokeObjectURL: url => revoked.push(url), createObjectURL: () => 'blob:generated' },
    console: { ...console, warn() {} }, setTimeout(fn, ms) { if (ms <= 30) queueMicrotask(fn); return 1; }, clearTimeout() {}
  });
  vm.runInContext(app, c);
  const run = code => vm.runInContext(code, c);
  run(`globalThis.renderRealPages=renderPages; renderPages=()=>{}; resetEditorView=()=>{}; fileToBitmap=async file=>{if(file.bad)throw Error('decode');return {width:1000,height:700,close(){}}};`);
  if (!realDetection) run('detectDocument=c=>({corners:defaultCorners(c.width,c.height),confidence:.8})');
  $('#paperSelect').value = 'a4'; $('#colorSelect').value = 'page'; $('#limitSelect').value = '0';
  return { $, c, run, state: run('state'), revoked, downloads, shared, element };
}
function pdf(h) { const blob = new Blob(['existing-pdf'], { type: 'application/pdf' }); h.state.lastPdf = { blob, url: 'blob:existing', name: 'document.pdf', limit: 0 }; h.$('#filenameInput').value = 'document.pdf'; return blob; }
function page(id) { return { id, canvas: { width: 1000, height: 700 }, filter: 'none', rotation: 1, sourceBlob: new Blob(['source']), corners: [{x:0,y:0},{x:1000,y:0},{x:1000,y:700},{x:0,y:700}] }; }
const files = n => Array.from({ length: n }, (_, i) => ({ name: `page-${i + 1}.png` }));

test('Failed detection preserves the full original image on import and redetection', async () => {
  const h = harness({ realDetection: true });
  const source = h.element('canvas');
  source.width = 601; source.height = 841;
  h.c.source = source;
  const done = h.run("openEditorFromSource(source, 'borderless.png')");
  const full = [{x:0,y:0}, {x:601,y:0}, {x:601,y:841}, {x:0,y:841}];
  assert.equal(h.state.editor.view, 'corners');
  assert.deepEqual(plain(h.state.editor.corners), full);
  h.state.editor.corners[0] = {x:20,y:15};
  h.$('#resetCornersBtn').click();
  assert.deepEqual(plain(h.state.editor.corners), full);
  h.$('#editorCloseBtn').click();
  await done;
});

test('Submission shortcuts combine independently and Standard restores the defaults', () => {
  const h = harness();
  const settings = () => ['paperSelect', 'colorSelect', 'limitSelect'].map(id => h.$('#'+id).value);
  h.run("applyPreset('1mb'); applyPreset('bw')");
  assert.deepEqual(settings(), ['a4', 'bw', '1048576']);
  h.$('#paperSelect').value = 'original';
  h.run("applyPreset('2mb')");
  assert.deepEqual(settings(), ['original', 'bw', '2097152']);
  h.run("applyPreset('a4')");
  assert.deepEqual(settings(), ['a4', 'bw', '2097152']);
  h.run("applyPreset('standard')");
  assert.deepEqual(settings(), ['a4', 'page', '0']);
});

test('Size check distinguishes no limit, exact limit, and over limit', () => {
  const h = harness();
  h.state.lang = 'en';
  for (const [size, limit, label] of [[1400, 0, 'No size limit set'], [1000, 1000, 'Within size limit'], [1001, 1000, 'Above size limit']]) {
    h.run(`renderChecks(${size}, ${limit})`);
    assert.ok(h.$('#checks').innerHTML.includes(label), label);
  }
});

test('Reapplying an active requirement keeps the PDF available for review', async () => {
  const h = harness();
  h.state.pages = [smallPage(h, 'one')];
  h.run("applyPreset('bw')");
  await h.run('generatePdf()');
  const completed = h.state.lastPdf;
  h.run("applyPreset('bw'); applyPreset('a4')");
  assert.equal(h.state.lastPdf, completed);
  assert.equal(h.$('#previewPdfLink').href, completed.url);
});

test('Generated PDF preview uses the download URL and invalidation clears it', async () => {
  const h = harness();
  h.state.pages = [smallPage(h, 'one')];
  await h.run('generatePdf()');
  h.run('downloadPdf()');
  assert.equal(h.$('#previewPdfLink').href, h.downloads[0].url);
  h.$('#colorSelect').fire('change');
  assert.equal(h.$('#previewPdfLink').href, undefined);
  assert.ok(h.revoked.includes(h.downloads[0].url));
});

test('Camera sampling follows the centered cover crop and applies only digital zoom', () => {
  const h=harness(), video=h.$('#video'), guide=h.$('#guideCanvas');
  for (const [vw,vh,w,hgt,zoom,mode,sw,sh] of [
    [390,700,1920,1080,1,'digital',1080*390/700,1080],
    [390,700,1920,1080,2,'digital',540*390/700,540],
    [390,700,1080,1920,4,'digital',480*390/700,480],
    [900,420,1920,1080,2,'digital',960,448],
    [900,420,1920,1080,2,'hardware',1920,896],
    [640,360,1920,1080,1,'digital',1920,1080]
  ]) {
    Object.assign(video,{videoWidth:w,videoHeight:hgt});
    guide.getBoundingClientRect=()=>({width:vw,height:vh});
    Object.assign(h.state,{zoom,zoomMode:mode});
    const r=h.run("videoSourceRect($('#video'))");
    for(const [key,value] of Object.entries({sx:(w-sw)/2,sy:(hgt-sh)/2,sw,sh})){
      assert.ok(Math.abs(r[key]-value)<1e-6, `${key} at ${vw}×${vh} ${zoom}× ${mode}`);
    }
  }
  guide.getBoundingClientRect=()=>({width:0,height:0});
  assert.equal(h.run("videoSourceRect($('#video'))"),null,'never capture an invisible preview');
});

function cameraHarness(){
  const h=harness();
  h.$('#cameraShell').style.setProperty=()=>{};
  h.$('#guideCanvas').getContext=()=>({clearRect(){}});
  Object.assign(h.$('#video'),{readyState:4,videoWidth:1920,videoHeight:1080,play:async()=>{}});
  h.run('drawGuide=()=>{}');
  const track={stops:0,stop(){this.stops++}};
  const stream={getVideoTracks:()=>[track],getTracks:()=>[track]};
  h.c.navigator.mediaDevices={getUserMedia:async()=>stream,enumerateDevices:async()=>[]};
  return {...h,track,stream};
}

test('Zoom cancels a pending shutter and resize prevents reuse of the previous guide', async () => {
  const h=cameraHarness();
  await h.run('startCamera()');
  h.run('setAutoCapture(true);detectDocument=()=>({corners:[{x:10,y:10},{x:200,y:10},{x:200,y:140},{x:10,y:140}],confidence:.95})');
  for(let i=0;i<3;i++)await h.run('analyzeVideoFrame()');
  assert.notEqual(h.state.autoTimer,null);
  await h.run('applyZoom(2)');
  assert.equal(h.state.autoTimer,null);
  assert.equal(h.state.stableCount,0);
  await h.run('analyzeVideoFrame()');
  assert.ok(h.state.liveDetection);
  h.$('#guideCanvas').getBoundingClientRect=()=>({width:390,height:700});
  h.run('detectDocument=c=>({corners:defaultCorners(c.width,c.height),confidence:.1})');
  const result=h.run('captureFrame()');
  assert.equal(h.state.editor.confidence,.1);
  assert.deepEqual(plain(h.state.editor.corners),plain(h.run('defaultCorners(301,540)')));
  h.$('#editorCloseBtn').click();
  await result;
});

for(const event of ['visibilitychange','pagehide'])test(`${event} ends camera use without discarding the working document`,async()=>{
  const h=cameraHarness(), saved=page('one'), blob=pdf(h);
  h.state.pages=[saved];
  await h.run('startCamera()');
  assert.equal(h.state.stream,h.stream);
  h.state.torch=true;
  if(event==='visibilitychange'){
    h.c.document.hidden=true;
    h.c.document.fire(event);
    h.c.document.hidden=false;
    h.c.document.fire(event);
  }else h.c.window.fire(event,{persisted:true});
  assert.equal(h.track.stops,1);
  assert.equal(h.state.stream,null);
  assert.equal(h.$('#video').srcObject,null);
  assert.equal(h.state.torch,false);
  assert.equal(h.$('#shutterBtn').disabled,true);
  assert.equal(h.state.pages[0],saved);
  assert.equal(h.state.lastPdf.blob,blob);
  assert.deepEqual(h.revoked,[]);
});

test('Permission granted after hiding cannot restart the camera or replace a newer stream', async()=>{
  const h=cameraHarness(), requests=[];
  h.c.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>requests.push(resolve));
  const old=h.run('startCamera()');
  h.run('startCamera()');
  assert.equal(requests.length,1);
  h.c.document.hidden=true;
  h.c.document.fire('visibilitychange');
  h.c.document.hidden=false;
  h.c.document.fire('visibilitychange');
  assert.equal(requests.length,1);
  const current=h.run('startCamera()'), newer=cameraHarness();
  requests[1](newer.stream);await current;
  requests[0](h.stream);await old;
  assert.equal(h.track.stops,1);
  assert.equal(h.state.stream,newer.stream);
  assert.equal(newer.track.stops,0);
});

test('Mobile navigation cancels a pending shutter and requires fresh stable frames on return', async () => {
  const h = harness();
  h.c.innerWidth = 390;
  Object.assign(h.$('#video'), {readyState: 4, videoWidth: 320, videoHeight: 240});
  h.state.stream = {};
  h.run('drawGuide=()=>{}; captureFrame=()=>captures++; globalThis.captures=0; setAutoCapture(true)');
  const timers = new Map();
  let nextId = 0;
  h.c.setTimeout = (fn, ms) => { const id = ++nextId; if (ms === 220) timers.set(id, fn); return id; };
  h.c.clearTimeout = id => timers.delete(id);
  const frame = () => h.run('analyzeVideoFrame()');
  const flushShutter = async () => {
    for (const [id, fn] of timers) { timers.delete(id); fn(); }
    await tick();
  };
  await frame(); await frame(); const pending = frame();
  assert.equal(timers.size, 1);
  h.run("setMobileView('exportSection', false); setMobileView('scanSection', false)");
  await flushShutter(); await pending;
  assert.equal(h.c.captures, 0);
  for (const view of ['pagesSection', 'exportSection']) {
    h.run(`setMobileView('${view}', false)`);
    for (let i=0; i<4; i++) { const f=frame(); await flushShutter(); await f; }
    assert.equal(h.c.captures, 0);
  }
  h.run("setMobileView('scanSection', false)");
  await frame(); await frame(); await flushShutter();
  assert.equal(h.c.captures, 0);
  const fresh = frame(); await flushShutter(); await fresh;
  assert.equal(h.c.captures, 1);
});

test('Full image retains exact source boundaries and dimensions', () => {
  const h = harness(); h.state.editor = { source: { width: 1000, height: 700 } };
  h.$('#fullImageBtn').fire('click');
  assert.deepEqual(plain(h.state.editor.corners), [{x:0,y:0},{x:1000,y:0},{x:1000,y:700},{x:0,y:700}]);
  assert.deepEqual(plain(h.run('cornerDimensions(state.editor.corners)')), { w:1000, h:700 });
});
test('Canvas fallback samples every full-image pixel, including all four borders', () => {
  const h = harness(), src = h.element('canvas'); src.width = 40; src.height = 32;
  src.pixels = Uint8ClampedArray.from({ length: 40 * 32 * 4 }, (_, i) => i % 4 === 3 ? 255 : Math.floor(i / 4) % 251);
  h.c.source = src; const output = h.run('warpCanvas(source,defaultCorners(source.width,source.height,0),1000)');
  assert.equal(output.width, 40); assert.equal(output.height, 32); assert.deepEqual(output.pixels, src.pixels);
});
test('Unchanged or edited filename preserves finished PDF bytes and URL for download/share', async () => {
  const h = harness(), blob = pdf(h);
  for (const [input, expected] of [['document.pdf','document.pdf'], ['new:name','new_name.pdf'],['UPPER.PDF','UPPER.PDF'],['   ','document.pdf'],['.pdf','document.pdf']]) {
    h.$('#filenameInput').value = input; h.$('#filenameInput').fire('input'); h.$('#filenameInput').fire('blur');
    assert.equal(h.state.lastPdf?.blob, blob); assert.equal(h.state.lastPdf.url, 'blob:existing'); assert.equal(h.state.lastPdf.name, expected);
    assert.equal(h.$('#resultName').textContent, expected); assert.equal(h.$('#filenameInput').value, expected);
    h.run('downloadPdf()'); await h.run('sharePdf()');
    assert.equal(h.downloads.at(-1).name, expected); assert.equal(h.shared.at(-1).files[0].name, expected);
    assert.equal(await h.shared.at(-1).files[0].text(), 'existing-pdf');
  }
  assert.deepEqual(h.revoked, []);
});
test('Download synchronizes latest input even without a blur event', () => {
  const h = harness(); pdf(h); h.$('#filenameInput').value = 'direct/new'; h.run('downloadPdf()');
  assert.equal(h.downloads[0].name, 'direct_new.pdf');
});
test('Content settings still invalidate the generated PDF', () => {
  const h = harness(); for (const id of ['paperSelect','colorSelect','limitSelect']) { pdf(h); h.$('#'+id).fire('change'); assert.equal(h.state.lastPdf, null); }
  assert.equal(h.revoked.length, 3);
});
test('Batch shows filename/progress and Skip moves to next image', async () => {
  const h = harness(); h.c.files = files(3); const importing = h.run('importFiles(files)'); await tick();
  assert.match(h.$('#importProgress').textContent, /1\s*\/\s*3/); assert.match(h.$('#importProgress').textContent, /page-1.png/);
  assert.equal(h.$('#skipImageBtn').classList.contains('hidden'), false);
  h.$('#skipImageBtn').fire('click'); await tick(); assert.match(h.$('#importProgress').textContent, /2\s*\/\s*3/);
  h.$('#stopImportBtn').fire('click'); await importing; assert.equal(h.state.editor, null);
});
for (const action of ['stopImportBtn','editorCloseBtn','Escape']) test(`${action} stops remaining batch and preserves previously added pages`, async () => {
  const h = harness(); h.state.pages = [page('already-added')]; h.c.files = files(3);
  const importing = h.run('importFiles(files)'); await tick();
  if (action === 'Escape') h.$('#editorDialog').fire('cancel'); else h.$('#'+action).fire('click');
  await tick(); assert.equal(h.state.editor, null); await importing; assert.equal(h.state.pages[0].id, 'already-added');
  const restart = h.run('importFiles([files[0]])'); await tick(); assert.ok(h.state.editor); h.$('#editorCloseBtn').fire('click'); await restart;
});
test('Malformed files continue, queue ignores overlap, and batch is capped at 30', async () => {
  const h = harness(); h.c.files = [{ name:'bad.png',bad:true }, ...files(31)]; const importing = h.run('importFiles(files)'); await tick();
  assert.match(h.$('#importProgress').textContent, /2\s*\/\s*30/); const first = h.state.editor;
  await h.run('importFiles([{name:"overlap.png"}])'); assert.equal(h.state.editor, first);
  for (let i=2;i<=30;i++) { assert.match(h.$('#importProgress').textContent,new RegExp(`${i}\\s*\\/\\s*30`)); h.$('#skipImageBtn').fire('click'); await tick(); }
  await importing; assert.equal(h.state.editor, null);
  assert.deepEqual(plain(h.state.importReport),{added:0,skipped:29,selected:32,failures:['bad.png']});
  assert.equal(h.$('#importReportDialog').open,true);
  assert.match(h.$('#importReportSummary').textContent,/Added: 0 · Failed: 1 · Skipped: 29 · Unprocessed: 2/);
});
test('Delete all requires confirmation and Undo restores exact editable objects in order', async () => {
  const h = harness(), a=page('a'), b=page('b'); h.state.pages=[a,b];
  let clearing=h.$('#clearAllBtn').fire('click'); assert.equal(h.state.pages.length,2); h.run('confirmUI.finish(false)'); await clearing; assert.equal(h.state.pages.length,2);
  clearing=h.$('#clearAllBtn').fire('click'); h.run('confirmUI.finish(true)'); await clearing;
  assert.equal(h.state.pages.length,0); assert.equal(h.$('#toastAction').classList.contains('hidden'),false);
  const added=page('later'); h.state.pages.push(added); h.$('#toastAction').fire('click');
  assert.deepEqual(Array.from(h.state.pages),[a,b,added]); assert.equal(h.state.pages[0],a); assert.equal(h.state.pages[1].sourceBlob,b.sourceBlob);
  h.$('#toastAction').fire('click'); assert.equal(h.state.pages.length,3);
});
test('PDF writer preserves page order and A4/original page boxes', async () => {
  const h=harness(); h.c.entries=[{blob:new Blob(['first']),width:1000,height:700},{blob:new Blob(['second']),width:700,height:1000}];
  const a4=await h.run('buildPdf(entries,"a4")'); const text=await a4.text();
  assert.ok(text.startsWith('%PDF-1.4')); assert.match(text,/\/Count 2/); assert.ok(text.indexOf('first')<text.indexOf('second'));
  assert.match(text,/\/MediaBox \[0 0 841.89 595.28\]/); assert.match(text,/\/MediaBox \[0 0 595.28 841.89\]/);
  const original=await h.run('buildPdf(entries,"original")'); assert.match(await original.text(),/\/MediaBox \[0 0 595.28 416.70\]/);
});
test('Saving is single-flight; canceling a pending save cannot add or close a later editor', async () => {
  const h=harness(); h.c.files=files(2); const importing=h.run('importFiles(files)'); await tick();
  h.run('editorOutput=ed=>ed.source; canvasToDataURLThumb=async()=>"thumb"; canvasToBlob=()=>new Promise(resolve=>globalThis.finishEncoding=resolve)');
  const saving=h.run('saveEditorPage()'); await tick(); const firstEditor=h.state.editor;
  const duplicate=h.run('saveEditorPage()'); await tick(); assert.equal(firstEditor.saving,true);
  h.$('#editorCloseBtn').fire('click'); await importing;
  const nextImport=h.run('importFiles([files[1]])'); await tick(); const nextEditor=h.state.editor;
  h.run('finishEncoding(new Blob(["encoded"]))'); await saving; await duplicate;
  assert.equal(h.state.pages.length,0); assert.equal(h.state.editor,nextEditor); h.$('#editorCloseBtn').fire('click'); await nextImport;
});
test('A delayed decode cannot overlap a new import or camera capture', async () => {
  const h=harness(); h.run('fileToBitmap=()=>new Promise(resolve=>globalThis.finishDecode=resolve)'); h.c.files=files(2);
  const importing=h.run('importFiles(files)'); await tick(); await h.run('importFiles([{name:"overlap.png"}])');
  h.state.stream={}; h.$('#video').readyState=2; h.run('videoSourceRect=()=>({sx:0,sy:0,sw:100,sh:100})');
  await h.run('captureFrame()'); assert.equal(h.state.editor,null);
  h.run('finishDecode({width:100,height:100,close(){}})'); await tick(); h.$('#editorCloseBtn').fire('click'); await importing;
});
test('All new import labels exist in Japanese and English', () => {
  const h=harness(); for(const lang of ['ja','en']) { h.state.lang=lang; for(const key of ['skipImage','stopImport','importProgress']) assert.notEqual(h.run(`t('${key}')`),key); }
});
test('Full image preserves tiny dimensions and still respects the long-edge cap', () => {
  const h=harness(); for(const [w,hh,cap,ow,oh] of [[16,12,1800,16,12],[1,1,1800,1,1],[1000,700,100,100,70]]) {
    const src=h.element('canvas');src.width=w;src.height=hh;h.c.source=src;h.c.cap=cap;
    const out=h.run('warpPerspective(source,defaultCorners(source.width,source.height,0),cap)');assert.equal(out.width,ow);assert.equal(out.height,oh);
  }
});
function pageAction(h,id,action) {
  const card={dataset:{id}},button={dataset:{action},closest:()=>card};
  return h.$('#pageGrid').fire('click',{target:{closest:()=>button}});
}
test('Add/skip/add, rotate and reopen preserve full dimensions and editable corners', async () => {
  const h=harness();h.c.files=files(3);const importing=h.run('importFiles(files)');await tick();
  h.$('#fullImageBtn').fire('click');h.state.editor.filter='none';await h.run('saveEditorPage()');await tick();
  h.$('#skipImageBtn').fire('click');await tick();h.$('#fullImageBtn').fire('click');h.state.editor.filter='none';await h.run('saveEditorPage()');await importing;
  assert.deepEqual(Array.from(h.state.pages,p=>p.label),['page-1.png','page-3.png']);
  const first=h.state.pages[0];assert.equal(first.canvas.width,1000);assert.equal(first.canvas.height,700);
  await pageAction(h,first.id,'rotate');assert.equal(first.canvas.width,700);assert.equal(first.canvas.height,1000);
  const editing=pageAction(h,first.id,'preview');await tick();assert.equal(h.state.editor.rotation,1);await h.run('saveEditorPage()');await editing;
  assert.equal(first.canvas.width,700);assert.equal(first.canvas.height,1000);assert.equal(h.state.pages.length,2);
  assert.deepEqual(plain(first.corners),[{x:0,y:0},{x:1000,y:0},{x:1000,y:700},{x:0,y:700}]);
});
test('Single deletion replaces previous Undo and repeated delete-all/Undo remains usable', async () => {
  const h=harness(),a=page('a'),b=page('b');h.state.pages=[a,b];
  for(let i=0;i<2;i++){const clearing=h.$('#clearAllBtn').fire('click');h.run('confirmUI.finish(true)');await clearing;h.$('#toastAction').fire('click');assert.equal(h.state.pages[0],a);assert.equal(h.state.pages[1],b);}
  const deleting=pageAction(h,'a','delete');h.run('confirmUI.finish(true)');await deleting;assert.equal(h.state.pages.length,1);
  const clearing=h.$('#clearAllBtn').fire('click');h.run('confirmUI.finish(true)');await clearing;h.$('#toastAction').fire('click');assert.equal(h.state.pages.length,1);assert.equal(h.state.pages[0],b);
});
test('Encoding failure releases the save latch and allows retry in the same queue', async () => {
  const h=harness();h.c.files=files(1);const importing=h.run('importFiles(files)');await tick();h.state.editor.filter='none';
  h.run('canvasToBlob=async()=>{throw Error("encode")}');await h.run('saveEditorPage()');assert.equal(h.state.editor.saving,false);assert.equal(h.$('#addPageBtn').disabled,false);assert.equal(h.state.pages.length,0);assert.equal(h.$('#editorError').classList.contains('hidden'),false);assert.match(h.$('#editorError').textContent,/try again/);
  h.run('canvasToBlob=async()=>new Blob(["encoded"])');await h.run('saveEditorPage()');await importing;assert.equal(h.state.pages.length,1);
});
test('Language change updates unedited default output names without rebuilding the PDF', () => {
  const h=harness(),blob=pdf(h);h.run('toggleLanguage()');assert.equal(h.state.lastPdf.blob,blob);assert.equal(h.state.lastPdf.name,h.$('#filenameInput').value);assert.match(h.state.lastPdf.name,/提出書類/);
});
test('Reorder invalidates PDF and every preset produces a measured PDF with expected settings', async () => {
  const h=harness();h.state.pages=[page('a'),page('b')];pdf(h);const card=h.element();card.dataset.id='a';h.c.card=card;h.run('bindPageDrag(card)');card.fire('keydown',{altKey:true,key:'ArrowRight'});
  assert.equal(h.state.pages[0].id,'b');assert.equal(h.state.lastPdf,null);
  h.run('compressPage=async page=>({blob:new Blob([page.id]),width:page.canvas.width,height:page.canvas.height})');
  for(const preset of ['standard','1mb','2mb','a4','bw']){h.run(`applyPreset('${preset}')`);await h.run('generatePdf()');const p=h.state.lastPdf;assert.ok(p.blob.size>0);assert.match(await p.blob.text(),/\/Count 2/);assert.match(await p.blob.text(),/\/MediaBox \[0 0 841.89 595.28\]/);if(p.limit)assert.ok(p.blob.size<=p.limit);}
  assert.equal(h.$('#colorSelect').value,'bw');
});

test('Language switching refreshes existing page labels and camera-error details', () => {
  const h=harness();h.state.pages=[page('a')];h.run('renderPages=renderRealPages; navigator.mediaDevices={getUserMedia(){}}; globalThis.isSecureContext=true; showCameraError({name:"NotFoundError"}); renderPages()');
  assert.match(h.$('#cameraErrorText').textContent,/No usable camera/);
  h.run('toggleLanguage()');const ja=h.$('#pageGrid').children.at(-1);assert.equal(ja['aria-label'],'ページ 1');assert.match(ja.innerHTML,/aria-label="プレビュー"/);assert.match(ja.innerHTML,/aria-label="回転"/);assert.match(ja.innerHTML,/aria-label="削除"/);assert.equal(h.$('#cameraErrorText').textContent,'利用できるカメラが見つかりません。');
  h.run('toggleLanguage()');const en=h.$('#pageGrid').children.at(-1);assert.equal(en['aria-label'],'Page 1');assert.match(en.innerHTML,/aria-label="Preview"/);assert.match(h.$('#cameraErrorText').textContent,/No usable camera/);
});

function dragHarness() {
 const h=harness(); h.state.pages=[page('a'),page('b'),page('c')]; const blob=pdf(h);
 const cards=['a','b','c'].map((id,i)=>{const x=h.element();x.dataset.id=id;x.getBoundingClientRect=()=>({left:i*100,top:0,right:i*100+80,bottom:100,width:80,height:100});return x});
 for(const card of cards)card.cloneNode=()=>h.element('article');
 h.c.document.querySelectorAll=sel=>sel==='.page-card'?cards:[];
 Object.assign(h.c,{scrollX:0,scrollY:0,innerHeight:800});
 const frames=new Map();let frameId=0;h.c.requestAnimationFrame=fn=>{frames.set(++frameId,fn);return frameId};h.c.cancelAnimationFrame=id=>frames.delete(id);h.c.window.scrollBy=()=>{};
 const flush=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn())};
 h.c.card=cards[0];h.run('bindPageDrag(card)');
 const fire=(type,x=0,y=50)=>{const result=cards[0].fire(type,{type,button:0,pointerId:1,pointerType:'mouse',clientX:x,clientY:y,target:{closest:()=>null}});flush();return result};
 return {...h,cards,fire,blob,frames};
}
function order(h){return Array.from(h.state.pages,p=>p.id)}
test('BUG: canceled drag must preserve order and completed PDF',()=>{
 const h=dragHarness(); h.fire('pointerdown',20);h.fire('pointermove',120);h.fire('pointercancel',120);
 assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf?.blob,h.blob);assert.deepEqual(h.revoked,[]);
});
test('BUG: drag returned to its origin must preserve completed PDF',()=>{
 const h=dragHarness();h.fire('pointerdown',20);h.fire('pointermove',120);h.fire('pointermove',20);h.fire('pointerup',20);
 assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf?.blob,h.blob);assert.deepEqual(h.revoked,[]);
});
test('CONTROL: committed drag actually changes order and invalidates PDF',()=>{
 const h=dragHarness();h.fire('pointerdown',20);h.fire('pointermove',120);h.fire('pointerup',120);
 assert.deepEqual(order(h),['b','a','c']);assert.equal(h.state.lastPdf,null);assert.deepEqual(h.revoked,['blob:existing']);
});
test('CONTROL: click without dragging preserves order and PDF',()=>{
 const h=dragHarness();h.fire('pointerdown',20);h.fire('pointerup',20);
 assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf.blob,h.blob);assert.deepEqual(h.revoked,[]);
});
test('CONTROL: keyboard boundary no-op preserves PDF and valid move changes it',()=>{
 const h=dragHarness();h.cards[0].fire('keydown',{altKey:true,key:'ArrowLeft'});
 assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf.blob,h.blob);
 h.cards[0].fire('keydown',{altKey:true,key:'ArrowRight'});assert.deepEqual(order(h),['b','a','c']);assert.equal(h.state.lastPdf,null);
});
test('CONTROL: page edit uses detached corners, Cancel leaves original untouched',async()=>{
 const h=harness(),a=page('a'),b=page('b');h.state.pages=[a,b];const original=plain(a.corners);
 h.c.a=a;const editing=h.run('openEditorFromPage(a)');await tick();h.state.editor.corners[0].x=55;h.state.editor.filter='gray';
 h.$('#editorCloseBtn').fire('click');await editing;
 assert.equal(h.state.pages[0],a);assert.deepEqual(plain(a.corners),original);assert.equal(a.filter,'none');assert.deepEqual(order(h),['a','b']);
});

function smallPage(h,id) {
  const p=page(id);p.canvas=h.element('canvas');p.canvas.width=40;p.canvas.height=32;
  p.label=id+'.png';p.confidence=.73;p.rotation=0;p.thumb='original-'+id;
  p.corners=[{x:0,y:0},{x:40,y:0},{x:40,y:32},{x:0,y:32}];return p;
}
function smallDecode(h) { h.run('fileToBitmap=async()=>({width:40,height:32,close(){}})'); }
async function edit(h,p) { h.c.editPage=p; const done=h.run('openEditorFromPage(editPage)'); await tick();return {ed:h.state.editor,done}; }
test('Copy action is localized and appears only when editing a saved page', async()=>{
  assert.match(html,/<button[^>]*id="saveAsNewPageBtn"[^>]*type="button"[^>]*data-i18n="saveAsNewPage"/);
  const h=harness();smallDecode(h);const p=smallPage(h,'a');h.state.pages=[p];
  for(const lang of ['ja','en']) { h.state.lang=lang;const e=await edit(h,p);
    assert.equal(h.$('#saveAsNewPageBtn').classList.contains('hidden'),false);
    assert.equal(h.$('#saveAsNewPageBtn').textContent,lang==='ja'?'別ページとして保存':'Save as new page');
    h.$('#editorCloseBtn').fire('click');await e.done;
  }
  h.c.source=p.canvas;const adding=h.run('openEditorFromSource(source,"capture")');
  assert.equal(h.$('#saveAsNewPageBtn').classList.contains('hidden'),true);await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,1);
  h.$('#editorCloseBtn').fire('click');await adding;
});
test('Save as new page preserves original object and inserts independent edited output immediately after it',async()=>{
  const h=harness();smallDecode(h);const [a,b,c]=['a','b','c'].map(id=>smallPage(h,id));h.state.pages=[a,b,c];const old={...b},before=plain(b.corners),blob=pdf(h);
  const {ed,done}=await edit(h,b);ed.corners=[{x:5,y:4},{x:35,y:4},{x:35,y:28},{x:5,y:28}];ed.filter='gray';ed.rotation=1;
  await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,4);await done;
  const copy=h.state.pages[2];assert.deepEqual(Array.from(h.state.pages,p=>p.id),['a','b',copy.id,'c']);assert.ok(!['a','b','c'].includes(copy.id));
  assert.equal(h.state.pages[1],b);for(const k of Object.keys(old))assert.equal(b[k],old[k]);assert.deepEqual(plain(b.corners),before);
  assert.equal(copy.canvas.width,24);assert.equal(copy.canvas.height,30);assert.notEqual(copy.canvas,b.canvas);assert.notEqual(copy.canvas,ed.source);
  assert.equal(copy.filter,'gray');assert.equal(copy.rotation,1);assert.equal(copy.label,'b.png');assert.equal(copy.confidence,.73);assert.equal(copy.sourceBlob,b.sourceBlob);
  assert.notEqual(copy.corners,ed.corners);assert.notEqual(copy.corners[0],ed.corners[0]);assert.notEqual(copy.corners[0],b.corners[0]);
  ed.corners[0].x=19;assert.equal(copy.corners[0].x,5);assert.equal(b.corners[0].x,0);assert.equal(h.state.lastPdf,null);assert.deepEqual(h.revoked,['blob:existing']);assert.ok(blob);
});
test('Original and copy can be reopened, changed, rotated, deleted and restored independently',async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];let e=await edit(h,a);
  await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,3);await e.done;const copy=h.state.pages[1],originalCanvas=a.canvas;
  e=await edit(h,copy);assert.equal(e.ed.source.width,40);assert.equal(e.ed.source.height,32);e.ed.corners[0].x=3;await h.$('#addPageBtn').fire('click');await e.done;
  assert.equal(a.canvas,originalCanvas);assert.equal(a.corners[0].x,0);assert.equal(copy.corners[0].x,3);const copyCanvas=copy.canvas;
  await pageAction(h,'a','rotate');assert.equal(copy.canvas,copyCanvas);assert.equal(copy.rotation,0);assert.equal(a.rotation,1);
  e=await edit(h,a);e.ed.filter='bw';await h.$('#addPageBtn').fire('click');await e.done;assert.equal(copy.filter,'none');assert.equal(a.filter,'bw');
  for(const target of [copy,a]) { const deleting=pageAction(h,target.id,'delete');h.run('confirmUI.finish(true)');await deleting;assert.ok(!h.state.pages.includes(target));h.$('#toastAction').fire('click');assert.deepEqual(Array.from(h.state.pages),[a,copy,b]); }
});
test('Copy resolves its source position by ID after asynchronous work and preserves pending Undo',async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a'),b=smallPage(h,'b'),c=smallPage(h,'c');h.state.pages=[a,b,c];const undo={page:smallPage(h,'deleted'),index:0};h.state.lastDeleted=undo;
  const e=await edit(h,b);h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const saving=h.$('#saveAsNewPageBtn').fire('click');await tick();
  h.state.pages=[b,a,c];h.run('finishThumb("copy-thumb")');await saving;assert.equal(h.state.pages.length,4);await e.done;
  assert.equal(h.state.pages[0],b);assert.equal(h.state.pages[2],a);assert.equal(h.state.pages[3],c);assert.equal(h.state.lastDeleted,undo);
});
test('Copy does not turn the 30-image import batch limit into a document page limit',async()=>{
  const h=harness();smallDecode(h);h.state.pages=Array.from({length:30},(_,i)=>smallPage(h,'p'+i));const e=await edit(h,h.state.pages[29]);await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,31);await e.done;
});
test('Pending Undo counts toward the canvas budget and releases deleted pages when the toast expires',async()=>{
  const h=harness(), large=page('large');
  large.canvas={width:4096,height:4096};
  h.state.pages=[large];
  let expire;
  const schedule=h.c.setTimeout;
  h.c.setTimeout=(fn,ms)=>ms===5000?(expire=fn,123):schedule(fn,ms);
  const clearing=h.$('#clearAllBtn').click();
  h.run('confirmUI.finish(true)');await clearing;
  assert.equal(h.run('retainedPagePixels()'),4096*4096);
  h.c.extra=smallPage(h,'extra').canvas;
  const image=await h.run('storePageImage(extra)');
  assert.equal(image.canvas,null);
  assert.equal(image.png.blob.type,'image/png');
  assert.equal(h.c.extra.width,0);
  expire();
  assert.equal(h.state.lastDeleted,null);
  assert.equal(h.run('retainedPagePixels()'),0);
  assert.equal(h.$('#toast').classList.contains('show'),false);
  h.$('#toastAction').click();
  assert.equal(h.state.pages.length,0);
});
test('Pages beyond the pixel budget rotate, reopen and export one lossless image at a time',async()=>{
  const h=harness();smallDecode(h);
  const large=page('large');
  large.canvas={width:4096,height:4096};
  h.state.pages=[large];
  const adding=h.run("importFiles([{name:'extra.png'}])");await tick();
  await h.$('#addPageBtn').click();await adding;
  const p=h.state.pages[1], source=p.sourceBlob;
  assert.equal(p.canvas,null);
  assert.equal(p.png.blob.type,'image/png');
  assert.deepEqual([p.png.width,p.png.height],[40,32]);
  await pageAction(h,p.id,'rotate');
  assert.equal(p.rotation,1);
  assert.deepEqual([p.png.width,p.png.height],[32,40]);
  const editor=await edit(h,p);
  assert.equal(editor.ed.sourceBlob,source);
  assert.equal(editor.ed.rotation,1);
  h.$('#editorCloseBtn').click();await editor.done;
  h.state.pages=[p];
  h.run(`canvasFromBlob=async blob=>{
    if(blob!==state.pages[0].png.blob)throw Error('must decode the corrected image');
    const c=document.createElement('canvas');c.width=32;c.height=40;
    globalThis.decoded=c;return c;
  }`);
  await h.run('generatePdf()');
  assert.match(await h.state.lastPdf.blob.text(),/\/Width 32 \/Height 40/);
  assert.equal(h.c.decoded.width,0,'release the temporary decode after export');
  assert.equal(p.canvas,null);
});
test('Cancel during a deferred PNG encode cannot append a page or discard the previous PDF',async()=>{
  const h=harness();smallDecode(h);
  const large=page('large');large.canvas={width:4096,height:4096};
  h.state.pages=[large];const ready=pdf(h);
  h.run(`canvasToBlob=(canvas,type)=>type==='image/png'?
    new Promise(resolve=>globalThis.finishPng=resolve):Promise.resolve(new Blob(['editable']))`);
  const adding=h.run("importFiles([{name:'extra.png'}])");await tick();
  const saving=h.$('#addPageBtn').click();await tick();
  h.$('#editorCloseBtn').click();await adding;
  h.c.finishPng(new Blob(['canceled']));await saving;
  assert.deepEqual(order(h),['large']);
  assert.equal(h.state.lastPdf.blob,ready);
});
test('Copy without a compressed source encodes its own editable source without changing original',async()=>{
  const h=harness(),a=smallPage(h,'a');a.sourceBlob=null;h.state.pages=[a];const e=await edit(h,a);await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,2);await e.done;
  const copy=h.state.pages[1];assert.ok(copy.sourceBlob instanceof Blob);assert.equal(copy.sourceBlob.type,'image/jpeg');assert.equal(a.sourceBlob,null);assert.notEqual(copy.canvas,a.canvas);
});
for(const first of ['saveAsNewPageBtn','addPageBtn'])test(`${first} shares a single-flight latch with both save controls`,async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a');h.state.pages=[a];const e=await edit(h,a);
  h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const saving=h.$('#'+first).fire('click');await tick();
  assert.equal(e.ed.saving,true);assert.equal(h.$('#addPageBtn').disabled,true);assert.equal(h.$('#saveAsNewPageBtn').disabled,true);
  await h.$('#saveAsNewPageBtn').fire('click');await h.$('#addPageBtn').fire('click');h.run('finishThumb("thumb")');await saving;await e.done;
  assert.equal(h.state.pages.length,first==='saveAsNewPageBtn'?2:1);
});
for(const action of ['editorCloseBtn','Escape'])test(`Pending copy canceled with ${action} preserves PDF and cannot close a newer editor`,async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];const blob=pdf(h),e=await edit(h,a);
  h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const saving=h.$('#saveAsNewPageBtn').fire('click');await tick();assert.equal(e.ed.saving,true);
  if(action==='Escape')h.$('#editorDialog').fire('cancel');else h.$('#'+action).fire('click');await e.done;const replacement=await edit(h,b);
  h.run('finishThumb("stale")');await saving;assert.equal(h.state.editor,replacement.ed);assert.equal(h.$('#editorDialog').open,true);assert.deepEqual(Array.from(h.state.pages),[a,b]);assert.equal(h.state.lastPdf.blob,blob);assert.deepEqual(h.revoked,[]);
  h.$('#editorCloseBtn').fire('click');await replacement.done;
});
test('Failed copy retains original and ready PDF, then retry succeeds',async()=>{
  const h=harness(),a=smallPage(h,'a');a.sourceBlob=null;h.state.pages=[a];const original=a.canvas,blob=pdf(h),e=await edit(h,a);
  h.run('canvasToBlob=async()=>{throw Error("encode")}');await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.editor,e.ed);assert.equal(e.ed.saving,false);assert.equal(h.$('#saveAsNewPageBtn').disabled,false);assert.equal(h.$('#addPageBtn').disabled,false);assert.equal(h.$('#editorError').classList.contains('hidden'),false);assert.equal(h.state.lastPdf.blob,blob);assert.equal(a.canvas,original);assert.deepEqual(h.revoked,[]);
  h.run('canvasToBlob=async()=>new Blob(["encoded"],{type:"image/jpeg"})');await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,2);await e.done;assert.equal(a.canvas,original);
});
test('Removing the source during a pending copy prevents insertion',async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];const blob=pdf(h),e=await edit(h,a);
  h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const saving=h.$('#saveAsNewPageBtn').fire('click');await tick();assert.equal(e.ed.saving,true);h.state.pages=[b];h.run('finishThumb("stale")');await saving;await e.done;
  assert.deepEqual(Array.from(h.state.pages),[b]);assert.equal(h.state.lastPdf.blob,blob);assert.deepEqual(h.revoked,[]);
});
for(const [caseName,firstId,lastId,copyId] of [
  ['random ID','a','b',null],
  ['b-prefixed UUID','a','b','b1111111-1111-4111-8111-111111111111'],
  ['ba-prefixed UUID','a','b','baaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
  ['shared ID prefixes','page','page-long','page-longer']
])test(`Generated PDF preserves exact original/copy order (${caseName}) and filename readiness`,async()=>{
  const h=harness();smallDecode(h);if(copyId)h.c.crypto={randomUUID:()=>copyId};
  const a=smallPage(h,firstId),b=smallPage(h,lastId);h.state.pages=[a,b];const e=await edit(h,a);await h.$('#saveAsNewPageBtn').fire('click');assert.equal(h.state.pages.length,3);await e.done;const copy=h.state.pages[1];
  h.run('compressPage=async p=>({blob:new Blob(["page-"+p.id]),width:p.canvas.width,height:p.canvas.height})');await h.run('generatePdf()');const blob=h.state.lastPdf.blob,text=await blob.text();assert.match(text,/\/Count 3/);
  // Compare complete fake image-stream payloads: a UUID starting with b also contains the marker 'page-b'.
  const images=Array.from(text.matchAll(/\/Subtype \/Image[^\n]*\nstream\n([^\n]*)\nendstream/g),match=>match[1]);
  assert.deepEqual(images,['page-'+firstId,'page-'+copy.id,'page-'+lastId]);
  h.$('#filenameInput').value='two-crops';h.$('#filenameInput').fire('input');assert.equal(h.state.lastPdf.blob,blob);assert.equal(h.state.lastPdf.name,'two-crops.pdf');
});

for(const end of ['pointercancel','pointerup'])test(`${end} no-op clears drag state, capture, paint and listeners without altering Undo`,()=>{
  const h=dragHarness(),undo={page:page('deleted'),index:0};h.state.lastDeleted=undo;h.fire('pointerdown',20);h.fire('pointermove',120);if(end==='pointerup')h.fire('pointermove',20);h.fire(end,20);
  assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastDeleted,undo);assert.equal(h.state.drag,null);assert.equal(h.cards[0].capture,null);assert.equal(h.cards[0].style.transform,'');assert.equal(h.cards[0].classList.contains('dragging'),false);assert.ok(h.cards.every(c=>!c.classList.contains('drop-target')));assert.equal(h.frames.size,0);for(const name of ['pointermove','pointerup','pointercancel'])assert.equal(h.cards[0].hasListener(name),false);
});
test('Drop uses final pointer location rather than an earlier painted target',()=>{
  const h=dragHarness();h.fire('pointerdown',20);h.fire('pointermove',120);h.fire('pointerup',20);assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf.blob,h.blob);
});
test('Returning to the edge of the original card cannot snap to a nearby card',()=>{
  const h=dragHarness();h.fire('pointerdown',70);h.fire('pointermove',120);h.fire('pointermove',70);h.fire('pointerup',70);
  assert.deepEqual(order(h),['a','b','c']);assert.equal(h.state.lastPdf.blob,h.blob);assert.deepEqual(h.revoked,[]);
});
test('Copy snapshots crop, filter, rotation and label before async work',async()=>{
  const h=harness();smallDecode(h);const a=smallPage(h,'a');h.state.pages=[a];const e=await edit(h,a);
  e.ed.corners=[{x:4,y:4},{x:36,y:4},{x:36,y:28},{x:4,y:28}];e.ed.filter='gray';e.ed.rotation=1;e.ed.label='first.png';
  h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const saving=h.$('#saveAsNewPageBtn').fire('click');await tick();
  e.ed.corners[0].x=9;e.ed.filter='bw';e.ed.rotation=3;e.ed.label='later.png';h.run('finishThumb("thumb")');await saving;await e.done;
  const copy=h.state.pages[1];assert.equal(copy.corners[0].x,4);assert.equal(copy.filter,'gray');assert.equal(copy.rotation,1);assert.equal(copy.label,'first.png');assert.equal(copy.canvas.width,24);assert.equal(copy.canvas.height,32);assert.equal(a.corners[0].x,0);
});

for (const [language, label, accessible, help] of [
  ['ja', 'EN', '英語に切り替え', '使い方と注意事項'],
  ['en', 'JA', 'Switch to Japanese', 'How to use & notes']
]) test(`Header uses localized target-language controls in ${language}`, () => {
  const h = harness();
  const helpButtons = ['#helpBtn', '#mobileHelpBtn'].map(id => h.$(id));
  helpButtons.forEach(button => { button.dataset.i18nAria = 'help'; });
  const badge = h.element();
  badge.dataset.i18n = 'localOnly';
  h.c.document.querySelectorAll = selector => selector === '[data-i18n-aria]' ? helpButtons : selector === '[data-i18n]' ? [badge] : [];
  const savedPage = page('kept-page');
  h.state.pages = [savedPage];
  const completedPdf = pdf(h);
  h.state.lang = language;
  h.run('applyI18n()');
  for (const id of ['#langBtn', '#mobileLangBtn']) {
    assert.equal(h.$(id).textContent, label);
    assert.equal(h.$(id)['aria-label'], accessible);
    assert.equal(h.$(id).title, accessible);
  }
  for (const button of helpButtons) {
    assert.equal(button['aria-label'], help);
    assert.equal(button.title, help);
  }
  assert.equal(badge.textContent, language === 'ja' ? '完全ローカル処理' : 'Fully local processing');
  assert.equal(h.state.pages[0], savedPage);
  assert.equal(h.state.lastPdf.blob, completedPdf);
});

function bootWithoutRealCamera(h) {
  const timers = [];
  let cameraRequests = 0;
  h.c.navigator.mediaDevices = { getUserMedia() { cameraRequests++; return new Promise(() => {}); } };
  h.c.setTimeout = callback => { timers.push(callback); return timers.length; };
  const startup = html.slice(html.indexOf('\napplyI18n();'), html.indexOf('// APP:END'));
  h.run(startup);
  return { requests: () => cameraRequests, flushTimers() { while (timers.length) timers.shift()(); } };
}

test('Startup, language switching and image import keep the camera off until explicitly requested', async () => {
  const h = harness(), boot = bootWithoutRealCamera(h);
  boot.flushTimers();
  assert.equal(boot.requests(), 0, 'loading the app must not request camera access');
  h.$('#langBtn').fire('click');
  h.$('#mobileLangBtn').fire('click');
  const importing = h.$('#fileInput').fire('change', { target: { files: files(1) } });
  await tick();
  assert.ok(h.state.editor, 'image import remains available with the camera off');
  h.$('#editorCloseBtn').fire('click');
  await importing;
  boot.flushTimers();
  assert.equal(boot.requests(), 0);
  assert.equal(h.state.stream, null);
  assert.equal(h.state.cameraError, null);
});

for (const id of ['#desktopCameraPowerBtn', '#mobileCameraPowerBtn', '#mobileStartCameraBtn']) {
  test(`${id} explicitly starts a camera request from the initial off state`, () => {
    const h = harness(), boot = bootWithoutRealCamera(h);
    boot.flushTimers();
    assert.equal(boot.requests(), 0);
    h.$(id).fire('click');
    assert.equal(boot.requests(), 1, 'the explicit camera action still reaches getUserMedia');
  });
}

// CSS contracts complement native geometry checks; this harness does not perform layout.
const auditCss = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const mobileAuditStart = auditCss.indexOf('@media(max-width:600px)');
const mobileAuditCss = auditCss.slice(mobileAuditStart, auditCss.indexOf('@media(max-width:360px)', mobileAuditStart));
function auditRule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(escaped + '\\s*\\{([^}]+)\\}'));
  assert.ok(match, `Missing scoped rule: ${selector}`);
  return match[1];
}
test('Modal dialogs lock both root and body scrolling only while modal', () => {
  const rule = auditRule(auditCss, 'html:has(dialog:modal),body:has(dialog:modal)');
  assert.match(rule, /overflow\s*:\s*hidden/);
});
test('Mobile camera-off content can grow and keeps ordinary vertical scrolling', () => {
  const rule = auditRule(mobileAuditCss, '.camera-preview-shell.camera-off');
  assert.match(rule, /height\s*:\s*auto/);
  assert.match(rule, /touch-action\s*:\s*pan-y/);
  const empty = auditRule(mobileAuditCss, '.camera-off :is(.camera-empty,.camera-error)');
  assert.match(empty, /position\s*:\s*relative/);
  assert.match(rule, /min-height\s*:\s*calc\(100dvh/);
});
test('Mobile camera-off dock exposes the existing Image action without live-camera controls', () => {
  const rule = auditRule(mobileAuditCss, '.camera-preview-shell.camera-off .camera-bottom');
  assert.match(rule, /opacity\s*:\s*1/);
  assert.match(rule, /pointer-events\s*:\s*auto/);
  assert.match(rule, /position\s*:\s*relative/);
  assert.match(rule, /flex-wrap\s*:\s*wrap/);
  const live = auditRule(mobileAuditCss, '.camera-off :is(#torchBtn,#shutterBtn,#mobileAutoBtn,#switchCameraBtn)');
  assert.match(live, /display\s*:\s*none/);
  const pickers = auditRule(mobileAuditCss, '.camera-off #importRoundBtn, .camera-off #mobileImportFallbackBtn');
  assert.match(pickers, /display\s*:\s*inline-flex/);
  assert.match(pickers, /min-height\s*:\s*44px/);
  assert.match(auditCss, /\.camera-preview-shell\.camera-off \.camera-bottom[^}]*opacity:0/,
    'desktop camera-off dock remains hidden; its separate import control is unchanged');
});
test('Mobile off-state Image button reaches the existing picker without requesting a camera', () => {
  const h=harness(), boot=bootWithoutRealCamera(h); boot.flushTimers();
  let picks=0; h.$('#fileInput').click=()=>{picks++;};
  for(let i=0;i<3;i++) h.$('#importRoundBtn').fire('click');
  assert.equal(picks,3); assert.equal(boot.requests(),0); assert.equal(h.state.stream,null);
});
test('Local-processing badge uses the shared shield artwork and truthful labels', () => {
  assert.match(html, /class="local-badge"><svg[^>]*><path d="M12 3 5 6v5c0 4\.6 2\.8 8 7 10/);
  assert.ok(html.includes('完全ローカル処理')); assert.ok(html.includes('Fully local processing'));
});

// Minimal rendered-card/focus DOM double. Saves still execute real renderPages and editor handlers.
function editorFocusHarness() {
  const h=harness(); smallDecode(h);
  const d=h.c.document, grid=h.$('#pageGrid'), create=d.createElement, query=d.querySelector;
  const focusable=el=>Object.assign(el,{isConnected:true,rendered:true,getClientRects(){return this.rendered?[{}]:[];},focus(options){if(this.isConnected&&this.rendered&&!this.disabled){d.activeElement=this;this.focusOptions=options;}}});
  const disconnect=card=>{card.isConnected=false;for(const button of Object.values(card.actions||{}))button.isConnected=false;};
  Object.defineProperty(grid,'innerHTML',{set(){(grid.children||[]).forEach(disconnect);grid.children=[];},get(){return '';}});
  d.createElement=tag=>{const el=focusable(create(tag));if(tag==='article')el.querySelector=selector=>{const action=selector.match(/^\[data-action="(preview|rotate|delete)"\]$/)?.[1];if(!action||!el.innerHTML.includes('data-action="'+action+'"'))return null;el.actions||={};if(!el.actions[action]){const button=el.actions[action]=focusable(create('button'));button.dataset.action=action;button.card=el;}return el.actions[action];};return el;};
  d.querySelectorAll=selector=>selector==='.page-card'?(grid.children||[]):[];
  d.querySelector=selector=>selector==='dialog:modal'?(['#editorDialog','#confirmDialog','#helpDialog','#importReportDialog'].map(query).find(el=>el.open)||null):query(selector);
  for(const selector of ['#mobileNav button.active','#importBtn','#importRoundBtn'])focusable(query(selector));
  query('#mobileNav button.active').rendered=false;
  const dialog=query('#editorDialog');dialog.close=()=>{dialog.open=false;d.activeElement=d.body;dialog.fire('close');};
  h.run('renderPages=renderRealPages');
  h.action=(id,action)=>(grid.children||[]).find(el=>el.dataset.id===id)?.querySelector('[data-action="'+action+'"]');h.preview=id=>h.action(id,'preview');
  h.render=()=>h.run('renderPages()'); h.doc=d; return h;
}
for(const save of ['addPageBtn','saveAsNewPageBtn'])test(`${save} restores the original page's replacement Preview after real card rerender`,async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];h.render();const old=h.preview('b');old.focus();const e=await edit(h,b);
  await h.$('#'+save).fire('click');await e.done;
  const current=h.preview('b');assert.notEqual(current,old);assert.equal(old.isConnected,false);assert.equal(h.doc.activeElement,current);assert.equal(current.focusOptions.preventScroll,true);
  assert.equal(h.state.pages[1],b);assert.equal(h.state.pages.length,save==='addPageBtn'?2:3);
});
test('Ordinary edited-page Close restores the existing Preview and preserves the PDF',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const opener=h.preview('a');opener.focus();const blob=pdf(h),e=await edit(h,a);
  h.$('#editorCloseBtn').fire('click');await e.done;assert.equal(h.doc.activeElement,opener);assert.equal(h.state.lastPdf.blob,blob);
});
for(const unavailable of ['hidden','removed','disabled','disconnected'])test(`Edited-page ${unavailable} opener falls back to visible active navigation without changing views`,async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.state.mobileView='exportSection';h.render();const e=await edit(h,a);
  const target=h.preview('a');if(unavailable==='hidden')target.rendered=false;if(unavailable==='disabled')target.disabled=true;if(unavailable==='disconnected')target.isConnected=false;if(unavailable==='removed'){h.state.pages=[];h.render();}
  const nav=h.$('#mobileNav button.active');nav.rendered=true;h.$('#editorCloseBtn').fire('click');await e.done;
  assert.equal(h.doc.activeElement,nav);assert.equal(h.state.mobileView,'exportSection');assert.equal(h.state.pages.length,unavailable==='removed'?0:1);assert.equal(nav.focusOptions.preventScroll,true);
});
test('Desktop fallback skips hidden or unsuccessful targets and reaches a visible import action',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const e=await edit(h,a);h.preview('a').rendered=false;
  h.$('#importBtn').focus=()=>{};h.$('#editorCloseBtn').fire('click');await e.done;assert.equal(h.doc.activeElement,h.$('#importRoundBtn'));
});
test('Finishing an edited page does not steal focus from another modal opened during close',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const e=await edit(h,a),other=h.$('#confirmDialog');
  h.$('#editorDialog').close=()=>{h.$('#editorDialog').open=false;other.open=true;h.doc.activeElement=other;};
  h.$('#editorCloseBtn').fire('click');await e.done;assert.equal(h.doc.activeElement,other);
});
test('A stale editor completion cannot restore focus over a newer editor',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];h.render();const first=await edit(h,a);h.$('#editorCloseBtn').fire('click');await first.done;
  const second=await edit(h,b);h.doc.activeElement=h.$('#addPageBtn');h.c.stale=first.ed;h.run('finishEditor("updated",stale)');
  assert.equal(h.state.editor,second.ed);assert.equal(h.doc.activeElement,h.$('#addPageBtn'));assert.equal(h.$('#editorDialog').open,true);h.$('#editorCloseBtn').fire('click');await second.done;
});
test('A newer editor started during close retains focus ownership',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const e=await edit(h,a),newer={mode:'edit',pageId:'newer'};
  h.$('#editorDialog').close=()=>{h.$('#editorDialog').open=false;h.state.editor=newer;h.doc.activeElement=h.$('#addPageBtn');};
  h.run('finishEditor("updated")');await e.done;assert.equal(h.state.editor,newer);assert.equal(h.doc.activeElement,h.$('#addPageBtn'));
});
test('Import editor closure does not apply saved-page focus restoration',async()=>{
  const h=editorFocusHarness();h.c.source=smallPage(h,'a').canvas;const done=h.run('openEditorFromSource(source,"capture")');h.$('#editorCloseBtn').fire('click');await done;assert.equal(h.doc.activeElement,h.doc.body);
});

for(const mobile of [false,true])test(`Delete all focuses a stable ${mobile?'mobile navigation':'desktop import'} control; Undo restores the first page Preview`,async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];h.state.mobileView='pagesSection';h.render();pdf(h);
  const nav=h.$('#mobileNav button.active');nav.rendered=mobile;h.doc.activeElement=h.$('#clearAllBtn');const clearing=h.$('#clearAllBtn').fire('click');h.run('confirmUI.finish(true)');await clearing;
  assert.equal(h.state.pages.length,0);assert.equal(h.doc.activeElement,mobile?nav:h.$('#importBtn'));assert.equal(h.state.mobileView,'pagesSection');assert.equal(h.state.lastPdf,null);
  h.$('#toastAction').fire('click');assert.deepEqual(Array.from(h.state.pages),[a,b]);assert.equal(h.doc.activeElement,h.preview('a'));assert.equal(h.state.lastDeleted,null);assert.equal(h.state.mobileView,'pagesSection');
});
test('Single-page Undo restores that page Preview at its preserved insertion index',()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a];h.state.lastDeleted={page:b,index:1};h.render();h.doc.activeElement=h.$('#toastAction');h.$('#toastAction').fire('click');
  assert.deepEqual(Array.from(h.state.pages),[a,b]);assert.equal(h.doc.activeElement,h.preview('b'));
});
test('Clear cancellation preserves pages, PDF, Undo and current focus',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const blob=pdf(h),undo={page:a,index:0};h.state.lastDeleted=undo;const opener=h.$('#clearAllBtn');h.doc.activeElement=opener;
  const clearing=h.$('#clearAllBtn').fire('click');h.run('confirmUI.finish(false)');await clearing;assert.deepEqual(Array.from(h.state.pages),[a]);assert.equal(h.state.lastPdf.blob,blob);assert.equal(h.state.lastDeleted,undo);assert.equal(h.doc.activeElement,opener);
});
test('Clear and Undo do not steal focus from a newer modal',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const clearing=h.$('#clearAllBtn').fire('click');h.run('confirmUI.finish(true)');const other=h.$('#helpDialog');other.open=true;h.doc.activeElement=other;await clearing;
  assert.equal(h.doc.activeElement,other);h.$('#toastAction').fire('click');assert.equal(h.doc.activeElement,other);assert.deepEqual(Array.from(h.state.pages),[a]);
});
test('Empty Undo is a no-op for focus and page state',()=>{
  const h=editorFocusHarness();const target=h.$('#importBtn');h.doc.activeElement=target;h.$('#toastAction').fire('click');assert.equal(h.doc.activeElement,target);assert.equal(h.state.pages.length,0);
});

test('Rotate restores the same page Rotate control after rerender',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a'),b=smallPage(h,'b');h.state.pages=[a,b];h.render();const old=h.action('b','rotate');old.focus();pdf(h);await pageAction(h,'b','rotate');
  assert.equal(old.isConnected,false);assert.equal(h.doc.activeElement,h.action('b','rotate'));assert.equal(b.rotation,1);assert.equal(h.state.lastPdf,null);assert.deepEqual(Array.from(h.state.pages),[a,b]);
});
for(const index of [0,1,2])test(`Confirmed page Delete at index${index} focuses a surviving neighbor Preview`,async()=>{
  const h=editorFocusHarness();h.state.pages=['a','b','c'].map(id=>smallPage(h,id));h.render();const removed=h.state.pages[index];h.action(removed.id,'delete').focus();const deleting=pageAction(h,removed.id,'delete');h.run('confirmUI.finish(true)');await deleting;
  const neighbor=h.state.pages[Math.min(index,h.state.pages.length-1)];assert.equal(h.doc.activeElement,h.preview(neighbor.id));assert.equal(h.state.lastDeleted.page,removed);assert.equal(h.state.lastDeleted.index,index);
  h.$('#toastAction').fire('click');assert.equal(h.doc.activeElement,h.preview(removed.id));assert.deepEqual(Array.from(h.state.pages,p=>p.id),['a','b','c']);
});
test('Deleting the only page uses visible fallback; cancellation preserves its opener and PDF',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();const opener=h.action('a','delete');opener.focus();const blob=pdf(h);
  let deleting=pageAction(h,'a','delete');h.run('confirmUI.finish(false)');await deleting;assert.equal(h.doc.activeElement,opener);assert.equal(h.state.lastPdf.blob,blob);assert.equal(h.state.pages[0],a);
  deleting=pageAction(h,'a','delete');h.run('confirmUI.finish(true)');await deleting;assert.equal(h.doc.activeElement,h.$('#importBtn'));assert.equal(h.state.pages.length,0);
});
test('Pending Rotate and confirmed Delete cannot steal focus from a newer modal',async()=>{
  const h=editorFocusHarness(),a=smallPage(h,'a');h.state.pages=[a];h.render();h.run('canvasToDataURLThumb=()=>new Promise(resolve=>globalThis.finishThumb=resolve)');const rotating=pageAction(h,'a','rotate');await tick();const help=h.$('#helpDialog');help.open=true;h.doc.activeElement=help;h.run('finishThumb("rotated")');await rotating;assert.equal(h.doc.activeElement,help);
  help.open=false;const deleting=pageAction(h,'a','delete');h.run('confirmUI.finish(true)');help.open=true;h.doc.activeElement=help;await deleting;assert.equal(h.doc.activeElement,help);
});

test('Optional bulk add keeps only the filter and stops at an uncertain original', async () => {
  const h = harness(); smallDecode(h); h.c.input = files(5);
  h.run('globalThis.detectCount=0; detectSourceCorners=source=>{const n=++detectCount;const corners=defaultCorners(source.width,source.height);corners[0].x=n*3;return {corners,confidence:n===3?.42:.94,batchEligible:n!==3}}');
  const result = h.run('importFiles(input)');
  await tick();
  assert.equal(h.state.editor.label, 'page-1.png');
  assert.equal(h.$('#batchAddBtn').classList.contains('hidden'),false);
  h.state.editor.filter = 'gray';
  h.state.editor.rotation = 1;
  h.state.editor.corners[0].x = 12;
  await h.$('#batchAddBtn').fire('click');
  await tick();
  assert.deepEqual(Array.from(h.state.pages,p=>[p.label,p.filter,p.rotation,p.corners[0].x]), [
    ['page-1.png','gray',1,12], ['page-2.png','gray',0,6]
  ]);
  assert.ok(h.state.pages.every(p=>p.sourceBlob instanceof Blob));
  assert.equal(h.state.editor.label,'page-3.png');
  assert.equal(h.state.editor.filter,'gray');
  assert.equal(h.state.editor.view,'corners');
  assert.equal(h.$('#batchReview').classList.contains('hidden'),false);
  await h.$('#addPageBtn').fire('click'); await tick();
  assert.equal(h.state.pages.length,3);
  assert.equal(h.state.editor.label,'page-4.png');
  assert.equal(h.state.editor.filter,'auto');
  h.$('#stopImportBtn').click(); await result;
  assert.equal(h.state.pages.length,3);
  assert.equal(h.state.importQueue,null);
});

test('Stopping bulk add during deferred encoding prevents a late page', async () => {
  const h = harness(); smallDecode(h); h.c.input = files(3);
  h.run('detectSourceCorners=c=>({corners:[{x:2,y:2},{x:38,y:2},{x:38,y:30},{x:2,y:30}],confidence:.96,batchEligible:true}); globalThis.originalThumb=canvasToDataURLThumb;globalThis.thumbCount=0;canvasToDataURLThumb=c=>++thumbCount===1?originalThumb(c):new Promise(r=>globalThis.completeBulkThumb=r)');
  const result = h.run('importFiles(input)'); await tick();
  await h.$('#batchAddBtn').fire('click');
  await tick();
  assert.equal(h.state.pages.length,1);
  assert.equal(h.$('#stopBatchBtn').classList.contains('hidden'),false);
  h.$('#stopBatchBtn').click();
  assert.equal(h.$('#busy').classList.contains('show'),false,'stop is immediate even when encoding is pending');
  const previousQueue=h.state.importQueue;assert.equal(previousQueue,null);
  h.c.replacement=[{name:'replacement.png'}];
  const replacement=h.run('importFiles(replacement)');await tick();
  const current=h.state.editor;
  assert.equal(current.label,'replacement.png');
  h.run('completeBulkThumb("thumb")'); await result;
  assert.equal(h.state.editor,current,'a late result must not close a replacement batch');
  h.$('#stopImportBtn').click();await replacement;
  assert.deepEqual(Array.from(h.state.pages,p=>p.label),['page-1.png']);
  assert.equal(h.$('#busy').classList.contains('show'),false);
  assert.equal(h.state.importQueue,null);
});

test('File sizes use decimal units and a preset still compares the exact original bytes',()=>{
  const h=harness();
  for(const [bytes,text] of [[999,'999 B'],[1000,'1.0 KB'],[500000,'500 KB'],[1000000,'1.00 MB'],[1048576,'1.05 MB']]){
    assert.equal(h.run(`formatBytes(${bytes})`),text);
  }
  h.run("applyPreset('1mb');renderChecks(1048576,selectedSizeLimit())");
  assert.match(h.$('#pdfFacts').textContent,/1\.05 MB · 1 MiB preset/);
  assert.match(h.$('#limitResult').textContent,/Within size limit · 1,048,576 B \/ 1,048,576 B/);
  h.$('#limitSelect').value='custom';h.$('#limitUnit').value='MB';h.$('#limitAmount').value='1';
  h.run('renderChecks(1048576,selectedSizeLimit())');
  assert.match(h.$('#limitResult').textContent,/Above size limit · 1,048,576 B \/ 1,000,000 B/);
});

test('Custom cap uses exact decimal bytes without changing the legacy 1 MiB preset', async () => {
  const h = harness(); h.state.pages = [smallPage(h, 'one')];
  h.run("applyPreset('1mb')");
  assert.equal(h.run('selectedSizeLimit()'),1048576);
  h.$('#limitSelect').value='custom';
  h.$('#limitUnit').value='MB';
  h.$('#limitAmount').value='1';
  assert.equal(h.run('selectedSizeLimit()'),1000000);
  h.$('#limitAmount').value='0.333333';assert.equal(h.run('selectedSizeLimit()'),333333);
  h.$('#limitAmount').value='１．２５';
  assert.equal(h.run('selectedSizeLimit()'),1250000);
  h.$('#limitUnit').value='KB';
  for (const [value,expected] of [['500',500000],['0.001',1],[' 1.25 ',1250],['1,000',1000000],[' 1,25 ',null],['0.0009',null],
    ['-2',null],['0',null],['1e3',null],['1.2.3',null],[' ',null],['9007199254740992',null],['12 MB',null]]) {
    h.$('#limitAmount').value=value;
    assert.equal(h.run('selectedSizeLimit()'),expected,JSON.stringify(value));
  }
  assert.equal(await h.run('generatePdf()'),undefined);
  assert.equal(h.state.lastPdf,null);
  h.$('#limitAmount').value='0.001'; await h.run('generatePdf()');
  assert.equal(h.state.lastPdf.limit,1);
  assert.ok(h.state.lastPdf.blob.size>1);
  assert.match(h.$('#limitResult').textContent,/Above size limit|上限を超え/);
  assert.match(h.$('#limitResult').textContent,/\b1 (?:bytes|B)\b/);
});

test('An export overtaken by a cap change cannot install a stale result', async () => {
  const h = harness();h.state.pages=[smallPage(h,'one')];
  h.run('globalThis.actualBuildPdf=buildPdf; buildPdf=(...a)=>new Promise(r=>globalThis.completePdf=async()=>r(await actualBuildPdf(...a)))');
  const pending=h.run('generatePdf()'); await tick();
  assert.equal(typeof h.c.completePdf,'function');
  h.run("applyPreset('1mb')");
  await h.run('completePdf()');await pending;
  assert.equal(h.state.lastPdf,null);
  assert.equal(h.$('#previewPdfLink').href,undefined);
  assert.equal(h.$('#busy').classList.contains('show'),false);
});

test('A rejected PDF encoder leaves generation controls reusable', async () => {
  const h=harness();h.state.pages=[smallPage(h,'one')];
  h.run('globalThis.actualBuildPdf=buildPdf;buildPdf=async()=>{throw Error("broken encoder")}');
  await h.run('generatePdf()');
  assert.equal(h.state.lastPdf,null);
  assert.equal(h.$('#busy').classList.contains('show'),false);
  h.run('buildPdf=actualBuildPdf');
  await h.run('generatePdf()');
  assert.ok(h.state.lastPdf);
});


test('Manual crop accepts small valid and rejects reversed, overlapping, concave or collinear corners', ()=>{
  const h=harness();
  for(const [q,expected] of [
    [[[0,0],[1000,0],[1000,700],[0,700]],true],
    [[[40,40],[43,40],[44,45],[40,44]],true],
    [[[0,0],[1,0],[1,1],[0,1]],true],
    [[[0,0],[0,0],[1000,700],[0,700]],false],
    [[[800,550],[1000,0],[1000,700],[0,700]],false],
    [[[0,0],[1000,700],[1000,0],[0,700]],false],
    [[[0,0],[0,700],[1000,700],[1000,0]],false],
    [[[0,0],[100,0],[200,0],[0,700]],false],
    [[[0,0],[1000,0],[1000,700],[-1,700]],false],
  ]){
    h.c.quad=q.map(([x,y])=>({x,y}));
    assert.equal(h.run('validCrop(quad,1000,700)'),expected,JSON.stringify(q));
  }
});

test('Invalid edit disables and guards both save paths until corrected, preserving the original PDF and page',async()=>{
  const h=harness();smallDecode(h);const p=smallPage(h,'a');h.state.pages=[p];const existing=pdf(h);
  const {ed,done}=await edit(h,p);
  ed.corners[0]={...ed.corners[1]};h.run('syncEditorUi()');
  assert.equal(ed.view,'corners');
  for(const id of ['#addPageBtn','#saveAsNewPageBtn','#batchAddBtn'])assert.equal(h.$(id).disabled,true,id);
  assert.equal(h.$('#cornerError').classList.contains('hidden'),false);
  await h.run('saveEditorPage()');await h.run('saveEditorPage(true)');
  assert.equal(h.state.pages[0],p);assert.equal(h.state.pages.length,1);assert.equal(h.state.lastPdf.blob,existing);
  h.$('#fullImageBtn').fire('click');h.run('syncEditorUi()');
  assert.equal(h.$('#addPageBtn').disabled,false);
  assert.equal(h.$('#saveAsNewPageBtn').disabled,false);
  assert.equal(h.$('#cornerError').classList.contains('hidden'),true);
  await h.run('saveEditorPage(true)');await done;assert.equal(h.state.pages.length,2);
});

test('Unlimited PDF uses one JPEG per page at the original search quality', async()=>{
  const h=harness();h.state.pages=[smallPage(h,'a'),smallPage(h,'b'),smallPage(h,'c')];
  h.run('globalThis.qualities=[];canvasToBlob=async (c,type,q)=>{qualities.push([type,q,c.width,c.height]);return new Blob(["jpeg"],{type});}');
  await h.run('generatePdf()');
  const calls=plain(h.run('qualities'));
  assert.equal(calls.length,3);
  calls.forEach(call=>assert.deepEqual(call,['image/jpeg',.881875,40,32]));
  assert.match(await h.state.lastPdf.blob.text(),/\/Count 3/);
});
