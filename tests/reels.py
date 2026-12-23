# The reels demo: style videos to a style sheet, storyboard, captions from real speech, effects, changes in words, export. Needs /home/claude/ref/{talk,style}.mp4, /tmp/ph and /tmp/v.
import http.server,threading,functools,time,base64,subprocess,json,sys,os
from playwright.sync_api import sync_playwright
PORT=8811;CSP="default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; worker-src blob: 'self'; img-src data: blob: 'self'; media-src data: blob:; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; sandbox allow-scripts allow-forms allow-popups"
class H(http.server.SimpleHTTPRequestHandler):
  def end_headers(s):s.send_header('Content-Security-Policy',CSP);super().end_headers()
  def log_message(s,*a):pass
class S(http.server.ThreadingHTTPServer):
  def handle_error(s,*a):pass
threading.Thread(target=S(('127.0.0.1',PORT),functools.partial(H,directory='/home/claude/web-app/dist-reels')).serve_forever,daemon=True).start()
SHEET={"name":"Passo a passo","summary":"Abre com um gancho. Cada frase vira um corte.","rules":["Gancho no primeiro segundo","Corte seco a cada ideia","Texto curto no topo"],"texts":True,"words":"Short titles.","style":"bold","anim":"rise","place":"top","fit":"fill","captions":"mark","effects":70}
PLAN={"shots":[{"n":1,"seconds":1.6,"motion":"in","enter":"cut","fit":"fill","x":50,"y":50,"zoom":1,"note":"Abre forte"},{"n":6,"seconds":13.5,"from":0,"enter":"zoom","fit":"fill","note":"A fala explica"},{"n":2,"seconds":1,"enter":"whip","motion":"left","note":"Detalhe"},{"n":3,"seconds":1,"enter":"flash","note":"Cor"},{"n":4,"seconds":2,"enter":"cut","note":"Fecha"}],"words":[{"text":"Duas semanas no Japão","shot":0,"shots":1,"style":"bold","anim":"rise","place":"top"},{"text":"Até a próxima","shot":4,"shots":1}],"track":"Slow walk","caption":"Japão.","tags":["japan"],"music":"calma","why":"Abre no quadro mais forte e deixa a fala inteira."}
STEPS={"reply":"Deixei o título maior e troquei a última transição.","steps":[{"op":"text","line":1,"set":{"size":150}},{"op":"shot","shot":999,"set":{"enter":"fade"}},{"op":"shot","shot":1,"set":{"motion":"out","seconds":2}},{"op":"captions","set":{"many":1}},{"op":"sound","effects":90}]}
MOCK='''window.asked=[];window.claude={use:async n=>({sample:{limits:async()=>({images:{}}),json:async(p,o)=>{asked.push([p,(o.images||[]).map(i=>i.size)]);if(p.includes('style sheet: ')||p.includes('Write their style sheet')){window.sheets=o.images;return %s}if(p.includes('speech recogniser'))return {lines:JSON.parse(p.split('\\n').find(l=>l.startsWith('[')))};if(p.includes('You edit short'))return %s;if(p.includes('asks for a change'))return %s;return {}}},downloads:{save:async r=>{window.saved=r}}}[n]??null)}'''%(json.dumps(SHEET),json.dumps(PLAN),json.dumps(STEPS))
ph=['/tmp/ph/'+f for f in ('coffee.jpg','flower.jpg','rocket.jpg','chelsea.jpg','astronaut.jpg')]
with sync_playwright() as p:
  br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
  def page(w,h,**k):
    pg=br.new_context(viewport={'width':w,'height':h},**k).new_page();pg.errs=[]
    pg.on('console',lambda m:pg.errs.append(m.text[:300]) if m.type=='error' else None);pg.on('pageerror',lambda e:pg.errs.append('PAGE '+str(e)[:400]));pg.add_init_script(MOCK);pg.goto(f'http://127.0.0.1:{PORT}/');return pg
  pg=page(1440,900);B=lambda n:pg.get_by_role('button',name=n,exact=True)
  def idle(s=240):
    pg.wait_for_timeout(250);seen=set();e=time.time()+s
    while time.time()<e:
      b=pg.locator('.busy-bar:visible + p');t=b.first.inner_text() if b.count() else ''
      if not t and not pg.locator('.busy-bar:visible').count():return seen
      seen.add(''.join(c for c in t if not c.isdigit()));pg.wait_for_timeout(200)
    print('STILL BUSY',seen)
  def alert():return pg.locator('[role=alert]:visible').all_inner_texts()
  pg.wait_for_timeout(700);pg.screenshot(path='/tmp/v/q0.png')
  pg.set_input_files('input[aria-label="Choose photos and clips"]',ph+['/home/claude/ref/talk.mp4']);idle();print('files',pg.locator('[aria-label="Your files"] li').count(),alert())
  pg.get_by_label('Paste links to reels you like').fill('https://www.instagram.com/reel/AAA/ https://www.instagram.com/reel/BBB/');pg.keyboard.press('Enter');print('links',pg.locator('[aria-label="Links to record"] li').count())
  t=time.time();pg.set_input_files('input[aria-label="Choose style videos"]',['/tmp/v/ref.mp4','/home/claude/ref/style.mp4']);idle();print('style videos',pg.locator('img[alt^="Frames of"]').count(),'%.0fs'%(time.time()-t),'links left',pg.locator('[aria-label="Links to record"] li').count(),alert())
  pg.get_by_label('Someone talks: write captions').check();pg.get_by_label('What the reel is about').fill('Duas semanas no Japão, calmo');pg.screenshot(path='/tmp/v/q1.png')
  t=time.time();B('Make the storyboard').click();s=idle(400);print('to the storyboard %.0fs'%(time.time()-t),alert());[print('   ',x) for x in s]
  pg.wait_for_timeout(2500);pg.screenshot(path='/tmp/v/q2.png');print('scenes',pg.locator('[aria-label^="Scene "]').count(),'| sheets sent',pg.evaluate('sheets.length'),'| saved styles',pg.evaluate("(()=>{try{return JSON.parse(localStorage.getItem('reel-styles')).length}catch(e){return 'blocked: '+e.name}})()"))
  print('SPEECH',pg.locator('[aria-label="Scene 2"]').inner_text().split('“')[-1][:400])
  B('Move scene 4 earlier').click();B('Lengthen scene 1').click();pg.get_by_label('Text on scene 3').fill('Uma flor')
  t=time.time();B('Make the reel').click();idle();pg.wait_for_timeout(600);print('made %.0fs'%(time.time()-t),pg.locator('[data-reel-info]').inner_text(),alert(),[x.split(', ',1)[1] for x in pg.locator('[aria-label^="Shot "]').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')])
  pg.locator('[aria-label^="Shot 3,"]').click();pg.wait_for_timeout(700);pg.screenshot(path='/tmp/v/q3.png')
  pg.get_by_role('tab',name='Captions').click();pg.wait_for_timeout(300);pg.screenshot(path='/tmp/v/q4.png');c=pg.locator('input[aria-label^="Caption at"]');print('captions',c.evaluate_all('e=>e.map(x=>x.getAttribute("aria-label").slice(11)+" "+x.value)'))
  c.first.fill('Primeiro, você precisa de MUITO café');pg.keyboard.press('Enter');pg.wait_for_timeout(300);print('edited:',c.first.input_value())
  pg.get_by_label('Ask for a change').fill('deixa o título maior');pg.keyboard.press('Enter');idle();pg.wait_for_timeout(400);print('reply',pg.locator('.dock [role=status]').inner_text(),alert());pg.locator('[aria-label^="Text: "]').first.click();pg.wait_for_timeout(300);print('title size',pg.get_by_label('Size value').input_value());pg.screenshot(path='/tmp/v/q5.png')
  pg.mouse.click(640,60);pg.keyboard.press('Control+z');pg.wait_for_timeout(300);pg.locator('[aria-label^="Text: "]').first.click();print('undone, size',pg.get_by_label('Size value').input_value())
  B('Play').click();pg.wait_for_timeout(3000);print('playing at',pg.locator('[data-clock]').inner_text());B('Pause').click()
  B('Export').click();t=time.time();B('Make the video').click();pg.get_by_text('Saved reel.mp4').wait_for(timeout=400000);print('export %.0fs'%(time.time()-t))
  open('/tmp/v/reels.mp4','wb').write(base64.b64decode(pg.evaluate("async()=>{const u=new Uint8Array(await saved.data.arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}")))
  print(pg.errs)
  if len(sys.argv)>1:sys.exit()
  # A talk with long silences: the pauses go, the words stay.
  subprocess.run('ffmpeg -v error -y -i /home/claude/ref/talk.mp4 -filter_complex "[0:v]trim=0:3.4,setpts=PTS-STARTPTS[a];[0:v]trim=3.4:8,setpts=PTS-STARTPTS[b];color=c=gray:s=540x1170:r=30:d=3[g];[0:a]atrim=0:3.4,asetpts=PTS-STARTPTS[x];[0:a]atrim=3.4:8,asetpts=PTS-STARTPTS[y];anullsrc=r=44100:cl=stereo:d=3[n];[a]scale=540:1170,setsar=1[a1];[b]scale=540:1170,setsar=1[b1];[a1][x][g][n][b1][y]concat=n=3:v=1:a=1[v][o]" -map "[v]" -map "[o]" -pix_fmt yuv420p -c:v libx264 /tmp/v/pause.mp4',shell=True,check=True)
  pg=page(1440,900);pg.set_input_files('input[aria-label="Choose photos and clips"]',['/tmp/v/pause.mp4','/tmp/ph/coffee.jpg']);idle();pg.get_by_label('Someone talks: write captions').check();pg.get_by_label('Language spoken').select_option('pt')
  pg.evaluate("window.claude={use:async n=>n==='sample'?{}:null}") ;B('Quick cut').click();idle();pg.get_by_role('tab',name='Captions').click();B('Write captions').click();idle();print('pause clip',alert(),pg.locator('input[aria-label^="Caption at"]').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label").slice(11)+" "+x.value)'))
  pg.locator('[aria-label^="Shot 1,"]').click();[B('One beat longer').click() for _ in range(26)];i=pg.locator('[data-reel-info]').inner_text();pg.get_by_role('tab',name='Captions').click();B('Cut the pauses out').click();pg.wait_for_timeout(500);print('pauses',i,'->',pg.locator('[data-reel-info]').inner_text(),[x.split(', ',1)[1] for x in pg.locator('[aria-label^="Shot "]').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')],pg.errs)
  pg=page(390,844,has_touch=True);pg.wait_for_timeout(500);pg.screenshot(path='/tmp/v/q6.png',full_page=False);pg.set_input_files('input[aria-label="Choose photos and clips"]',ph);idle();B('Make the storyboard').click();idle();pg.wait_for_timeout(1200);pg.screenshot(path='/tmp/v/q7.png');B('Make the reel').click();idle();pg.wait_for_timeout(500);pg.screenshot(path='/tmp/v/q8.png');print('phone width',pg.evaluate('document.documentElement.scrollWidth'),alert(),pg.errs)
