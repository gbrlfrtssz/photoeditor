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
with sync_playwright() as p:
  br=p.chromium.launch();c=br.new_context(viewport={'width':1440,'height':900});pg=c.new_page();errs=[]
  pg.on('console',lambda m:errs.append(m.text) if m.type in('error',) else None);pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.add_init_script(MOCK);pg.goto('http://127.0.0.1:8777/');pg.wait_for_timeout(500);pg.screenshot(path='/tmp/w0.png')
  pg.set_input_files('input[type=file]','/tmp/in.jpg');pg.get_by_text('Editing opportunities').wait_for();pg.screenshot(path='/tmp/w1.png')
  pg.get_by_role('button',name='Find references').click();pg.get_by_text('[Unsplash results: hazy').wait_for()
  pg.get_by_role('button',name='faded film travel').click();pg.get_by_text('[Unsplash results: faded').wait_for()
  pg.evaluate("useIt({any:1})");pg.get_by_text('cannot hand its photo').wait_for();pg.screenshot(path='/tmp/w2.png')
  assert pg.evaluate("document.activeElement.getAttribute('role')")=='textbox'
  pg.locator('[role=textbox][contenteditable]').click();pg.keyboard.type('abc');pg.keyboard.press('Backspace');pg.get_by_text('Now press Ctrl+V').wait_for()
  c.grant_permissions(['clipboard-read','clipboard-write'])
  pg.evaluate("()=>{const d=new DataTransfer();d.setData('text/plain','https://x.y');document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}");pg.get_by_text('Copy the image itself').wait_for()
  b=open('/tmp/ph/coffee.jpg','rb').read()
  pg.evaluate("a=>{const d=new DataTransfer();d.items.add(new File([new Uint8Array(a)],'image.png',{type:'image/jpeg'}));document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}",list(b))
  pg.get_by_text('Reference A',exact=True).wait_for();pg.get_by_text('What changed on your photo').wait_for();pg.wait_for_timeout(1500);print('auto edit',pg.locator('img[alt=After]').get_attribute('src')!=pg.locator('img[alt=Before]').get_attribute('src'))
  pg.get_by_role('button',name='Visual references').click();pg.set_input_files('input[aria-label="Choose reference photos"]',['/tmp/ph/rocket.jpg','/tmp/ph/chelsea.jpg'])
  pg.get_by_role('button',name='Create 2 editing directions').click();pg.get_by_text('Reference C',exact=True).wait_for();pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/w3.png')
  pg.get_by_role('button',name='Side by side').click();pg.locator('#about').fill('Ana');pg.get_by_role('button',name='Check').click();pg.get_by_text('Sample Pack').wait_for();pg.locator('[role=tabpanel]').evaluate('e=>e.scrollTop=600');pg.wait_for_timeout(500);pg.screenshot(path='/tmp/w4.png')
  pg.get_by_role('button',name='Before / After').click();pg.get_by_role('tab',name='Adjust').click()
  a=pg.locator('img[alt=After]').get_attribute('src');s=pg.get_by_role('slider',name='Exposure');s.focus();[pg.keyboard.press('ArrowRight') for _ in range(8)];pg.wait_for_timeout(2500);assert pg.locator('img[alt=After]').get_attribute('src')!=a
  pg.get_by_role('button',name='Export',exact=True).click();pg.get_by_role('button',name='Export JPG').click();pg.get_by_text('Saved in_').wait_for(timeout=60000)
  n,d=pg.evaluate('saved');o=Image.open(io.BytesIO(bytes(d)));print(n,o.size,dict(o.getexif()).get(0x0110),o.getexif()[0x0112],'diff',np.abs(np.asarray(o).astype(int)-np.asarray(im)[:o.size[1],:o.size[0]]).mean() if o.size==im.size else 'size')
  print([ (x[0][:20],x[1]) for x in pg.evaluate('calls')])
  pg.evaluate("window.fail='not_granted'");pg.get_by_role('button',name='Visual references').click();pg.get_by_role('button',name='Remove').nth(1).click()
  pg.set_input_files('input[aria-label="Choose reference photos"]','/tmp/ph/flower.jpg');pg.get_by_text('was not allowed').wait_for();print('fallback ok',pg.get_by_text('closer to the reference').count())
  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(400);print('w',pg.evaluate('document.documentElement.scrollWidth'));print(errs)
from PIL import Image
S=Image.new('RGB',(2880,1800))
for i in range(4): S.paste(Image.open(f'/tmp/w{i+1}.png'),((i%2)*1440,(i//2)*900))
S.save('/tmp/w.png')
