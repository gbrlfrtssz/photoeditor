# RAF developing in the browser. Usage: python3 tests/raw.py [csp] [file.RAF] ; csp = wasm (default), nowasm, cors
import http.server,threading,functools,sys,time,io,os
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
Image.MAX_IMAGE_PIXELS=None
MODE=sys.argv[1] if len(sys.argv)>1 else 'wasm';RAF=sys.argv[2] if len(sys.argv)>2 else '/home/claude/raw/xt4.RAF';TAG=os.path.basename(RAF).split('.')[0]
SC="'self' 'unsafe-inline' blob:"+('' if MODE=='nowasm' else " 'wasm-unsafe-eval'")
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):
    s.send_header('Content-Security-Policy',f"default-src 'none'; script-src {SC}; worker-src blob: 'self'; img-src data: blob: 'self'; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups")
    if MODE=='cors':s.send_header('Access-Control-Allow-Origin','*')
    super().end_headers()
  def log_message(s,*a):seen.append(s.path)
seen=[]
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8801),functools.partial(H,directory='/home/claude/web-app/dist')).serve_forever,daemon=True).start()
MOCK='''window.claude={use:async n=>({sample:{limits:async()=>({images:{},webSearch:true}),json:async()=>({main_subject:'x',environment:'x',category:'x',composition:'c',lighting:'x',colour_palette:'x',colour_temperature:'x',contrast:'x',dynamic_range:'x',shadows_and_highlights:'x',mood:'x',strengths:['a'],editing_opportunities:[{change:'a',why:'b'}],search_queries:['a']})},
 downloads:{save:async r=>{window.saved=r}}}[n]??null)}'''
def rss():
  t=0
  for p in os.listdir('/proc'):
    try:
      if p.isdigit() and b'--type=renderer' in open(f'/proc/{p}/cmdline','rb').read() and int(p) in kids():t=max(t,int([l for l in open(f'/proc/{p}/status') if l.startswith('VmRSS')][0].split()[1])//1024)
    except Exception:pass
  return t
def kids():
  par={}
  for p in os.listdir('/proc'):
    if p.isdigit():
      try:par[int(p)]=int(open(f'/proc/{p}/stat').read().rsplit(')',1)[1].split()[1])
      except Exception:pass
  s={os.getpid()}
  while True:
    n={k for k,v in par.items() if v in s}-s
    if not n:return s
    s|=n
peak=[0]
def watch():
  while True:peak[0]=max(peak[0],rss());time.sleep(.25)
with sync_playwright() as p:
  br=p.chromium.launch();pg=br.new_context(viewport={'width':1440,'height':900}).new_page();errs=[]
  threading.Thread(target=watch,daemon=True).start()
  pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8801/');t=time.time()
  pg.set_input_files('input[type=file]',RAF)
  pg.get_by_role('tab',name='Adjust').wait_for();print('JPEG on screen after %.1f s'%(time.time()-t));pg.screenshot(path=f'/tmp/raw_{TAG}_1.png')
  st=pg.locator('p[role=status]').first
  if MODE=='nowasm':
    pg.get_by_text('could not be developed').wait_for(timeout=60000);print('message:',st.inner_text());pg.screenshot(path='/tmp/raw_nowasm.png');print(errs);sys.exit()
  pg.get_by_role('button',name='RAW',exact=True).wait_for(timeout=180000);print('RAW on screen after %.1f s'%(time.time()-t),'renderer peak MB',peak[0])
  def shot(sel='Edited'):
    pg.wait_for_timeout(1800);b=pg.evaluate("async a=>{const r=await fetch(document.querySelector('img[alt=\"'+a+'\"]').src);return Array.from(new Uint8Array(await r.arrayBuffer()))}",sel);return Image.open(io.BytesIO(bytes(b))).convert('RGB')
  pg.get_by_role('button',name='Edited',exact=True).click();a=shot();a.save(f'/tmp/raw_{TAG}_raw.png')
  pg.screenshot(path=f'/tmp/raw_{TAG}_2.png')
  pg.get_by_role('button',name='Camera JPEG').click();j=shot();j.save(f'/tmp/raw_{TAG}_cam.png');pg.get_by_role('button',name='RAW',exact=True).click()
  x,y=(np.asarray(i.resize((600,400))).astype(float) for i in(a,j));print('median',np.median(x,(0,1)),np.median(y,(0,1)),'mean diff',np.abs(x-y).mean().round(1),a.size,j.size)
  pg.get_by_role('tab',name='Adjust').click()
  def setv(n,v):
    s=pg.get_by_role('slider',name=n,exact=True).first;s.evaluate("(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))}",str(v))
  out={}
  for src in('RAW','Camera JPEG'):
    pg.get_by_role('button',name=src,exact=True).click()
    for n,v in(('Exposure',-2),('Highlights',-100),('Shadows',100)):
      setv(n,v);t=time.time();out[src,n]=shot();out[src,n].save(f'/tmp/raw_{TAG}_{src[:3]}_{n}.png');setv(n,0)
  if len(sys.argv)>3: # colour check: the app's own version of the film the camera used
    pg.get_by_role('button',name='RAW',exact=True).click();pg.get_by_role('button',name='Film recipes').click();pg.locator('#find-recipe').fill(sys.argv[3]);pg.locator('main section').last.get_by_role('button',name=sys.argv[3]).first.click();pg.get_by_role('button',name='See it on the photo').click()
    k=shot();k.save(f'/tmp/raw_{TAG}_film.png');z=np.asarray(k.resize((600,400))).astype(float);print('with film',sys.argv[3],'mean diff',np.abs(z-y).mean().round(1),'median',np.median(z,(0,1)));pg.get_by_role('tab',name='Adjust').click()
  pg.get_by_role('button',name='RAW',exact=True).click();setv('Highlights',-40);pg.wait_for_timeout(800)
  pg.get_by_role('button',name='Export',exact=True).click();peak[0]=0;t=time.time();pg.get_by_role('button',name='Export JPG').click();pg.get_by_text('Saved ').wait_for(timeout=120000)
  import base64
  d=base64.b64decode(pg.evaluate("async()=>{const b=await saved.data.arrayBuffer(),u=new Uint8Array(b);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}"));open(f'/tmp/raw_{TAG}_out.jpg','wb').write(d)
  o=Image.open(io.BytesIO(d));e=o.getexif();s=e.get_ifd(0x8769);print('export %.1f s'%(time.time()-t),pg.evaluate('saved.filename'),o.size,e.get(0x110),'orient',e.get(0x112),'exif size',s.get(0xa002),s.get(0xa003),'iso',s.get(0x8827),'MB',round(len(d)/1e6,1),'peak MB',peak[0])
  print('files asked for',[q for q in seen if 'libraw' in q],errs)
