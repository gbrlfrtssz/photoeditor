# RAF edge cases: damaged file, replacing a photo while its RAW is developing, masks and references on RAW, recipe film when switching.
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
import re,sys
src=open('/home/claude/web-app/tests/raw.py').read();sys.argv=['raw.py','cors'];exec(src[:src.index("with sync_playwright()")])
with sync_playwright() as p:
  br=p.chromium.launch();pg=br.new_context(viewport={'width':1440,'height':900}).new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8801/');f=lambda x:pg.set_input_files('input[type=file]',x)
  f('/tmp/ph/coffee.jpg');pg.locator('.head p.name').wait_for(state='attached',timeout=60000);pg.wait_for_timeout(500);print('jpg: switch shown',pg.get_by_role('button',name='Camera JPEG').count(),'decoder asked',[q for q in seen if 'libraw' in q])
  f('/tmp/raw_cut.RAF');pg.get_by_text('could not be developed').wait_for(timeout=90000);print('cut file:',pg.get_by_text('could not be developed').inner_text());pg.screenshot(path='/tmp/raw_cut.png')
  f(RAF);U.opened(pg,RAF.split('/')[-1]);pg.get_by_text('Developing the sensor').wait_for();pg.screenshot(path='/tmp/raw_busy.png')
  f('/tmp/ph/coffee.jpg');U.opened(pg,'coffee.jpg');pg.wait_for_timeout(15000);U.side(pg,'AI analysis');print('replaced mid-way:',pg.get_by_text('600 × 400').count()>0,'switch',pg.get_by_role('button',name='Camera JPEG').count())
  f('/home/claude/raw/rawji/example.RAF');U.opened(pg,'example.RAF');U.films(pg);pg.locator('#find-recipe').wait_for();pg.screenshot(path='/tmp/raw_dbg.png');pg.locator('#find-recipe').fill('Classic Chrome');pg.locator('.layer').get_by_role('button',name='Classic Chrome').first.click();pg.get_by_role('button',name='See it on the photo').click()
  def diff():
    r=[]
    for a in('Before','After'):
      d=pg.evaluate("async a=>Array.from(new Uint8Array(await (await fetch(document.querySelector('img[alt=\"'+a+'\"]').src)).arrayBuffer()))",a);r.append(np.asarray(Image.open(io.BytesIO(bytes(d))).convert('RGB').resize((600,400))).astype(float))
    return round(float(np.abs(r[0]-r[1]).mean()),1)
  U.view(pg,'compare');pg.wait_for_timeout(1200);print('Classic Chrome on a Classic Chrome JPEG, change:',diff())
  pg.get_by_role('button',name='RAW',exact=True).wait_for(timeout=90000);pg.wait_for_timeout(2000);print('on the RAW, change:',diff());pg.screenshot(path='/tmp/raw_cc.png')
  pg.get_by_role('button',name='Camera JPEG').click();pg.wait_for_timeout(1500);print('back to JPEG, change:',diff());pg.get_by_role('button',name='RAW',exact=True).click()
  U.tab(pg,'Looks');pg.locator('.strip button').first.click();U.masks(pg);pg.locator('.chips').get_by_role('button',name='Linear gradient').click();pg.wait_for_timeout(500)
  s=pg.get_by_role('slider',name='Mask exposure ring');s.focus();[pg.keyboard.press('ArrowLeft') for _ in range(30)];pg.wait_for_timeout(2500);pg.screenshot(path='/tmp/raw_mask.png')
  U.refs(pg);pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/rocket.jpg');pg.locator('.strip[aria-label="Visual references"] [aria-pressed=true]').wait_for(timeout=60000);U.reference(pg);pg.locator('text=closer to the reference >> visible=true').first.wait_for(timeout=60000);print('solver on RAW:',re.search(r'[^\n]*closer to the reference[^\n]*',pg.locator('body').inner_text())[0]);pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/raw_ref.png')
  print(errs)
