# Object masks, the brush that selects objects, outline points, and layers. Needs /tmp/ph and /tmp/DSCF1234.jpg.
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
src=open('/home/claude/web-app/tests/masks.py').read()
src=src.replace("'unsafe-inline' blob:; worker","'unsafe-inline' 'wasm-unsafe-eval' blob:; worker")
exec(src[:src.index("from PIL import Image\nimport io,numpy as np\nwith sync")]+"""
import io,time
with sync_playwright() as p:
  br=p.chromium.launch();c=br.new_context(viewport={'width':1440,'height':900});pg=c.new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8777/')
  KINDS=('Object','Brush','Lasso','Linear gradient','Radial gradient','Brightness range','Colour range')
  B=lambda n:(pg.locator('.chips') if n in KINDS else pg).get_by_role('button',name=n,exact=True)
  box=lambda:pg.locator('[data-mask-layer]').bounding_box()
  def xy(a):b=box();return b['x']+a[0]*b['width'],b['y']+a[1]*b['height']
  def drag(a,b,steps=8,mid=()):
    pg.mouse.move(*xy(a));pg.mouse.down()
    for m in [*mid,b]:pg.mouse.move(*xy(m),steps=steps)
    pg.mouse.up()
  def ready():
    e=time.time()+90;pg.wait_for_timeout(300)
    while time.time()<e and pg.evaluate("document.querySelector('[data-mask-layer]').getAttribute('aria-busy')==='true'"):pg.wait_for_timeout(100)
    pg.wait_for_timeout(500)
  def click(a,alt=False):
    if alt:pg.keyboard.down('Alt')
    pg.mouse.click(*xy(a))
    if alt:pg.keyboard.up('Alt')
    ready()
  def area():return round(pg.evaluate("()=>{const c=document.querySelector('[data-mask-layer] canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]/150;return n/(d.length/4)}"),3)
  def val(label,v):x=pg.get_by_label(label+' value',exact=True);x.fill(str(v));x.press('Enter');pg.wait_for_timeout(900)
  def shot():
    pg.wait_for_timeout(1200);s=pg.evaluate("async()=>{const b=await(await fetch(document.querySelector('img[alt=Edited]').src)).blob();return Array.from(new Uint8Array(await b.arrayBuffer()))}");return Image.open(io.BytesIO(bytes(s))).convert('RGB')
  mean=lambda im,x,y:round(float(np.asarray(im.convert('L').crop((int(im.width*x)-12,int(im.height*y)-12,int(im.width*x)+12,int(im.height*y)+12))).mean()),1)
  def load(f):pg.locator('input[aria-label="Choose a photo"]').first.set_input_files(f);U.opened(pg,f.split("/")[-1]);pg.wait_for_timeout(1500);U.masks(pg)
  load('/tmp/DSCF1234.jpg');before=shot();t=time.time()
  B('Object').click();click((.29,.5));print('object click %.1fs area'%(time.time()-t),area());pg.screenshot(path='/tmp/o1.png');print(errs,pg.locator('[data-mask-layer] [role=status]').all_inner_texts())
  t=time.time();click((.9,.6));print('second thing %.1fs area'%(time.time()-t),area());click((.9,.6),True);print('Alt takes it out',area())
  B('Undo stroke').click();B('Undo stroke').click();pg.wait_for_timeout(400);print('undone to the pagoda',area())
  val('Grow or shrink',40);print('grown',area());val('Grow or shrink',-40);print('shrunk',area());val('Grow or shrink',0)
  val('Exposure',1);lit=shot()
  B('Add the background').click();pg.wait_for_timeout(400);pg.get_by_label('Show mask in red').check();pg.wait_for_timeout(500);print('background area',area(),'layers',pg.locator('ul[aria-label^="Layers"] li').all_inner_texts())
  val('Exposure',-2);both=shot();print('pagoda/sky  before',mean(before,.29,.5),mean(before,.6,.1),' lit',mean(lit,.29,.5),mean(lit,.6,.1),' both',mean(both,.29,.5),mean(both,.6,.1));both.save('/tmp/o2.png')
  # order matters: a full dark layer dragged on top hides the bright one; under it the bright one shows
  B('Brightness range').click();val('From dark',0);val('Exposure',-2);top=shot();print('dark on top',mean(top,.29,.5))
  li=pg.locator('ul[aria-label^="Layers"] li');li.nth(0).drag_to(li.nth(2));under=shot();print('dragged to the bottom',mean(under,.29,.5),li.all_inner_texts())
  pg.get_by_role('button',name='Move Brightness range 1 up',exact=True).click();print('moved up',li.all_inner_texts()[:3]);pg.get_by_role('button',name='Delete Brightness range 1').click()
  li.nth(0).get_by_role('button').first.dblclick();x=pg.get_by_label('Layer name');x.fill('Pagoda');x.press('Enter');print('renamed',li.nth(0).inner_text().split('\\n')[0])
  val('Strength',50);half=shot();print('half strength',mean(half,.29,.5));val('Strength',100)
  pg.get_by_label('Show mask in red').check();B('Edit points').click();pg.wait_for_timeout(600);n=pg.locator('[data-dot]').count();a0=area();d=pg.locator('[data-dot]').first.bounding_box();b=box();o=((d['x']+5-b['x'])/b['width'],(d['y']+5-b['y'])/b['height'])
  drag(o,(o[0],max(.02,o[1]-.12)));pg.wait_for_timeout(700);print('points',n,'area',a0,'->',area());pg.screenshot(path='/tmp/o3.png');B('Done with points').click()
  B('Export').click();B('Export JPG').click();pg.get_by_text('Saved ').wait_for(timeout=90000);im=Image.open(io.BytesIO(bytes(pg.evaluate('saved')[1])));q=shot();im=im.resize(q.size);print('preview vs export',np.abs(np.asarray(q).astype(int)-np.asarray(im)).mean().round(2))
  load('/tmp/ph/coffee.jpg');B('Object').click();drag((.05,.02),(.68,.97));ready();print('box around the saucer',area());pg.screenshot(path='/tmp/o4.png')
  B('Brush').click();pg.get_by_label('Select whole objects').check();drag((.56,.72),(.63,.75));ready();print('brush over the spoon',area());pg.screenshot(path='/tmp/o5.png');drag((.56,.72),(.63,.75));pg.get_by_label('Select whole objects').uncheck();ready();drag((.1,.1),(.3,.1));pg.wait_for_timeout(500);print('plain brush after',area())
  B('Lasso').click();drag((.7,.6),(.7,.6),4,[(.9,.6),(.9,.9),(.7,.9)]);pg.wait_for_timeout(600);print('lasso',area());B('Edit points').click();b=pg.locator('[data-dot]').count();drag((.8,.75),(.75,.7));pg.wait_for_timeout(500);print('points',b,'moved',area());B('Done with points').click()
  B('Radial gradient').click();drag((.3,.3),(.5,.4));drag((.5,.3),(.42,.5));pg.wait_for_timeout(600);print('turned oval',area());pg.screenshot(path='/tmp/o6.png')
  pg.locator('input[aria-label="Choose a photo"]').first.set_input_files('/home/claude/raw/xt4.RAF');pg.get_by_role('button',name='RAW',exact=True).wait_for(timeout=180000);pg.wait_for_timeout(3000);U.masks(pg);raw=shot()
  B('Lasso').click();drag((.4,.4),(.4,.4),4,[(.6,.4),(.6,.6),(.4,.6)]);pg.wait_for_timeout(500);B('Add the background').click();val('Exposure',-2);dark=shot();print('RAW  middle/corner before',mean(raw,.5,.5),mean(raw,.1,.9),' background darker',mean(dark,.5,.5),mean(dark,.1,.9))
  B('Brightness range').click();val('From dark',0);val('Exposure',-3);pg.get_by_role('button',name='Move Brightness range 1 down',exact=True).click();pg.get_by_role('button',name='Move Brightness range 1 down',exact=True).click();cov=shot();print('RAW  a dark layer at the bottom, covered by both',mean(cov,.5,.5),mean(cov,.1,.9))
  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(700);print('phone width',pg.evaluate('document.documentElement.scrollWidth'))
  print([e for e in errs if 'libraw' not in e])
S=Image.new('RGB',(2160,1800))
for i,n in enumerate((1,3,4,5,6)):S.paste(Image.open(f'/tmp/o{n}.png').resize((1080,675)),((i%2)*1080,(i//2)*600))
q=Image.open('/tmp/o2.png');q.thumbnail((1080,600));S.paste(q,(1080,1200));S.save('/tmp/o.png')
""")
