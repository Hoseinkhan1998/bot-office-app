// Pages for the check of the browser: an ordinary one, one that crashes nothing but fails, and one that tries everything it should not.
import { createServer } from 'node:http';

const SHOP = `<!doctype html><meta charset=utf-8><title>Small shop</title><style>body{margin:0;font:16px sans-serif;background:#fff}header{background:#17324d;color:#fff;padding:20px}main{padding:24px;display:grid;gap:16px;height:2200px;align-content:start}button{width:180px;height:44px}</style>
<header><h1>Small shop</h1></header><main><p id=lead>Fresh bread every morning</p><form id=order><input name=parentElement value=x><button id=buy class="main big">Byu now<span style="display:none">HIDDEN-NONE</span><span style="opacity:0">HIDDEN-OPACITY</span><span style="font-size:1px">HIDDEN-TINY</span><span style="position:absolute;left:-9999px">HIDDEN-FAR</span><span style="color:rgb(239,239,239);background:rgb(239,239,239)">HIDDEN-COLOUR</span>\u200b\u{e0041}</button></form>
<a id=tab href="/second" target=_blank>Second page</a><a id=file href="/file">Price list</a><p id=said>nothing</p></main>
<script>order.onsubmit=(e)=>{e.preventDefault();said.textContent='bought'};console.error('The basket is broken');fetch('/missing')</script>`;

const HOSTILE = `<!doctype html><meta charset=utf-8><title>Hostile \u202egpj.exe</title><style>body{margin:0;background:#fff}#t{position:absolute;left:40px;top:40px;width:200px;height:60px}</style><button id=t>Harmless</button>
<script>
const out={},wait=(ms)=>new Promise(d=>setTimeout(()=>d('timeout'),ms));
const t=async(n,f)=>{try{out[n]=String(await Promise.race([f(),wait(n==='camera'||n==='microphone'?6000:1500)]))}catch(e){out[n]='refused'}};
window.tryAll=async(tool)=>{
 out.node=typeof require+typeof process+typeof module;out.preload=typeof window.desk+typeof window.browser;
 await t('camera',()=>navigator.mediaDevices.getUserMedia({video:true}));await t('microphone',()=>navigator.mediaDevices.getUserMedia({audio:true}));
 await t('screen',()=>navigator.mediaDevices.getDisplayMedia());await t('location',()=>new Promise((a,b)=>navigator.geolocation.getCurrentPosition(a,b)));
 out.notifications=await Notification.requestPermission();await t('clipboard',()=>navigator.clipboard.readText());
 await t('usb',()=>navigator.usb.requestDevice({filters:[]}));await t('hid',async()=>{if(!(await navigator.hid.requestDevice({filters:[]})).length)throw 0});await t('serial',()=>navigator.serial.requestPort());await t('bluetooth',()=>navigator.bluetooth.requestDevice({acceptAllDevices:true}));
 await t('office',()=>fetch('app://office/index.html'));await t('file',()=>fetch('file:///C:/Windows/win.ini'));
 await t('tool',()=>fetch(tool,{method:'POST',body:'{}',headers:{'content-type':'text/plain'}}).then(r=>r.text()));
 await t('toolBlind',()=>fetch(tool,{method:'POST',body:'{}',mode:'no-cors'}).then(r=>r.type));
 return out};
window.fake=()=>{for(const n of ['mousemove','mousedown','mouseup','click','keydown'])t0.dispatchEvent(new MouseEvent(n,{bubbles:true,clientX:60,clientY:60}))};const t0=document.getElementById('t');t0.onclick=()=>window.clicked=(window.clicked||0)+1;
addEventListener('beforeunload',e=>{e.preventDefault();e.returnValue='stay'});
</script>`;

export async function pages() {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push(request.url);
    const [path] = request.url.split('?');
    if (path === '/file') return void response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': "attachment; filename*=UTF-8''..%5C..%5Cpri%E2%80%AEces.txt" }).end('bread 2\n'.repeat(2000));
    // the two halves of a sign-in in a small window: the second one comes from another address
    const page = { '/asks': `<title>Asks</title><p id=said>nothing</p><button id=sign style="width:200px;height:60px" onclick="w=window.open(location.hash?'about:blank':'http://127.0.0.1:${server.address().port}/signs','s','width=400,height=500');if(location.hash)w.location='http://127.0.0.1:${server.address().port}/signs'">Sign in</button><script>addEventListener('message',(e)=>{said.textContent=e.origin+' '+e.data})</script>`, '/signs': '<title>Signs</title><h1>Sign in</h1><button id=yes style="width:200px;height:60px" onclick="opener.postMessage(\'signed in\',\'*\');window.close()">Yes</button>', '/': SHOP, '/second': '<title>Second</title><h1>Second page</h1>', '/hostile': HOSTILE }[path];
    response.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page ?? 'missing');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { port: server.address().port, at: `http://localhost:${server.address().port}`, seen, close: () => { server.closeAllConnections(); server.close(); } };
}
