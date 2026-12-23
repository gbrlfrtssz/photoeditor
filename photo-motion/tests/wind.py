src=open('export.py').read();exec(src[:src.index("AI=json")])
import cv2,numpy as np
AI={"move":"still","distance":30,"walk":0,"wind":45,"things":[{"x":26,"y":19,"w":45,"h":66},{"x":44,"y":86,"w":26,"h":14}],"why":"ok"}
MOCK="window.T=null;const pn=performance.now.bind(performance);performance.now=()=>window.T??pn();window.claude={use:async n=>({sample:{json:async()=>(window.asked=1,%s)}}[n]??null)}"%json.dumps(AI)
exec(src[src.index("def wait"):src.index("with sync")])
with sync_playwright() as p:
  br=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=br.new_context(viewport={'width':980,'height':520}).new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:300]));pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8810/')
  def grab(t):
    s=pg.evaluate("t=>new Promise(r=>{window.T=t;requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(document.querySelector('#view').toDataURL('image/png')))))})",t);return cv2.imdecode(np.frombuffer(base64.b64decode(s.split(',')[1]),'u1'),1)
  def ready():wait(pg,"document.querySelector('#busy').hidden&&!document.querySelector('#view').hidden",90)
  pg.click('#try');ready();wait(pg,"!!window.asked&&document.querySelector('#note').textContent=='ok'",60)
  t0=pg.evaluate("performance.now()");pg.evaluate("T=performance.now()");pg.click('[data-k=still]');fr=[grab(pg.evaluate("T") if i==0 else t0+3000*20+i*150) for i in range(14)][1:]
  g=[cv2.cvtColor(x,cv2.COLOR_BGR2GRAY) for x in fr];h,w=g[0].shape;print('size',w,h)
  mx=[];jump=[]
  F=lambda a,b:cv2.calcOpticalFlowFarneback(a,b,None,.5,4,21,4,7,1.5,0)
  for i in range(1,len(g)):
    f=F(g[0],g[i]);r=lambda x0,x1,y0,y1:f[int(y0*h):int(y1*h),int(x0*w):int(x1*w)].reshape(-1,2).mean(0).round(1).tolist()
    print(i,'flower',r(.38,.58,.3,.65),'leaf (not chosen)',r(.05,.2,.3,.5))
  cv2.imwrite('/tmp/w.png',np.hstack([fr[0],fr[5],fr[10]]))
  # brush: paint, crop, depth view, and focus click
  pg.evaluate("T=null");pg.click('#clear');pg.click('#brush');b=pg.locator('#view').bounding_box();pg.mouse.move(b['x']+60,b['y']+100);pg.mouse.down();pg.mouse.move(b['x']+110,b['y']+150,steps=4);pg.mouse.up();pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/w1.png');pg.click('#brush')
  pg.click('#shape button:nth-child(3)');pg.wait_for_timeout(800);b=pg.locator('#view').bounding_box();pg.mouse.move(b['x']+80,b['y']+100);pg.mouse.down();pg.mouse.move(b['x']+20,b['y']+100,steps=4);pg.mouse.up();pg.locator('#showDepth').check();pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/w2.png')
  pg.locator('#showDepth').uncheck();pg.set_viewport_size({'width':390,'height':800});pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/w3.png');print('phone',pg.evaluate('document.documentElement.scrollWidth'),errs)
