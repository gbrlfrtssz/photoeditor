# Photographs every screen of the editor at desktop and phone size, for looking at. Needs /tmp/ph and /tmp/DSCF1234.jpg.
import re,sys
src=open('/home/claude/web-app/tests/masks.py').read().replace("'unsafe-inline' blob:; worker","'unsafe-inline' 'wasm-unsafe-eval' blob:; worker").replace("img-src data:","media-src data: blob:; img-src data:")
exec(src[:src.index("from PIL import Image\nimport io,numpy as np\nwith sync")])
from PIL import Image
with sync_playwright() as p:
  br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
  for tag,w,h in(('d',1440,900),('m',390,844)):
    c=br.new_context(viewport={'width':w,'height':h},has_touch=tag=='m');pg=c.new_page();errs=[];n=[0];pics=[]
    pg.on('console',lambda m:errs.append(m.text[:200]) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append('PAGE '+str(e)[:300]))
    pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8777/')
    B=lambda n,**k:pg.get_by_role('button',name=n,exact=True,**k).locator('visible=true').first
    T=lambda n:pg.get_by_role('tab',name=n,exact=True).locator('visible=true').first
    def snap(name,ms=900):
      pg.wait_for_timeout(ms);f=f'/tmp/s_{tag}{n[0]:02d}.png';pg.screenshot(path=f);pics.append((name,f));n[0]+=1
      if pg.evaluate('document.documentElement.scrollWidth')>w:print(tag,name,'OVERFLOW')
    def step(name,f):
      try:f();snap(name)
      except Exception as e:print(tag,name,'FAILED',str(e)[:300])
    def calmed(s=150):
      for _ in range(s*2):
        pg.wait_for_timeout(500)
        if not pg.evaluate("[...document.querySelectorAll('main:not([hidden]) .busy-bar')].some(x=>x.offsetWidth)"):return
      print(tag,'still busy',pg.locator('.busy-bar:visible').count())
    snap('start',1200)
    pg.set_input_files('input[aria-label="Choose a photo"]',['/tmp/ph/coffee.jpg','/tmp/DSCF1234.jpg','/tmp/ph/flower.jpg','/tmp/ph/rocket.jpg']);pg.get_by_role('button',name=re.compile('^Photo 4')).wait_for();pg.wait_for_timeout(2500);snap('looks')
    step('look',lambda:B('Kodachrome 64').click());step('film details',lambda:B('Film details').click());step('analysis',lambda:(B('Close details').click(),pg.wait_for_timeout(500),B('AI analysis').click()));B('Close details').click()
    step('light',lambda:(T('Light').click(),pg.get_by_role('slider',name='Exposure ring').press('PageUp')));step('all controls',lambda:B('All controls').click());B('Close details').click()
    step('colour',lambda:(T('Colour').click(),B('Orange colours').click()));step('wheels',lambda:B('Wheels').click());step('curve',lambda:T('Curve').click());step('finish',lambda:(T('Finish').click(),B('Grain').click()))
    step('masks empty',lambda:T('Masks').click())
    def mask():
      B('Radial gradient').click();pg.wait_for_timeout(500);b=pg.locator('[data-mask-layer]').bounding_box();pg.mouse.move(b['x']+b['width']*.5,b['y']+b['height']*.2);pg.mouse.down();pg.mouse.move(b['x']+b['width']*.7,b['y']+b['height']*.3,steps=5);pg.mouse.up()
    step('mask',mask)
    if tag=='d':B('Close details').click()
    step('references empty',lambda:T('References').click());step('find references',lambda:(B('Find or add').click(),pg.wait_for_timeout(600)))
    step('reference applied',lambda:(pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/rocket.jpg'),pg.get_by_role('button',name='Warm faded film').wait_for(timeout=20000),pg.wait_for_timeout(1500)))
    step('reference details',lambda:B('Reference details').click());B('Close details').click()
    step('films',lambda:(T('Looks').click(),pg.get_by_role('button',name=re.compile('^All .* films')).click(),pg.wait_for_timeout(1500)));B('Close film recipes').click()
    if tag=='d':step('compare',lambda:B('Before and after').click());step('side by side',lambda:(B('Side by side').click(),B('Scopes').click()));B('Side by side').click();B('Scopes').click()
    step('export',lambda:B('Export').click());pg.keyboard.press('Escape')
    step('motion',lambda:(B('Motion').click(),snap('motion loading',500),calmed()))
    for t in('Movement','Wind','Frame'):step('motion '+t,lambda:T(t).click())
    step('video start',lambda:(B('Video').click(),pg.wait_for_timeout(1500)))
    step('reel',lambda:(B('Quick cut').click(),calmed()))
    for t in('Shot','Text','Captions','Sound','Look'):step('reel '+t,lambda:((pg.get_by_role('button',name=re.compile('^Shot 2')).click() if tag=='d' else None) if t=='Shot' else None,(B('Close details').click(),pg.wait_for_timeout(500)) if tag=='m' and t!='Shot' else None,T(t).click()))
    step('start again',lambda:(B('Photo').click(),B('Start screen').click()))
    W=720 if tag=='d' else 292;H=round(W*h/w);k=4 if tag=='d' else 8;from PIL import ImageDraw
    for part in range(0,len(pics),8):
      l=pics[part:part+8];S=Image.new('RGB',(W*k,(H+18)*((len(l)-1)//k+1)),'#777');d=ImageDraw.Draw(S)
      for i,(nm,f) in enumerate(l):x,y=(i%k)*W,(i//k)*(H+18);d.text((x+4,y+3),nm);S.paste(Image.open(f).convert('RGB').resize((W,H)),(x,y+18))
      S.save(f'/tmp/look_{tag}{part//8}.jpg',quality=88)
    print(tag,len(pics),[e for e in errs if 'ERR_FAILED' not in e])
