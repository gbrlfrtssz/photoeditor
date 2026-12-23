# Several photos at once: separate edits, one look for all, selection, undo, RAF next to JPG, and the ZIP. Needs /tmp/ph, /tmp/DSCF1234.jpg and a RAF.
src=open('/home/claude/web-app/tests/masks.py').read()
src=src.replace("'unsafe-inline' blob:; worker","'unsafe-inline' 'wasm-unsafe-eval' blob:; worker")
exec(src[:src.index("from PIL import Image\nimport io,numpy as np\nwith sync")])
import io,zipfile,time
with sync_playwright() as p:
  br=p.chromium.launch();c=br.new_context(viewport={'width':1440,'height':900});pg=c.new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8777/');pg.wait_for_timeout(500);pg.screenshot(path='/tmp/r0.png')
  B=lambda n:pg.get_by_role('button',name=n,exact=True)
  inp=pg.locator('input[aria-label="Choose a photo"]').first
  def wait(f,s=60):
    e=time.time()+s
    while time.time()<e:
      if f():return True
      pg.wait_for_timeout(100)
    print('  TIMED OUT');return False
  pic=lambda i:pg.get_by_role('button',name=re.compile(f'^Photo {i},'))
  title=lambda:pg.locator('aside p[title]').first.get_attribute('title')
  def go(i,name):pic(i).click();wait(lambda:title()==name);pg.wait_for_timeout(900)
  head=lambda:pg.locator('header p').first.inner_text() if pg.locator('header > p').count()==0 else pg.locator('header > p').inner_text()
  def look(n):pg.locator(f'section[aria-label=Looks] button[title="{n}"]').click();pg.wait_for_timeout(1200)
  def small(i):
    s=pg.evaluate("async i=>{const m=document.querySelectorAll('section[aria-label=\"Your photos\"] li img')[i-1];const b=await createImageBitmap(m),c=new OffscreenCanvas(20,14),x=c.getContext('2d');x.drawImage(b,0,0,20,14);return Array.from(x.getImageData(0,0,20,14).data)}",i);return np.array(s,float)
  import re,numpy as np
  from PIL import Image
  t=time.time();inp.set_input_files(['/tmp/DSCF1234.jpg','/tmp/ph/coffee.jpg','/tmp/ph/flower.jpg','/tmp/ph/chelsea.jpg','/home/claude/raw/xt4.RAF','/etc/hostname'])
  wait(lambda:pic(5).count()==1);pg.wait_for_timeout(800);print('5 photos in %.1fs, open:'%(time.time()-t),title(),'| bad file:',pg.get_by_role('alert').first.inner_text())
  base={i:small(i) for i in range(1,6)};diff=lambda i:round(np.abs(small(i)-base[i]).mean(),1)
  look('Kodak Portra 400') if pg.locator('section[aria-label=Looks] button[title="Kodak Portra 400"]').count() else print('names',pg.locator('section[aria-label=Looks] button[title]').evaluate_all('x=>x.slice(0,8).map(b=>b.title)'))
  name=head().split('.')[0];print('look on photo 1:',name)
  go(2,'coffee.jpg');print('photo 2 starts clean:',head()[:12])
  s=pg.get_by_role('tab',name='Adjust').click();x=pg.get_by_label('Exposure value',exact=True);x.fill('0.8');x.press('Enter');pg.wait_for_timeout(900)
  go(1,'DSCF1234.jpg');print('back on 1:',head()[:40]);pg.wait_for_timeout(600);print('thumbs changed',[diff(i) for i in range(1,6)])
  pg.keyboard.press('Control+z');pg.wait_for_timeout(700);print('undo still knows photo 1:',head()[:12]);pg.keyboard.press('Control+Shift+z');pg.wait_for_timeout(700)
  B('Apply this look to all').click();pg.wait_for_timeout(2500);print('applied to all',[diff(i) for i in range(1,6)],pg.get_by_text('Applied to').inner_text());pg.screenshot(path='/tmp/r1.png')
  B('Undo').last.click();pg.wait_for_timeout(2000);print('undone',[diff(i) for i in range(1,6)])
  pic(3).click(modifiers=['Control']);pic(5).click(modifiers=['Shift']);print('selected',pg.locator('section[aria-label="Your photos"] input:checked').count());pg.get_by_role('button',name=re.compile('^Apply this look to')).click();pg.wait_for_timeout(2500);print('applied to selected',[diff(i) for i in range(1,6)]);pg.screenshot(path='/tmp/r2.png')
  pg.locator('body').press('ArrowRight');wait(lambda:title()=='coffee.jpg');print('arrow key opens',title(),head()[:20])
  # Export: photo 5 is a RAF that was never opened, so its RAW is developed for the export.
  B('Clear 3 selected').click();B('Export').click();pg.get_by_label('All 5 photos, in a ZIP').check();pg.screenshot(path='/tmp/r3.png');t=time.time();B('Export JPG').click();wait(lambda:pg.get_by_text('Saved 5 photos').count(),200)
  n,d=pg.evaluate('saved');z=zipfile.ZipFile(io.BytesIO(bytes(d)));print(n,'%.0fs'%(time.time()-t),z.testzip(),[(i.filename,Image.open(io.BytesIO(z.read(i))).size) for i in z.infolist()]);zz={i.filename:Image.open(io.BytesIO(z.read(i))).convert('RGB') for i in z.infolist()}
  pg.keyboard.press('Escape')
  # What the ZIP holds is what each photo shows when it is open.
  def shot():s=pg.evaluate("async()=>{const b=await(await fetch(document.querySelector('img[alt=After],img[alt=Edited]').src)).blob();return Array.from(new Uint8Array(await b.arrayBuffer()))}");return Image.open(io.BytesIO(bytes(s))).convert('RGB')
  for i,f in((3,'flower'),(5,'xt4')):
    go(i,f+('.RAF' if i==5 else '.jpg'))
    if i==5:B('RAW').wait_for(timeout=180000);pg.wait_for_timeout(2500)
    a=shot();b=next(v for k,v in zz.items() if k.startswith(f)).resize(a.size);print(f,'screen vs ZIP',np.abs(np.asarray(a).astype(int)-np.asarray(b)).mean().round(2),head()[:22])
  t=time.time();go(1,'DSCF1234.jpg');t=time.time();go(5,'xt4.RAF');B('RAW').wait_for(timeout=180000);print('back to the RAW %.1fs'%(time.time()-t),head()[:22]);B('Camera JPEG').click();pg.wait_for_timeout(1500);a=shot();go(3,'flower.jpg');go(5,'xt4.RAF');pg.wait_for_timeout(1000);print('camera JPEG choice kept',B('Camera JPEG').get_attribute('aria-pressed'),np.abs(np.asarray(a).astype(int)-np.asarray(shot())).mean().round(2))
  # References are shared, their edits are not.
  B('Film recipes').click() if B('Film recipes').count() else 0
  pg.get_by_role('button',name='Visual references').click();pg.locator('input[aria-label="Choose reference photos"]').set_input_files(['/tmp/ph/rocket.jpg','/tmp/ph/astronaut.jpg']);wait(lambda:B('See the edit').count()==2);go(2,'coffee.jpg');print('references on photo 2:',pg.locator('img[alt^="Reference "]').count(),'edits',B('See the edit').count());B('Create 2 editing directions').click();wait(lambda:B('See the edit').count()==2);print('edits made on photo 2 as well')
  pg.get_by_role('button',name='Remove',exact=True).first.click();wait(lambda:title()=='flower.jpg');print('removed one, now on',title(),'left',pg.locator('section[aria-label="Your photos"] li img').count())
  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(700);print('phone width',pg.evaluate('document.documentElement.scrollWidth'));pg.screenshot(path='/tmp/r4.png');pg.set_viewport_size({'width':1440,'height':900})
  for _ in range(4):pg.get_by_role('button',name='Remove',exact=True).first.click();pg.wait_for_timeout(1800)
  print('all removed, start screen',pg.get_by_text('Drop your photos here').count(),[e for e in errs if 'libraw' not in e and 'ERR_FAILED' not in e])
S=Image.new('RGB',(2160,1350))
for i in range(4):S.paste(Image.open(f'/tmp/r{i}.png').resize((1080,675)),((i%2)*1080,(i//2)*675))
S.save('/tmp/r.png')
