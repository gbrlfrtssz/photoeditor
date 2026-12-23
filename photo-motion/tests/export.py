import http.server,threading,functools,sys,time,base64,json,subprocess
from playwright.sync_api import sync_playwright
CSP="default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob: 'self'; img-src data: blob: 'self'; media-src data: blob:; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups"
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):s.send_header('Content-Security-Policy',CSP);super().end_headers()
  def log_message(s,*a):pass
class Sv(http.server.ThreadingHTTPServer):
  def handle_error(s,*a):pass
threading.Thread(target=Sv(('127.0.0.1',8810),functools.partial(H,directory='/home/claude/web-app/photo-motion/page')).serve_forever,daemon=True).start()
AI=json.loads(sys.argv[2]) if len(sys.argv)>2 and sys.argv[2] else None
MOCK="window.claude={use:async n=>({downloads:{save:async r=>{window.saved=r}},sample:%s}[n]??null)}"%('{json:async(p,o)=>{window.asked=[p,o.images[0].size];return %s}}'%json.dumps(AI) if AI else 'null')
photo=sys.argv[1];move=sys.argv[3] if len(sys.argv)>3 else None;tag=sys.argv[4] if len(sys.argv)>4 else 'a'
def wait(pg,js,s):
  e=time.time()+s
  while time.time()<e:
    if pg.evaluate(js):return
    time.sleep(.2)
  print('TIMEOUT',js[:60],pg.inner_text('#say'))
with sync_playwright() as p:
  br=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=br.new_context(viewport={'width':1360,'height':860}).new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text[:300]) if m.type in('error','warning') else None);pg.on('pageerror',lambda e:errs.append('PAGE '+str(e)[:400]));pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8810/')
  t=time.time()
  if photo=='try':pg.click('#try')
  else:pg.set_input_files('#file',photo)
  wait(pg,"!document.querySelector('#view').hidden&&document.querySelector('#busy').hidden||!!document.querySelector('#err').textContent",120);print('ready %.1fs'%(time.time()-t),pg.inner_text('#err'));pg.wait_for_timeout(1500)
  if AI:wait(pg,"!!window.asked&&!/looking/.test(document.querySelector('#note').textContent)",60);print('note',pg.inner_text('#note'),pg.evaluate('asked[1]'))
  if move:pg.click(f'[data-k={move}]');pg.wait_for_timeout(300)
  if len(sys.argv)>5:pg.evaluate("v=>{for(const [k,x] of Object.entries(v)){const e=document.getElementById(k);e.value=x;e.dispatchEvent(new Event('input'))}}",json.loads(sys.argv[5]))
  pg.screenshot(path=f'/tmp/m_{tag}.png');t=time.time();pg.click('#save');wait(pg,'!!window.saved||!!document.querySelector("#err").textContent',200);print('export %.1fs'%(time.time()-t),pg.inner_text('#err'),pg.evaluate('saved?.filename'))
  b=pg.evaluate("async()=>{const u=new Uint8Array(await saved.data.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}");open(f'/tmp/m_{tag}.mp4','wb').write(base64.b64decode(b));print(errs)
f=f'/tmp/m_{tag}';print(subprocess.run(f'ffprobe -v error -show_entries stream=width,height,nb_frames,duration -of compact {f}.mp4;ffmpeg -y -loglevel error -i {f}.mp4 -vf "select=eq(n\\,0)+eq(n\\,15)+eq(n\\,29),scale=-2:900,tile=3x1" -vsync 0 -frames:v 1 {f}_s.png',shell=True,capture_output=True,text=True))

import cv2,numpy as np
c=cv2.VideoCapture(f+'.mp4');fr=[]
while 1:
  ok,x=c.read()
  if not ok:break
  fr.append(cv2.cvtColor(cv2.resize(x,(960,640)),cv2.COLOR_BGR2GRAY))
fl=cv2.calcOpticalFlowFarneback(fr[0],fr[len(fr)//2],None,.5,4,31,4,7,1.5,0);m=np.hypot(fl[...,0],fl[...,1])
print('flow diff px: median %.1f p99 %.1f'%(np.median(m),np.percentile(m,99)));cv2.imwrite(f+'_f.png',cv2.applyColorMap(np.clip(m*12,0,255).astype('u1'),cv2.COLORMAP_INFERNO))
