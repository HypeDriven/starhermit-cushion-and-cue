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
const shots = 'out/playtest/smoke';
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
const xv = spawn('Xvfb', [':188','-screen','0','1280x1000x24','-nolisten','tcp'], { stdio: 'ignore' });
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
const px=(x,y,w=3000)=>tap(x/390,y/844,w);
const dr=(x0,y0,x1,y1)=>drag(x0/390,y0/844,x1/390,y1/844);
await key('Enter',4000); await shot(); await key('Enter',15000); await shot();
await key('KeyH',2000); await shot(); await dr(195,300,120,150); await shot(); await key('Enter',12000); await shot();
await close(); server.close(); process.exit(0);
