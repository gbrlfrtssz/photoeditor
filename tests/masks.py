import http.server,threading,functools
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):
    s.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-inline' blob:; worker-src blob: 'self'; img-src data: blob: 'self'; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups");super().end_headers()
  def log_message(s,*a):pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8777),functools.partial(H,directory='/home/claude/web-app/dist')).serve_forever,daemon=True).start()
MOCK='''window.calls=[];window.claude={use:async n=>({
 sample:{limits:async()=>({images:{},webSearch:true}),json:async(p,o)=>{calls.push([p,(o.images||[]).map(b=>b.size+b.type)]);await new Promise(r=>setTimeout(r,300));
  if(window.fail)throw {code:window.fail};
  if(o.webSearch)return {found:true,kind:'preset',name:'Sample Pack',detail:'Sold on their site.',url:'https://example.com/p'};
  if(p.includes('Two photographs'))return {style_label:'Warm faded film',summary:'Mock summary.',scores:{lighting:80,palette:'x'},editing_value:70,comparison:'Mock comparison.',traits:[{name:'Lifted blacks',evidence:'Mock'}],transfer:{tone:.6,shadows_tint:.7,midtones_tint:5,highlights_tint:.5,saturation:.7,colour_bands:.4},transfer_reason:'Mock.',scene_only_colours:['blue'],grain:'subtle',vignette:'subtle',local_contrast:'neutral',haze:'neutral',influence:'Mock influence.',remaining_differences:['Light direction']};
  return {main_subject:'Pagoda',environment:'Lake',category:'Travel',composition:'c',lighting:'soft',colour_palette:'x',colour_temperature:'x',contrast:'x',dynamic_range:'x',shadows_and_highlights:'x',mood:'calm',strengths:['a'],editing_opportunities:[{change:'Add depth',why:'flat sky'}],search_queries:['hazy lake temple','faded film travel','moody asia architecture']}}},
 embed:{render:async(el,c)=>{calls.push(['embed',c]);el.textContent='[Unsplash results: '+c.input.query+']';return{status:'live',update:c=>{calls.push(['upd',c]);el.textContent='[Unsplash results: '+c.input.query+']'},remove(){},onStatus(){},onMessage(f){window.useIt=f}}}},
 downloads:{save:async r=>{window.saved=[r.filename,Array.from(new Uint8Array(await r.data.arrayBuffer()))]}}}[n]??null)}'''
from PIL import Image,ImageOps;import io,numpy as np
im=Image.open('/tmp/DSCF1234.jpg').resize((2400,1601));ex=Image.Exif();ex[0x010F]='FUJIFILM';ex[0x0110]='X-T30 II';ex[0x0112]=6;sub=ex.get_ifd(0x8769);sub[0x829A]=0.004;sub[0x829D]=5.6;sub[0x8827]=400;sub[0xA434]='XF18-55mm'
im.rotate(90,expand=True).save('/tmp/in.jpg',exif=ex,quality=95)

from PIL import Image
import io,numpy as np
with sync_playwright() as p:
  br=p.chromium.launch();c=br.new_context(viewport={'width':1440,'height':900});pg=c.new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8777/')
  for f in ('/home/claude/raw/rawji/example.RAF','/home/claude/raw/xt4.RAF'):
    pg.locator('input[type=file]').first.set_input_files(f);pg.locator('aside p[title="'+f.split('/')[-1]+'"]').wait_for(timeout=60000);pg.get_by_text('Opened from the picture').wait_for(timeout=60000);pg.get_by_text('Editing opportunities').wait_for();pg.wait_for_timeout(500)
    print(f[-12:],' | '.join(pg.locator('dl').first.inner_text().split('\n')))
  pg.screenshot(path='/tmp/m0.png')
  pg.get_by_role('tab',name='Masks').click()
  box=lambda:pg.locator('[data-mask-layer]').bounding_box()
  def drag(a,b,steps=8):
    B=box();pg.mouse.move(B['x']+a[0]*B['width'],B['y']+a[1]*B['height']);pg.mouse.down();pg.mouse.move(B['x']+b[0]*B['width'],B['y']+b[1]*B['height'],steps=steps);pg.mouse.up()
  def val(label,v):
    x=pg.get_by_label(label+' value',exact=True);x.fill(str(v));x.press('Enter')
  src=lambda:pg.locator('img[alt=Edited]').get_attribute('src')
  pg.get_by_role('button',name='Linear gradient',exact=True).click();drag((.5,.05),(.5,.6));pg.wait_for_timeout(700);pg.screenshot(path='/tmp/m1.png')
  o=src();val('Exposure',-2);val('Temperature',-40);pg.wait_for_timeout(1500);assert src()!=o
  pg.get_by_role('button',name='Radial gradient',exact=True).click();drag((.6,.6),(.75,.85));val('Exposure',1.2);pg.wait_for_timeout(900)
  pg.get_by_role('button',name='Brush',exact=True).click();drag((.1,.8),(.4,.7),20);drag((.12,.9),(.4,.85),20);pg.wait_for_timeout(700)
  pg.get_by_role('button',name='Erase').click();drag((.25,.6),(.25,.95),12);pg.wait_for_timeout(900);pg.screenshot(path='/tmp/m2.png')
  val('Saturation',-100);pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/m3.png')
  pg.get_by_role('button',name='Colour range',exact=True).click();B=box();pg.mouse.click(B['x']+B['width']*.5,B['y']+B['height']*.5);pg.wait_for_timeout(800);pg.screenshot(path='/tmp/m4.png')
  pg.get_by_role('button',name='Brightness range',exact=True).click();pg.wait_for_timeout(500);val('Exposure',-1);pg.wait_for_timeout(800)
  pg.get_by_role('button',name='Refine with brush').click();drag((.8,.2),(.9,.4));pg.wait_for_timeout(500);pg.get_by_role('button',name='Undo stroke').click()
  pg.get_by_role('button',name='Delete Brightness range 1').click();print('masks',pg.locator('input[aria-label^="Use "]').count())
  pg.get_by_role('button',name='Edited').click();pg.wait_for_timeout(1500)
  pg.get_by_role('button',name='Export',exact=True).click();pg.get_by_role('button',name='Export JPG').click();pg.get_by_text('Saved ').wait_for(timeout=90000)
  n,d=pg.evaluate('saved');im=Image.open(io.BytesIO(bytes(d)));im.thumbnail((1400,1400));print(n,Image.open(io.BytesIO(bytes(d))).size);im.save('/tmp/m5.png')
  prev=pg.evaluate("async()=>{const b=await(await fetch(document.querySelector('img[alt=Edited]').src)).blob();return Array.from(new Uint8Array(await b.arrayBuffer()))}")
  q=Image.open(io.BytesIO(bytes(prev))).resize(im.size);print('preview vs export',np.abs(np.asarray(q).astype(int)-np.asarray(im)).mean().round(2))
  open('/tmp/bad.raf','wb').write(b'x'*500);pg.locator('input[aria-label="Choose a photo"]').set_input_files('/tmp/bad.raf');pg.get_by_text('does not look like').wait_for()
  print(errs)
S=Image.new('RGB',(2880,1800))
for i in range(4): S.paste(Image.open(f'/tmp/m{i+1}.png'),((i%2)*1440,(i//2)*900))
S.save('/tmp/m.png')
