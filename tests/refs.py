"""Picking a reference with a real mouse, keyboard and clipboard in a headed Chrome.
Run: xvfb-run -a -s "-screen 0 1900x950x24" python3 tests/refs.py   (after npx vite build)
The page is served as a sandboxed frame under the artifact's CSP; the Unsplash panel is a stand-in on another site."""
import ctypes, functools, http.server, os, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' blob:; worker-src blob: 'self'; img-src data: blob: 'self'; style-src 'self' 'unsafe-inline'; font-src data: 'self'; connect-src 'self' blob: data:; frame-src http://localhost:8804; sandbox allow-scripts allow-forms allow-popups"
class Page(http.server.SimpleHTTPRequestHandler):
  def end_headers(s): s.send_header('Content-Security-Policy', CSP); super().end_headers()
  def log_message(s, *a): pass
from PIL import Image; import io
def pic(n, fmt):
  b = io.BytesIO(); Image.open(f'/tmp/ph/{n}.jpg').convert('RGB').save(b, fmt); return b.getvalue()
PICS = {'/coffee.jpg': ('image/jpeg', pic('coffee', 'JPEG')), '/flower.avif': ('image/avif', pic('flower', 'AVIF'))}
class Other(http.server.BaseHTTPRequestHandler):
  def do_GET(s):
    if s.path in PICS: t, b = PICS[s.path]
    elif s.path == '/top': t, b = 'text/html', b'<body style="margin:0"><iframe id=a src="http://127.0.0.1:8803/" style="border:0;width:100vw;height:100vh"></iframe>'
    else: t, b = 'text/html', ('<body style="margin:0;background:#222;color:#fff">' + ''.join(f'<img src="http://127.0.0.1:8804{k}" width=200 height=150 style="object-fit:cover">' for k in PICS) + '<br><a href="https://www.pinterest.com/pin/1/">a text link</a> <input id=box></body>').encode()
    s.send_response(200); s.send_header('Content-Type', t); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
  def log_message(s, *a): pass
for port, h in ((8803, functools.partial(Page, directory=ROOT + '/dist')), (8804, Other)):
  threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', port), h).serve_forever, daemon=True).start()

X = ctypes.CDLL('libX11.so.6'); T = ctypes.CDLL('libXtst.so.6'); X.XOpenDisplay.restype = ctypes.c_void_p; X.XStringToKeysym.restype = ctypes.c_ulong
D = ctypes.c_void_p(X.XOpenDisplay(None))
def move(x, y): T.XTestFakeMotionEvent(D, -1, int(x), int(y), 0); X.XFlush(D); time.sleep(.03)
def btn(on, b=1): T.XTestFakeButtonEvent(D, b, on, 0); X.XFlush(D); time.sleep(.12)
def click(p, b=1): move(p[0] - 3, p[1]); move(*p); time.sleep(.1); btn(1, b); btn(0, b)
def key(*ns):
  cs = [X.XKeysymToKeycode(D, ctypes.c_ulong(X.XStringToKeysym(n.encode()))) for n in ns]
  for c in cs: T.XTestFakeKeyEvent(D, c, 1, 0)
  for c in cs[::-1]: T.XTestFakeKeyEvent(D, c, 0, 0)
  X.XFlush(D); time.sleep(.3)
def drag(a, b, hold=None):
  move(a[0] - 2, a[1]); move(*a); time.sleep(.2); btn(1)
  for i in range(1, 9): move(a[0] + i, a[1])
  for i in range(1, 26): move(a[0] + (b[0] - a[0]) * i / 25, a[1] + (b[1] - a[1]) * i / 25)
  time.sleep(.5); move(b[0] + 2, b[1]); time.sleep(.3)
  if hold: hold()
  btn(0); time.sleep(.5)

