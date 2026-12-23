# The installed app's Record button with a stand-in for the desktop API, and the install offer in a browser. Needs /tmp/v/rec.mp4 (made from ref.mp4 with still ends).
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
src=open('/home/claude/web-app/tests/video.py').read();exec(src[:src.index("  B('Video').click()")]+"""
  rec=base64.b64encode(open('/tmp/v/rec.mp4','rb').read()).decode()
  DESK='''(()=>{const u=claude.use;window.log=[];const D='C:\\\\\\\\Users\\\\\\\\G\\\\\\\\Videos',R=D+'\\\\\\\\Gravações de Tela';let made=0;
   const real={install:{state:async()=>'installed'},os:{platform:async()=>'win32'},app:{dock:{setIcon:async p=>{window.icon=p}}},window:{hide:async()=>log.push('hide'),show:async()=>log.push('show')},
    childProcess:{exec:async c=>{log.push(c);if(window.deny)throw new Error('EPERM: no');if(c.startsWith('powershell'))return{stdout:D+'\\\\r\\\\n',code:0};made=Date.now();return{stdout:'',code:0}}},
    fs:{readdir:async p=>p===D?[{name:'old.mp4',isFile:true},{name:'Gravações de Tela',isDirectory:true}]:p===R&&made&&Date.now()-made>2500&&!window.never?[{name:'Gravação 1.mp4',isFile:true}]:[],
     stat:async p=>p.includes('old')?{size:9,mtimeMs:5}:{size:Math.min(1000,Math.floor((Date.now()-made-2500)/2)),mtimeMs:Date.now()},readFile:async p=>{log.push('read '+p);return Uint8Array.from(atob(window.recB64),c=>c.charCodeAt(0))}}};
   claude.use=async n=>n==='desktop'?(window.mode==='web'?{install:{state:async()=>'available',request:async()=>{log.push('request');return'cancelled'}}}:real):u(n)})()'''
  def open_(mode,ua=None):
    c=br.new_context(viewport={'width':1440,'height':900},**({'user_agent':ua} if ua else {}));q=c.new_page();q.on('pageerror',lambda e:errs.append(str(e)[:300]));q.add_init_script(MOCK+';window.mode='+json.dumps(mode)+';'+DESK);q.goto(f'http://127.0.0.1:{PORT}/');q.get_by_role('button',name='Video',exact=True).click();q.set_input_files('input[aria-label="Choose photos and clips"]','/tmp/ph/coffee.jpg');q.wait_for_timeout(800);q.get_by_role('button',name='Quick cut',exact=True).click();q.locator('[aria-label^="Shot 1,"]').wait_for(timeout=60000);q.wait_for_timeout(1500);q.get_by_role('tab',name='Create').click();return q
  WIN='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36'
  q=open_('web',WIN);print('browser: install offered',q.get_by_role('button',name='Install as app').count(),'record',q.get_by_role('button',name='Record my screen').count());q.get_by_text('Record from here with one click').click();q.get_by_role('button',name='Install as app').click();print(q.evaluate('log'));q.screenshot(path='/tmp/v/c0.png')
  q=open_('app');q.evaluate('b=>{window.recB64=b}',rec);print('app icon',q.evaluate('(window.icon||"").length'));open('/tmp/v/icon.png','wb').write(base64.b64decode(q.evaluate('icon').split(',')[1]))
  q.get_by_role('button',name='Record my screen').click();q.get_by_text('Draw a box around').wait_for();q.screenshot(path='/tmp/v/c1.png');q.get_by_role('button',name='Use this part').wait_for(timeout=30000);q.get_by_text('still seconds').wait_for(timeout=30000);print('log',q.evaluate('log'))
  print('ends',[q.get_by_role('slider',name=n).input_value() for n in('Start','End')],'true 2.4 and about',2.4+13.9);q.screenshot(path='/tmp/v/c2.png')
  q.get_by_role('button',name='Use this part').click();q.locator('main:not([hidden]) .side img[alt^="Frames of"]').wait_for(timeout=60000);q.wait_for_timeout(1500);print(q.locator('main:not([hidden]) .side li span.num').all_inner_texts());q.screenshot(path='/tmp/v/c3.png')
  q.evaluate('window.never=1');q.get_by_role('button',name='Record my screen').click();q.get_by_text('Draw a box around').wait_for();q.get_by_role('button',name='Cancel').click();q.wait_for_timeout(300);print('cancelled, reference kept',q.get_by_role('button',name='Record my screen').count())
  q.evaluate('window.deny=1');q.get_by_role('button',name='Record my screen').click();q.wait_for_timeout(600);print('denied:',q.locator('main:not([hidden]) :text("not allowed")').all_inner_texts()[:1])
  print(errs)
""")
