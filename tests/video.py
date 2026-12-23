# The reel workspace: open files, beat finding, Claude's plan, undo, export. Needs /tmp/v (clip, tracks) and /tmp/ph (photos).
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
import http.server,threading,functools,sys,time,base64,subprocess,json,os
from playwright.sync_api import sync_playwright
import numpy as np
PORT=8805;CSP="default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob: 'self'; img-src data: blob: 'self'; media-src data: blob:; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups"
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):s.send_header('Content-Security-Policy',CSP);super().end_headers()
  def log_message(s,*a):pass
class S(http.server.ThreadingHTTPServer):
  def handle_error(s,*a):pass
threading.Thread(target=S(('127.0.0.1',PORT),functools.partial(H,directory='/home/claude/web-app/dist')).serve_forever,daemon=True).start()
PLAN={"shots":[{"n":1,"seconds":2.30,"motion":"in","enter":"cut","fit":"fill","x":30,"y":50,"zoom":1},{"n":2,"seconds":1.15,"motion":"left","enter":"whip","fit":"fill","x":60,"y":40},{"n":3,"seconds":0.57,"enter":"flash","fit":"print"},{"n":4,"seconds":0.57,"enter":"zoom","fit":"blur"},{"n":7,"seconds":2.30,"enter":"shutter"},{"n":5,"seconds":2.30,"enter":"fade","motion":"out"},{"n":99,"seconds":1.15},{"n":6,"seconds":1.72}],
 "words":[{"text":"This is me","shot":0,"shots":1,"style":"serif","anim":"beat","place":"middle"},{"text":"and the photos I took in Japan","shot":1,"shots":4,"style":"serif","anim":"beat","place":"bottom"},{"text":"overlap","shot":2,"shots":1}],
 "scenes":[{"prompt":"Walking through a narrow Kyoto alley at dusk, lanterns lit.","seconds":4,"before":0}],"caption":"Two weeks in Japan.","tags":["#japan","street photography"],"music":"Slow house.","why":"Opens on the strongest frame."}
