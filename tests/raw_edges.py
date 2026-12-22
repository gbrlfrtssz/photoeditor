# RAF edge cases: damaged file, replacing a photo while its RAW is developing, masks and references on RAW, recipe film when switching.
import re,sys
src=open('/home/claude/web-app/tests/raw.py').read();sys.argv=['raw.py','cors'];exec(src[:src.index("with sync_playwright()")])
with sync_playwright() as p:
  br=p.chromium.launch();pg=br.new_context(viewport={'width':1440,'height':900}).new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8801/');f=lambda x:pg.set_input_files('input[type=file]',x)
  f('/tmp/ph/coffee.jpg');pg.get_by_role('tab',name='Adjust').wait_for();pg.wait_for_timeout(500);print('jpg: switch shown',pg.get_by_role('button',name='Camera JPEG').count(),'decoder asked',[q for q in seen if 'libraw' in q])
  f('/tmp/raw_cut.RAF');pg.get_by_text('could not be developed').wait_for(timeout=90000);print('cut file:',pg.get_by_text('could not be developed').inner_text());pg.screenshot(path='/tmp/raw_cut.png')
  f(RAF);pg.get_by_text('X-T4').first.wait_for();pg.get_by_text('Developing the sensor').wait_for();pg.screenshot(path='/tmp/raw_busy.png')
  f('/tmp/ph/coffee.jpg');pg.locator('text=coffee.jpg >> visible=true').first.wait_for();pg.wait_for_timeout(15000);print('replaced mid-way:',pg.get_by_text('600 × 400').count()>0,'switch',pg.get_by_role('button',name='Camera JPEG').count())
  f('/home/claude/raw/rawji/example.RAF');pg.get_by_text('X-T30').first.wait_for();pg.get_by_role('button',name='Film recipes').click();pg.locator('#find-recipe').wait_for();pg.screenshot(path='/tmp/raw_dbg.png');pg.locator('#find-recipe').fill('Classic Chrome');pg.locator('main section').last.get_by_role('button',name='Classic Chrome').first.click();pg.get_by_role('button',name='See it on the photo').click()
  def diff():
    r=[]
    for a in('Before','After'):
      d=pg.evaluate("async a=>Array.from(new Uint8Array(await (await fetch(document.querySelector('img[alt=\"'+a+'\"]').src)).arrayBuffer()))",a);r.append(np.asarray(Image.open(io.BytesIO(bytes(d))).convert('RGB').resize((600,400))).astype(float))
    return round(float(np.abs(r[0]-r[1]).mean()),1)
  pg.wait_for_timeout(1200);print('Classic Chrome on a Classic Chrome JPEG, change:',diff())
  pg.get_by_role('button',name='RAW',exact=True).wait_for(timeout=90000);pg.wait_for_timeout(2000);print('on the RAW, change:',diff());pg.screenshot(path='/tmp/raw_cc.png')
  pg.get_by_role('button',name='Camera JPEG').click();pg.wait_for_timeout(1500);print('back to JPEG, change:',diff());pg.get_by_role('button',name='RAW',exact=True).click()
  pg.get_by_role('button',name='My own edit').first.click();pg.get_by_role('tab',name='Masks').click();pg.get_by_role('button',name=re.compile('Linear gradient')).first.click();pg.wait_for_timeout(500)
  s=pg.get_by_role('slider',name='Exposure').first;s.focus();[pg.keyboard.press('ArrowLeft') for _ in range(30)];pg.wait_for_timeout(2500);pg.screenshot(path='/tmp/raw_mask.png')
  pg.get_by_role('button',name='Visual references').click();pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/rocket.jpg');pg.locator('text=closer to the reference >> visible=true').first.wait_for(timeout=60000);print('solver on RAW:',re.search(r'[^\n]*closer to the reference[^\n]*',pg.locator('body').inner_text())[0]);pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/raw_ref.png')
  print(errs)
