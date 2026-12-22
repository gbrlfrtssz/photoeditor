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
  pg.locator('input[type=file]').first.set_input_files('/home/claude/raw/rawji/example.RAF');pg.get_by_text('Editing opportunities').wait_for(timeout=60000);print(pg.get_by_text('Shot in').locator('..').inner_text())
  pg.get_by_role('button',name='Film recipes').click();pg.wait_for_timeout(6000);pg.screenshot(path='/tmp/m1.png')
  pg.get_by_role('button',name='Kodak Gold 200').click();pg.get_by_text('Settings for your camera').wait_for();pg.get_by_role('button',name='See it on the photo').click();pg.get_by_role('button',name='Before / After').click();pg.wait_for_timeout(1800);pg.screenshot(path='/tmp/m2.png')
  pg.get_by_role('tab',name='Adjust').click();assert pg.get_by_role('button',name='Reset to recipe').is_disabled();assert pg.locator('#film').input_value()=='none'
  v=pg.get_by_label('Exposure value',exact=True);v.fill('0.5');v.press('Enter');pg.wait_for_timeout(1500);pg.get_by_role('button',name='Reset to recipe').click()
  pg.locator('input[aria-label="Choose a photo"]').set_input_files('/tmp/DSCF1234.jpg');pg.locator('aside p[title="DSCF1234.jpg"]').wait_for(timeout=60000);pg.wait_for_timeout(800)
  pg.get_by_role('button',name='Film recipes').click();pg.locator('#find-recipe').fill('tri-x');pg.wait_for_timeout(500);print('found',pg.locator('main button[aria-pressed]').count());pg.get_by_role('button',name='Kodak Tri-X 400').click();pg.get_by_role('button',name='See it on the photo').click();pg.wait_for_timeout(2000);pg.screenshot(path='/tmp/m3.png')
  pg.get_by_role('button',name='Film recipes').click();pg.locator('#find-recipe').fill('');pg.get_by_role('button',name='CineStill 800T Eterna / Cinema',exact=True).click();pg.get_by_role('button',name='See it on the photo').click();pg.get_by_role('button',name='Side by side').click();pg.wait_for_timeout(2000);pg.screenshot(path='/tmp/m4.png')
  pg.get_by_role('button',name='Export',exact=True).click();pg.get_by_role('button',name='Export JPG').click();pg.get_by_text('Saved ').wait_for(timeout=90000);print(pg.evaluate('saved[0]'))
  pg.set_viewport_size({'width':390,'height':844});pg.keyboard.press('Escape');pg.get_by_role('button',name='Film recipes').click();pg.wait_for_timeout(800);print('w',pg.evaluate('document.documentElement.scrollWidth'));print(errs)
S=Image.new('RGB',(2880,1800))
for i in range(4): S.paste(Image.open(f'/tmp/m{i+1}.png'),((i%2)*1440,(i//2)*900))
S.save('/tmp/m.png')
