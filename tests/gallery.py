# Several reference uploads at once, and the Openverse gallery of the installed app. The desktop API is a stand-in, but it runs the real curl
# with the page's own settings against a local copy of the Openverse answer.
src=open('/home/claude/web-app/tests/masks.py').read()
exec(src[:src.index("from PIL import Image\nimport io,numpy as np\nwith sync")])
import base64,json,os,subprocess,re,glob
N=('coffee','flower','chelsea','astronaut','rocket')
class O(http.server.BaseHTTPRequestHandler):
  def do_GET(s):
    if '/v1/images/?' in s.path:
      seen.append(s.path);b=json.dumps({'results':[{'id':n,'title':n+' "x"\n','creator':'Ann <b>','license':'by-sa','license_version':'2.0','foreign_landing_url':'https://flickr.com/'+n,'url':f'https://img.test/{n}.jpg' if n!='rocket' else 'https://img.test/gone.jpg','thumbnail':f'https://img.test/{n}.jpg'} for n in N]+[{'id':'bad','url':'file:///etc/passwd','thumbnail':'http://img.test/coffee.jpg\noutput = "/tmp/evil"','title':None}]} if 'page=1&' in s.path else {'results':[]}).encode()
    else:
      f='/tmp/ph'+s.path
      if not os.path.exists(f):s.send_response(404);s.end_headers();return
      b=open(f,'rb').read()
    s.send_response(200);s.send_header('Content-Length',str(len(b)));s.end_headers();s.wfile.write(b)
  def log_message(s,*a):pass
seen=[];threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8790),O).serve_forever,daemon=True).start()
def run(cmd,text):
  text=re.sub(r'https://[^/"]+/','http://127.0.0.1:8790/',re.sub(r'proto.*\n','',text));r=subprocess.run(cmd,shell=True,input=text,capture_output=True,text=True);return {'stdout':r.stdout,'code':r.returncode}
DESK='''window.desk={install:{state:async()=>'installed'},os:{platform:async()=>'linux',tmpdir:async()=>'/tmp/gal'},fs:{readFile:async p=>{const s=await pyRead(p);if(!s)throw Error('ENOENT: x');return Uint8Array.from(atob(s),c=>c.charCodeAt(0))},rm:async p=>pyRm(p)},childProcess:{exec:async(c,o)=>pyRun(c,o.input)},app:{dock:{setIcon:async()=>{}}}};const u=claude.use;window.told=[];claude.use=async n=>n==='mcp'?{callTool:async(s,t,i)=>{if(t==='download_asset'){told.push(i.asset_id);return{}}return{payload:{results:['coffee','flower','rocket','chelsea','astronaut','coffee'].map((x,k)=>({id:'u'+k,short_description:x,width:3,height:2,blur_hash:'',user:{name:'Ann'},urls:{regular:'https://images.unsplash.com/'+x+'.jpg',small:'https://images.unsplash.com/'+x+'.jpg'},links:{html:'https://unsplash.com/photos/'+x,download:'https://unsplash.com/photos/x/download'}}))}}}}:n==='desktop'?(window.inBrowser?{install:{state:async()=>'available',request:async()=>'installed'}}:desk):u(n);'''
os.makedirs('/tmp/gal',exist_ok=True)
with sync_playwright() as p:
  br=p.chromium.launch()
  def page(extra=''):
    c=br.new_context(viewport={'width':1440,'height':900});pg=c.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    c.expose_function('pyRun',run);c.expose_function('pyRead',lambda f:base64.b64encode(open(f,'rb').read()).decode() if os.path.exists(f) else '');c.expose_function('pyRm',lambda f:os.path.exists(f) and os.remove(f))
    pg.add_init_script(MOCK+';'+extra+DESK);pg.goto('http://127.0.0.1:8777/');pg.locator('input[aria-label="Choose a photo"]').first.set_input_files('/tmp/DSCF1234.jpg');pg.get_by_text('Editing opportunities').wait_for(timeout=60000);pg.get_by_role('button',name='Visual references').click();return pg
  errs=[];pg=page('window.inBrowser=1;')
  pg.locator('input[aria-label="Choose reference photos"]').set_input_files([f'/tmp/ph/{n}.jpg' for n in N]);pg.wait_for_timeout(500)
  for _ in range(100):
    if pg.get_by_role('button',name='See the edit').count()==5:break
    pg.wait_for_timeout(300)
  print('5 uploads, edits',pg.get_by_role('button',name='See the edit').count(),'references',pg.locator('img[alt^="Reference "]').count(),'page kept',pg.get_by_label('Paste or drop a reference photo').count())
  print('browser: install offered',pg.get_by_role('button',name='Install as app').count());pg.screenshot(path='/tmp/g1.png')
  pg=page();pg.locator('main li img[alt^="coffee"]').wait_for(timeout=20000);print('gallery',pg.locator('main ul button img').count(),seen[0]);pg.screenshot(path='/tmp/g2.png')
  for n in ('coffee','flower','rocket'):pg.locator(f'main li img[alt^="{n}"]').click()
  pg.get_by_role('button',name='Use 3 photos').click()
  for _ in range(100):
    if pg.get_by_role('button',name='See the edit').count()==3:break
    pg.wait_for_timeout(300)
  print('used 3, edits',pg.get_by_role('button',name='See the edit').count(),[a for a in pg.locator('img[alt^="Reference "]').evaluate_all('x=>x.map(i=>i.alt)')],'temp files left',os.listdir('/tmp/gal'),'evil',os.path.exists('/tmp/evil'))
  pg.get_by_role('button',name='Show more').click();pg.wait_for_timeout(1500);print('more button after the last page',pg.get_by_role('button',name='Show more').count());pg.screenshot(path='/tmp/g3.png')
  pg.get_by_role('button',name='Unsplash',exact=True).click();pg.locator('main li img[alt="chelsea"]').wait_for(timeout=20000);pg.locator('main li img[alt="chelsea"]').click();pg.get_by_role('button',name='Use this photo').click();pg.wait_for_timeout(2500);print('Unsplash in the app, one click: references',pg.evaluate('document.querySelectorAll("img[alt^=\\"Reference \\"]").length'),'told Unsplash',pg.evaluate('told'));pg.get_by_role('button',name='Visual references').click();print('  in the list:',pg.locator('img[alt^="Reference chelsea"]').count())
  pg.evaluate("desk.childProcess.exec=async()=>{throw Error('EPERM: no')};0");pg.locator('#ref-search').fill('boats');pg.keyboard.press('Enter');pg.get_by_text('not allowed to fetch').wait_for();print('refusal explained')
  print(errs)
im=Image.new('RGB',(1440,900*3))
for i in range(3):im.paste(Image.open(f'/tmp/g{i+1}.png'),(0,900*i))
im.save('/tmp/g.png')
