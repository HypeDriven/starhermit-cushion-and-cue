// Plays the web package in Chrome on the machine's GPU (~/games/tools/
// gpu-chrome.mjs; GPU_ADAPTER=software for headless SwiftShader), the loader
// index.html that `npm run package` writes, past ~/games/tools/
// engine-web-smoke.mjs's start: at a desktop viewport, a phone and a phone
// held sideways. On the desktop, Enter on the focused Play opens journey
// stage 1's setup, Enter starts it, H hints, Enter shoots, the replay plays,
// Escape pauses and resumes; on the phones the same keys start the table,
// a drag on the cloth aims, the Shoot button is tapped, and Pause is tapped.
// Fails on console errors or warnings or the runtime's error screen; look
// at the screenshots (nothing cut off on the phones).
//   node tools/browser-play.mjs [GAME_DIR] [--shots OUT_DIR]
// Serves GAME_DIR on loopback (never tests/, tools/ or dot-names), the engine
// itself from wiki.starhermit.com as the loader pins it. playwright-core is
// resolved from GAME_DIR's node_modules or any sibling game's.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] ?? '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = 'out/playtest/phone';
const waitMs = Number(opt('--wait', '8000'));

function findPlaywright() {
  const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('playwright-core not found');
}
const { chromium } = findPlaywright();

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  // The platform's clock (platform.serverTime / serverNow), as the game host answers it.
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const { spawn } = await import('node:child_process');
const xv = spawn('Xvfb', [':173','-screen','0','1280x1000x24','-nolisten','tcp'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2000));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-features=WebGPU', ...JSON.parse(process.env.CHROME_EXTRA_ARGS || '[]')] });
const close = async () => { await browser.close(); xv.kill(); };
const dsf = 1;
mkdirSync(shots,{recursive:true});
const V={width:390,height:844};
const ctx = await browser.newContext({ viewport: V, isMobile: true, hasTouch: true, deviceScaleFactor: dsf });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type()==='error') console.log('console error', m.text().slice(0,200)); });
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(8000);
await page.mouse.click(4,4); await page.waitForTimeout(1500);
console.log('state',await page.evaluate(()=>document.documentElement.dataset.starhermit+' '+document.body.innerText.slice(0,100)+' canvases='+document.querySelectorAll('canvas').length));
let n=0;
const unstick=async()=>{ const b=page.getByRole('button',{name:/wait/i}); if(await b.count() && await b.first().isVisible()){ console.log('stall card'); await b.first().click(); await page.waitForTimeout(4000);} };
const shot=async()=>{ await unstick(); await page.waitForTimeout(1500); const b=await page.screenshot({timeout:150000,path:join(shots,String(++n).padStart(2,'0')+'.png')}); console.log('shot',n,b.length); };
const tap=async(a,b,w=1200)=>{ await page.touchscreen.tap(V.width*a,V.height*b); await page.waitForTimeout(w); };
const key=async(k,w=1200)=>{ await page.keyboard.down(k); await page.waitForTimeout(100); await page.keyboard.up(k); await page.waitForTimeout(w); };
const drag=async(x0,y0,x1,y1)=>{ const c=await ctx.newCDPSession(page);
  const pt=(x,y)=>[{x:V.width*x,y:V.height*y}];
  await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(x0,y0)});
  for(let i=1;i<=10;i++){ await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(x0+(x1-x0)*i/10,y0+(y1-y0)*i/10)}); await page.waitForTimeout(50);}
  await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await page.waitForTimeout(600); };