MOCK = '''if(location.port=='8803'){window.claude={use:async n=>({
 sample:{limits:async()=>({images:{}}),json:async(p)=>{await new Promise(r=>setTimeout(r,500));
  if(p.includes('Two photographs'))return {style_label:'Warm faded film',summary:'Mock summary.',transfer:{tone:.6}};
  return {main_subject:'Pagoda',lighting:'soft',search_queries:['hazy lake temple','faded film travel','moody asia architecture']}}},
 embed:{render:async(el,c)=>{const f=document.createElement('iframe');f.src='http://localhost:8804/panel';f.style='border:0;width:100%;height:240px;display:block';el.append(f);
  return{status:'live',update(){},remove(){f.remove()},onStatus(){}}}}}[n]??null)}}'''
with sync_playwright() as p:
  br = p.chromium.launch(headless=False, executable_path='/usr/bin/google-chrome', args=['--window-position=0,0', '--window-size=1250,920'])
  c = br.new_context(no_viewport=True); c.add_init_script(MOCK); top = c.new_page(); errs = []
  top.on('pageerror', lambda e: errs.append(str(e))); top.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
  top.goto('http://localhost:8804/top'); top.wait_for_timeout(1500)
  pg = next(f for f in top.frames if ':8803' in f.url)
  chrome = top.evaluate('screenY+outerHeight-innerHeight')
  shot = lambda n: top.screenshot(path=f'/tmp/refs_{n}.png')
  tray = pg.locator('[aria-label="Paste or drop a reference photo"]')
  def at(loc, fx=.5, fy=.5): b = loc.bounding_box(); return b['x'] + b['width'] * fx, b['y'] + b['height'] * fy + chrome
  def count(n):
    pg.wait_for_function('n=>document.querySelectorAll("img[alt^=\\"Reference \\"]").length===n', arg=n, timeout=15000)
  def refs(): pg.get_by_role('button', name='Visual references').click()
  pg.set_input_files('input[aria-label="Choose a photo"]', '/tmp/DSCF1234.jpg'); pg.get_by_role('button', name='Visual references').wait_for(timeout=20000); refs()
  pg.locator('iframe').wait_for(); top.wait_for_timeout(1500); shot('1_open')
  pg.get_by_text('Stay here to pick several').click()
  panel = pg.locator('iframe')
  photo = lambda i: (lambda b: (b['x'] + 60 + 200 * i, b['y'] + 60 + chrome))(panel.bounding_box())

  # 1. Click, right-click, Copy image, Ctrl+V, without moving the pointer off the photo or clicking a field.
  click(photo(0)); pg.get_by_text('Right-click the photo and choose Copy image').wait_for(); top.wait_for_timeout(500); shot('2_picked')
  click(photo(0), 3); time.sleep(.8); key('y'); time.sleep(1); click(at(tray)); key('Control_L', 'v'); count(1); print('1 copy in panel, click the field, Ctrl+V: ok')
  pg.get_by_text('See the edit').first.wait_for(timeout=20000); print('  edit made, view kept:', tray.count() == 1)

  # 2. Typing in the panel: the first key hands the keyboard back, one more click on the field and it stays.
  b = panel.bounding_box(); inner = next(f for f in top.frames if f.url.endswith('/panel')); box = inner.evaluate("(({x,y})=>({x,y}))(document.querySelector('#box').getBoundingClientRect())")
  click((b['x'] + box['x'] + 30, b['y'] + box['y'] + 10 + chrome)); time.sleep(.7); key('a'); click((b['x'] + box['x'] + 30, b['y'] + box['y'] + 10 + chrome)); time.sleep(.7); [key(k) for k in 'bcd']; print('2 typed in panel, letters kept:', inner.locator('#box').input_value()); 
  move(b['x'] + 20, b['y'] - 60 + chrome); move(b['x'] + 24, b['y'] - 60 + chrome); time.sleep(.8)
  assert inner.locator('#box').input_value() == 'abcd'
  print('  focus back when the pointer leaves:', pg.evaluate("document.activeElement.getAttribute('role')"))

  # 3. Drag from the panel in the same tab: Chrome refuses.
  drag(photo(0), at(tray)); time.sleep(1); print('3 drag from panel, references now:', pg.locator('img[alt^="Reference "]').count())

  # 4. Drag from another window, JPEG and AVIF. 5. A dragged link.
  c2 = br.new_context(no_viewport=True); q = c2.new_page(); s = c2.new_cdp_session(q)
  s.send('Browser.setWindowBounds', {'windowId': s.send('Browser.getWindowForTarget')['windowId'], 'bounds': {'left': 1260, 'top': 0, 'width': 600, 'height': 500}})
  q.goto('http://localhost:8804/panel'); q.wait_for_timeout(800); qx, qy = q.evaluate('[screenX+(outerWidth-innerWidth)/2,screenY+outerHeight-innerHeight]')
  drag((qx + 80, qy + 60), at(tray), lambda: shot('3_over')); count(2); print('4 window drag, JPEG: ok')
  drag((qx + 280, qy + 60), at(pg.locator('h2', has_text='Visual references'))); count(3); print('  window drag, AVIF, dropped outside the tray: ok')
  lb = q.locator('a').bounding_box(); drag((qx + lb['x'] + 20, qy + lb['y'] + 8), at(tray)); pg.get_by_text('only a link to pinterest.com').wait_for(timeout=5000); shot('4_link'); print('5 link explained: ok')
  try: pg.wait_for_function('[...document.querySelectorAll("button")].filter(b=>b.textContent=="See the edit").length==3', timeout=30000); print('6 three picks in a row, three edits: ok')
  except Exception as e: print('6 FAILED', e)

  # 7. Synthetic pastes: address, text, Google-style inline thumbnail, not a picture.
  def paste(js): pg.evaluate("s=>{const d=new DataTransfer();(new Function('d',s))(d);(document.activeElement||document.body).dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}", js)
  paste("d.setData('text/plain','https://images.unsplash.com/photo-1')"); pg.get_by_text('only a link to images.unsplash.com').wait_for()
  paste("d.setData('text/plain','hello')"); pg.get_by_text('holds text, not a photo').wait_for()
  paste("d.items.add(new File(['x'],'notes.pdf',{type:'application/pdf'}))"); pg.get_by_text('notes.pdf is not a picture').wait_for()
  paste("const c=document.createElement('canvas');c.width=c.height=90;c.getContext('2d').fillRect(0,0,50,90);d.setData('text/html','<img src=\"'+c.toDataURL('image/jpeg')+'\">')"); count(4); print('7 pastes explained, inline picture used: ok')
  pg.locator('#ref-search').fill('abc'); pg.locator('#ref-search').focus(); paste("d.setData('text/plain','zzz')"); time.sleep(.3); print('  text paste in the search field left alone:', pg.get_by_text('holds text').count() == 0)

  # 8. Default: one photo goes straight to the edit.
  pg.get_by_text('Stay here to pick several').click(); top.bring_to_front(); click(at(tray)); key('Control_L', 'v'); pg.get_by_role('button', name='Before / After').wait_for(timeout=20000); print('8 without Stay here, the edit opens: ok')
  refs(); shot('5_done')
  # 9. Phone width.
  m = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); m.add_init_script(MOCK); q = m.new_page(); q.goto('http://127.0.0.1:8803/')
  q.set_input_files('input[aria-label="Choose a photo"]', '/tmp/DSCF1234.jpg'); q.get_by_role('button', name='Visual references').click(); q.locator('iframe').wait_for(); q.wait_for_timeout(1000)
  q.locator('#ref-search').scroll_into_view_if_needed(); q.screenshot(path='/tmp/refs_6_phone.png'); print('9 phone width:', q.evaluate('document.documentElement.scrollWidth'))
  print('errors:', errs); br.close()
