import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] ?? '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = 'out/playtest/desktop';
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
const xv = spawn('Xvfb', [':197','-screen','0','1600x1100x24','-nolisten','tcp'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2000));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, env: { ...process.env, DISPLAY: ':197' },
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-features=WebGPU'] });
mkdirSync(shots,{recursive:true});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type()==='error') console.log('console error', m.text().slice(0,200)); });
const PH='1', CARD=[720,597];
const t0=Date.now(); const el=()=>Math.round((Date.now()-t0)/1000);
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running','error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(8000);
let n=0;
const unstick=async()=>{ const b=page.getByRole('button',{name:/wait/i}); if(await b.count() && await b.first().isVisible()){ console.log('stall card'); await b.first().click(); await page.waitForTimeout(4000);} };
const shot=async(l='')=>{ await unstick(); await page.waitForTimeout(800); await page.screenshot({timeout:150000,path:join(shots,String(++n).padStart(2,'0')+'.png')}); console.log('shot',n,l,el()); };
const key=async(k,w=900)=>{ await page.keyboard.down(k); await page.waitForTimeout(120); await page.keyboard.up(k); await page.waitForTimeout(w); };
const click=async(x,y,w=3000)=>{ await page.mouse.move(x,y); await page.waitForTimeout(250); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(w); };
const drag=async(x0,y0,x1,y1)=>{ await page.mouse.move(x0,y0); await page.mouse.down(); for(let i=1;i<=5;i++){ await page.mouse.move(x0+(x1-x0)*i/5,y0+(y1-y0)*i/5); await page.waitForTimeout(100);} await page.mouse.up(); await page.waitForTimeout(800); };
const done=async()=>{ await browser.close(); xv.kill(); server.close(); process.exit(0); };
const hold=async(x,y,w=4000)=>{ await page.mouse.move(x,y); await page.waitForTimeout(1200); await page.mouse.down(); await page.waitForTimeout(1200); await page.mouse.up(); await page.waitForTimeout(w); };
const press=async(k,w=3000)=>{ await page.keyboard.down(k); await page.waitForTimeout(600); await page.keyboard.up(k); await page.waitForTimeout(w); };
const home=async()=>{ await page.reload({waitUntil:'load'}); await page.waitForFunction(()=>document.documentElement.dataset.starhermit==='running',null,{timeout:90000}); await page.waitForTimeout(5000); };
const sect=async(name,f)=>{ try{ await f(); }catch(e){ console.log(name,'failed',e.message.slice(0,200)); } };
const ready=async()=>{ await page.waitForFunction(()=>document.documentElement.dataset.starhermit==='running',null,{timeout:90000}); await page.waitForTimeout(4000); };
const reload=async()=>{ await page.goto(url,{timeout:90000}); await ready(); };
const start=async()=>{ await hold(327,356,9000); };
// win stage 1 with hints, then a Shark match
await press('Enter',5000); await start();
for(let i=0;i<5 && el()<300;i++){ await press('KeyH',1500); if(i==0) await shot('hint'); await press('Enter',1500); await press('KeyK',3000); await shot('h'+i); }
await sect('shark',async()=>{ await reload(); await shot('home-after'); await hold(460,493,4000); await hold(720,573,4000); await start(); await shot('shark');
  for(let i=0;i<8 && el()<500;i++){ await press('KeyH',1000); await press('Enter',1500); await press('KeyK',4000); await shot('sk'+i); } });
await done();