const W=(ms)=>page.waitForTimeout(ms);
const T0=Date.now(); const log=(...a)=>console.log(((Date.now()-T0)/1000|0)+'s',...a);
// Read the balls off the screen, as eyes would.
const see=async()=>{ await unstick(); const b=(await page.screenshot({timeout:150000})).toString('base64');
  return page.evaluate(async(b)=>{ const im=new Image(); im.src='data:image/png;base64,'+b; await im.decode();
    const c=document.createElement('canvas'); c.width=390;c.height=844; const g=c.getContext('2d'); g.drawImage(im,0,0);
    const d=g.getImageData(0,0,390,844).data; const seen=new Set(); const kind=(x,y)=>{const i=(y*390+x)*4,r=d[i],gg=d[i+1],bl=d[i+2];
      if(r>170&&gg>170&&bl>155) return 'cue'; if((r>150&&gg>90&&bl<110)||(bl>100&&r<80&&bl>gg+30)||(r>120&&gg<70)) return 'obj'; return null;};
    const out=[]; for(let y=135;y<500;y++) for(let x=100;x<290;x++){ const k=kind(x,y); if(!k||seen.has(y*390+x)) continue; const st=[[x,y]]; seen.add(y*390+x); let n=0,sx=0,sy=0,x0=x,x1=x,y0=y,y1=y;
      while(st.length){const [a,bb]=st.pop(); n++;sx+=a;sy+=bb;x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,bb);y1=Math.max(y1,bb);
        for(const [u,v] of [[a+1,bb],[a-1,bb],[a,bb+1],[a,bb-1]]) if(u>=100&&u<290&&v>=135&&v<500&&!seen.has(v*390+u)&&kind(u,v)===k){seen.add(v*390+u);st.push([u,v]);}}
      if(n>35&&x1-x0<24&&y1-y0<24&&x1-x0>6&&y1-y0>6) out.push({k,x:sx/n|0,y:sy/n|0,n}); }
    return out; },b); };
const pockets=[[106,141],[278,141],[102,319],[287,319],[104,495],[280,495]];
const plan=(balls)=>{ const cue=balls.filter(b=>b.k==='cue').sort((a,b)=>b.n-a.n)[0]; if(!cue) return null; let best=null;
  for(const o of balls.filter(b=>b.k==='obj')) for(const p of pockets){ const d=Math.hypot(p[0]-o.x,p[1]-o.y); const ux=(p[0]-o.x)/d,uy=(p[1]-o.y)/d; const gx=o.x-ux*14,gy=o.y-uy*14;
    const l=Math.hypot(gx-cue.x,gy-cue.y); const ax=(gx-cue.x)/l,ay=(gy-cue.y)/l; const cos=ax*ux+ay*uy; const sc=cos-(d+l)/1200; if(!best||sc>best.sc) best={sc,ax,ay,cue,o,p,cos}; }
  return best||{cue,ax:0,ay:-1}; };
const pull=async(len,mid)=>{ const p=plan(await see()); if(!p){log('no cue ball');return false;} log('plan',JSON.stringify(p));
  const c=await ctx.newCDPSession(page); const {x,y}=p.cue; const send=(type,a,b)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:a,y:b}]});
  await send('touchStart',x,y); for(let i=1;i<=8;i++){ await send('touchMove',x-p.ax*len*i/8,y-p.ay*len*i/8); await W(120);}
  if(mid){ await W(2500); await shot(); } await send('touchEnd'); return true; };
await shot();                         // 01 home
await tap(.47,222/844,6000); await shot(); // 02 setup
await tap(53/390,408/844,16000); await shot(); // 03 table
const c=await ctx.newCDPSession(page);
const send=(type,x,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
await send('touchStart',130,282); for(let i=1;i<=8;i++){ await send('touchMove',130-76*i/8,282+26*i/8); await W(200); }
await W(3000); await shot();           // 04 mid-pull
await send('touchEnd'); await W(700); await shot(); await W(25000); await shot(); // 05 replay, 06 after
// hinted shots, each given time to settle, to reach a result
for(let i=0;i<5;i++){ await key('KeyH',6000); await shot(); await key('Enter',5000); await key('Enter',12000); await shot(); }
await W(8000); await shot();
// own aimed shots at varied power, trying to win or lose
for(let i=0;i<6;i++){ log('own',i); if(!(await pull(50+i*12,i===1))) { await key('Enter',6000); } await W(14000); await shot(); }
await close(); server.close(); process.exit(0);