MOCK='''window.asked=[];window.plans=null;window.claude={use:async n=>({sample:{limits:async()=>({images:{}}),json:async(p,o)=>{asked.push([p,o.images.map(i=>i.size)]);if(p.includes('You edit short')){window.sheet=o.images[0];const r=%s;return window.tweak?window.tweak(r):r}if(p.includes('reference reel, shot by shot')){window.refsheet=o.images[0];return {summary:'Abre com uma frase e acelera.',texts:true,words:'One short line.',style:'bold',anim:'rise',place:'top',fit:'fill'}}if(p.includes('honest feedback')){window.reelsheet=o.images[0];return {good:'Abre bem.',tips:[{title:'Corte a foto 3',text:'Ela repete a 2.'},{title:'Texto maior',text:'No shot 2 some no fundo.'}]}}return {main_subject:'x',lighting:'x',search_queries:['a']}}},downloads:{save:async r=>{window.saved=r}}}[n]??null)}'''%json.dumps(PLAN)
ph=['/tmp/ph/'+f for f in sorted(os.listdir('/tmp/ph')) if f.endswith('.jpg')][:4]+['/tmp/raw_xt4_out.jpg','/tmp/DSCF1234.jpg']
with sync_playwright() as p:
  br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']);pg=br.new_context(viewport={'width':1440,'height':900}).new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append('PAGE '+str(e)[:400]))
  pg.add_init_script(MOCK);pg.goto(f'http://127.0.0.1:{PORT}/');B=lambda n,**k:pg.get_by_role('button',name=n,exact=True,**k)
  blob=lambda js:base64.b64decode(pg.evaluate("async()=>{const u=new Uint8Array(await ("+js+").arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}"))
  idle=lambda:(pg.wait_for_timeout(150),pg.locator('main:not([hidden]) .busy-bar').first.wait_for(state='detached',timeout=120000))
  B('Video').click();pg.wait_for_timeout(500);pg.screenshot(path='/tmp/v/0.png')
  pg.set_input_files('input[aria-label="Choose photos and clips"]',ph+['/tmp/v/walk.mp4']);idle();pg.wait_for_timeout(500)
  print('files waiting',pg.locator('[aria-label="Your files"] li').count());B('Quick cut').click();idle();pg.wait_for_timeout(400);print('shots',pg.locator('[aria-label^="Shot "]').count());pg.screenshot(path='/tmp/v/1.png')
  # beats
  for n in 'abc':
    pg.get_by_role('tab',name='Sound').click();pg.set_input_files('input[aria-label="Choose a music file"]',f'/tmp/v/{n}.mp3');t=time.time();idle();print(n,pg.get_by_text('beats a minute').first.inner_text(),'true',round(60/np.diff(np.load(f'/tmp/v/{n}.npy')).mean(),1),'start',pg.get_by_role('slider',name='Start at beat').input_value(),'%.1fs'%(time.time()-t))
  pg.set_input_files('input[aria-label="Choose a music file"]','/tmp/v/a.mp3');idle();pg.screenshot(path='/tmp/v/2.png')
  pg.get_by_role('tab',name='Create').click();pg.locator('#reel-technique').click();pg.keyboard.type('1 segundo por foto, sem flash');pg.get_by_role('button',name='Idea').click();pg.locator('#reel-idea').click();pg.keyboard.type('calmo, noite de chuva');pg.get_by_role('button',name='Technique').click();print('box keeps',repr(pg.locator('#reel-technique').input_value()));B('15 s').click();B('Make a new storyboard').click();idle();pg.locator('[aria-label="Scene 1"]').wait_for();B('Make the reel').click();idle();pg.wait_for_timeout(600)
  print('sent',pg.evaluate("(p=>[p.includes('1 segundo por foto'),p.includes('noite de chuva')])(asked.at(-1)[0])"))
  open('/tmp/v/sheet.jpg','wb').write(blob('sheet'));print('header',pg.locator('[data-reel-info]').inner_text(),'texts',pg.locator('[aria-label^="Text: "]').count())
  pg.screenshot(path='/tmp/v/3.png')
  # an AI scene lands before the first shot
  pg.set_input_files('input[aria-label="Add the generated clip"]','/tmp/v/walk.mp4');idle();print('first shot now',pg.locator('[aria-label^="Shot 1,"]').get_attribute('aria-label'),pg.get_by_text('AI clip').count())
  pg.locator('main').focus() if False else pg.mouse.click(640,60);pg.keyboard.press('Control+z');pg.wait_for_timeout(300);print('after undo',pg.locator('[aria-label^="Shot 1,"]').get_attribute('aria-label'))
  # play
  B('Play').click();pg.wait_for_timeout(2500);a=pg.locator('[data-clock]').inner_text();pg.wait_for_timeout(2000);b=pg.locator('[data-clock]').inner_text();print('playing',a,b);pg.screenshot(path='/tmp/v/4.png');B('Pause').click()
  # shot edits
  pg.locator('[aria-label^="Shot 2,"]').click();pg.wait_for_timeout(300);B('One beat longer').click();print('longer',pg.locator('[aria-label^="Shot 2,"]').get_attribute('aria-label'));pg.screenshot(path='/tmp/v/5.png')
  bx=pg.locator('[aria-label^="Shot 1,"]').bounding_box();pg.mouse.move(bx['x']+20,bx['y']+20);pg.mouse.down();pg.mouse.move(bx['x']+260,bx['y']+22,steps=8);pg.mouse.up();print('dragged: first is',pg.locator('[aria-label^="Shot 1,"]').get_attribute('aria-label'));pg.keyboard.press('Control+z')
  pg.locator('[aria-label^="Text: This"]').click();pg.wait_for_timeout(400);pg.screenshot(path='/tmp/v/6.png')
  pg.get_by_role('tab',name='Look',exact=True).click();t=time.time();pg.get_by_label('Film recipe').select_option('Kodak Gold 200');idle();print('look %.1fs'%(time.time()-t))
  # export
  B('Export').click();pg.screenshot(path='/tmp/v/7.png');t=time.time();B('Make the video').click();pg.get_by_text('Saved reel.mp4').wait_for(timeout=400000);print('export %.0fs'%(time.time()-t));open('/tmp/v/reel.mp4','wb').write(blob('saved.data'));pg.screenshot(path='/tmp/v/8.png')
  print(subprocess.run('ffprobe -v error -show_entries stream=codec_name,profile,width,height,r_frame_rate,duration,nb_frames,channels,pix_fmt -of compact /tmp/v/reel.mp4',shell=True,capture_output=True,text=True).stdout)
  # back to the photo and return: nothing lost
  B('Photo').click();pg.set_input_files('input[aria-label="Choose a photo"]',ph[0]);pg.locator('.head p.name').wait_for(state='attached',timeout=60000);B('Video').click();print('kept',pg.locator('[aria-label^="Shot "]').count());n=pg.locator('[aria-label^="Shot "]').count()
  pg.get_by_role('tab',name='Create').click();pg.get_by_role('button',name='Add the photo open').click();idle();pg.wait_for_timeout(500);print('from Photo tab',pg.locator('[aria-label^="Shot "]').count()-n)
  pg.get_by_role('tab',name='Create').click();B('Quick cut, without AI').click();idle();print('quick',pg.locator('[data-reel-info]').inner_text())
  for w,h in((390,844),(1920,1000),(3440,1300)):
    pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(500);print(w,'overflow',pg.evaluate('document.documentElement.scrollWidth'));pg.screenshot(path=f'/tmp/v/w{w}.png')
  print(errs)
