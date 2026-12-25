# The public version as a plain website under /photoeditor/, as GitHub Pages serves it. Needs a build in /tmp/pg/photoeditor, /tmp/ph and /home/claude/ref/talk.mp4.
import http.server,threading,functools,time,os,sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui
from playwright.sync_api import sync_playwright
bad=[]
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(s,*a):pass
  def send_error(s,c,*a,**k):bad.append((c,s.path));super().send_error(c,*a,**k)
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8861),functools.partial(H,directory='/tmp/pg')).serve_forever,daemon=True).start()
with sync_playwright() as p:
  br=p.chromium.launch()
  for w,h,k in((1440,900,{}),(390,844,{'has_touch':True,'is_mobile':True})):
    def page():
      pg=br.new_context(viewport={'width':w,'height':h},accept_downloads=True,**k).new_page();pg.errs=[];pg.on('pageerror',lambda x:pg.errs.append(str(x)[:300]));pg.on('console',lambda m:pg.errs.append(m.text[:300]) if m.type=='error' else None);pg.goto('http://127.0.0.1:8861/photoeditor/');return pg
    def words(pg):return [x for x in pg.locator('body').inner_text().split('\n') if 'Claude' in x]
    def idle(pg):
      pg.wait_for_timeout(300);e=time.time()+300
      while time.time()<e and pg.locator('.busy-bar:visible').count():pg.wait_for_timeout(200)
    def get(pg,name):
      with pg.expect_download(timeout=300000) as d:pg.get_by_role('button',name=name,exact=True).locator('visible=true').click()
      return d.value.suggested_filename,os.path.getsize(d.value.path())
    pg=page();B=lambda n:pg.get_by_role('button',name=n,exact=True).locator('visible=true').first
    B('Photo').wait_for();print(w,'start',words(pg));pg.screenshot(path=f'/tmp/v/g{w}.png')
    pg.locator('input[type=file][accept*=raf]').first.set_input_files(['/tmp/ph/coffee.jpg','/tmp/ph/flower.jpg']);pg.locator('.head p.name[title="coffee.jpg"]').wait_for(state='attached');ui.settle(pg);pg.wait_for_timeout(600)
    ui.refs(pg);pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/astronaut.jpg');pg.wait_for_timeout(500);idle(pg);ui.settle(pg);ui.reference(pg);pg.get_by_text('What changed on your photo').wait_for(timeout=60000);print('reference',words(pg));ui.shut(pg)
    B('Export').click();print('photo',get(pg,'Export JPG'))
    pg.get_by_label('All 2 photos, in a ZIP').check();print('zip',get(pg,'Export JPG'),pg.errs)
    pg=page();B('Video').click();pg.set_input_files('input[aria-label="Choose photos and clips"]',['/tmp/ph/rocket.jpg','/home/claude/ref/talk.mp4']);idle(pg);pg.get_by_label('Someone talks: write captions').check();B('Make the storyboard').click();idle(pg);pg.wait_for_timeout(800);B('Make the reel').click();idle(pg);pg.wait_for_timeout(600)
    print('reel',pg.locator('[data-reel-info]').inner_text(),pg.locator('[role=alert]:visible').all_inner_texts(),words(pg));ui.shut(pg)
    if w>800:B('Export').click();print('video',get(pg,'Make the video'))
    print('errors',pg.errs,'missing files',bad,'width',pg.evaluate('document.documentElement.scrollWidth'))
