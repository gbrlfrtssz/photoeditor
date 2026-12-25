# The version anyone can open: no Claude, null that takes long to come, and signed in. Needs /tmp/ph, /tmp/v and /home/claude/ref/{talk,style}.mp4.
import http.server,threading,functools,time,sys,json
from playwright.sync_api import sync_playwright
import ui
PORT=8821;CSP="default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob: 'self'; img-src data: blob: 'self'; media-src data: blob:; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups"
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):s.send_header('Content-Security-Policy',CSP);super().end_headers()
  def log_message(s,*a):pass
class S(http.server.ThreadingHTTPServer):
  def handle_error(s,*a):pass
threading.Thread(target=S(('127.0.0.1',PORT),functools.partial(H,directory='/home/claude/web-app/dist-public')).serve_forever,daemon=True).start()
SLOW="window.claude={use:n=>new Promise(r=>setTimeout(()=>r(null),65000))}"
SIGNED="window.asked=[];window.claude={use:async n=>({sample:{limits:async()=>({images:{}}),json:async p=>{asked.push(p.slice(0,60));return {}}},downloads:{save:async r=>{window.saved=r.filename}}})[n]??null}"
ph=['/tmp/ph/'+f for f in ('coffee.jpg','flower.jpg','rocket.jpg')]
with sync_playwright() as p:
  br=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'])
  def page(mock,w=1440,h=900,**k):
    pg=br.new_context(viewport={'width':w,'height':h},**k).new_page();pg.errs=[]
    pg.on('console',lambda m:pg.errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:pg.errs.append('PAGE '+str(e)[:400]))
    if mock:pg.add_init_script(mock)
    pg.goto(f'http://127.0.0.1:{PORT}/');return pg
  def words(pg):return [x for x in pg.locator('body').inner_text().split('\n') if 'Claude' in x]
  def alert(pg):return pg.locator('[role=alert]:visible').all_inner_texts()
  def idle(pg,s=300):
    pg.wait_for_timeout(300);e=time.time()+s
    while time.time()<e and pg.locator('.busy-bar:visible').count():pg.wait_for_timeout(200)
  def until(pg,js,s=300):
    e=time.time()+s
    while time.time()<e and not pg.evaluate(js):time.sleep(.3)
  for name,w,h,k in(('desk',1440,900,{}),('phone',390,844,{'has_touch':True,'is_mobile':True})):
    if len(sys.argv)>1 and name!=sys.argv[1]:continue
    pg=page(SLOW,w,h,**k);B=lambda n:pg.get_by_role('button',name=n,exact=True);shot=lambda n:pg.screenshot(path=f'/tmp/v/pub-{name}-{n}.png')
    pg.wait_for_timeout(700);shot('start');print(name,'start',words(pg))
    pg.locator('input[type=file][accept*=raf]').first.set_input_files(ph);pg.locator('.head p.name[title="coffee.jpg"]').wait_for(state='attached',timeout=60000);ui.settle(pg);pg.wait_for_timeout(800);shot('photo');print('photo',words(pg),'| AI analysis button',pg.get_by_text('AI analysis').count())
    ui.refs(pg);pg.get_by_label('Search for references').fill('misty lake');pg.keyboard.press('Enter');pg.wait_for_timeout(400);shot('refs');print('refs',words(pg),pg.locator('.layer a.link').all_inner_texts())
    t=time.time();pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/astronaut.jpg');pg.wait_for_timeout(500);idle(pg,60);ui.settle(pg);pg.wait_for_timeout(500);ui.reference(pg);pg.get_by_text('What changed on your photo').wait_for(timeout=60000);print('reference %.0fs'%(time.time()-t),words(pg));shot('ref')
    ui.shut(pg);B('Export').locator('visible=true').click();B('Export JPG').click();pg.locator('[aria-label="Ready to save"]').wait_for(timeout=60000);pg.wait_for_timeout(500);shot('saved');print('save',pg.locator('[aria-label="Ready to save"]').inner_text(),pg.locator('[aria-label="Ready to save"] img').evaluate('e=>e.naturalWidth'));B('Back to editing').click()
    print('Motion off',pg.get_by_role('button',name='Motion',exact=True).first.is_disabled())
    if name=='desk' and pg.get_by_role('button',name='Motion',exact=True).first.is_enabled():
      pg.get_by_role('button',name='Motion',exact=True).first.click();pg.get_by_role('radio',name='Walk forward').wait_for(timeout=200000);until(pg,"!document.querySelector('main:not([hidden]) [role=radio]').disabled");idle(pg);pg.wait_for_timeout(500);print('motion',words(pg),alert(pg));shot('motion')
    print('errors',pg.errs,'width',pg.evaluate('document.documentElement.scrollWidth'))
    pg=page(SLOW,w,h,**k);B=lambda n:pg.get_by_role('button',name=n,exact=True)
    pg.get_by_role('button',name='Video',exact=True).first.click();pg.wait_for_timeout(500);shot('video')
    pg.set_input_files('input[aria-label="Choose photos and clips"]',ph+['/home/claude/ref/talk.mp4']);idle(pg)
    pg.set_input_files('input[aria-label="Choose style videos"]',['/tmp/v/ref.mp4','/home/claude/ref/style.mp4']);idle(pg);pg.get_by_label('Someone talks: write captions').check();shot('reelstart');print('reel start',words(pg),alert(pg))
    t=time.time();B('Make the storyboard').click();idle(pg,400);pg.wait_for_timeout(1000);shot('board');print('storyboard %.0fs'%(time.time()-t),pg.locator('[aria-label^="Scene "]').count(),words(pg),alert(pg))
    B('Make the reel').click();idle(pg);pg.wait_for_timeout(700);shot('reel');print('reel',pg.locator('[data-reel-info]').inner_text(),words(pg),alert(pg),[x.split(', ',1)[1] for x in pg.locator('[aria-label^="Shot "]').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')])
    if name=='desk':
      for n in pg.locator('[role=tab]:visible').all_inner_texts():
        if n in('Photo','Motion','Video'):continue
        pg.get_by_role('tab',name=n,exact=True).locator('visible=true').click();pg.wait_for_timeout(250);print('  tab',n,words(pg));shot('tab-'+n.replace(' ','').lower())
      B('Export').locator('visible=true').click();B('Make the video').click();pg.locator('[aria-label="Ready to save"] video').wait_for(timeout=400000);pg.wait_for_timeout(500);shot('videosaved');print('video shown',pg.locator('[aria-label="Ready to save"] video').evaluate('e=>[e.videoWidth,e.duration]'))
    print('errors',pg.errs,'width',pg.evaluate('document.documentElement.scrollWidth'))
  pg=page(SIGNED);pg.locator('input[type=file][accept*=raf]').first.set_input_files(ph);ui.opened(pg,'coffee.jpg');pg.wait_for_timeout(600);print('signed in: asked by itself',pg.evaluate('asked.length'),'| AI analysis button',pg.get_by_text('AI analysis').count());ui.side(pg,'AI analysis');pg.get_by_role('button',name='Analyse photo').click();pg.wait_for_timeout(500);print('asked',pg.evaluate('asked'))
  ui.shut(pg);pg.get_by_role('button',name='Export',exact=True).locator('visible=true').click();pg.get_by_role('button',name='Export JPG').click();until(pg,'!!window.saved');print('saved',pg.evaluate('saved'),pg.errs)
