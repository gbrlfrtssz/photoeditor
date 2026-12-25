# Motion is off: build with VITE_MOTION=on first. The Motion workspace and moving photos in the reel. Slow without a graphics card. Needs /tmp/ph and /home/claude/raw/xt4.RAF.
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
src=open('/home/claude/web-app/tests/video.py').read();src=src.replace("p.chromium.launch(args=[","p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',").replace("return {main_subject","if(p.includes('moving a virtual camera'))return {move:'still',distance:30,walk:10,wind:40,things:[{x:26,y:19,w:45,h:66}],why:'Só uma brisa.'};return {main_subject")
exec(src[:src.index("  B('Video').click()")]+"""
  def until(js,s,what):
    e=time.time()+s
    while time.time()<e:
      if pg.evaluate(js):return
      time.sleep(.3)
    print('TIMEOUT',what);pg.screenshot(path='/tmp/v/timeout.png')
  FREE="!document.querySelector('main:not([hidden]) .busy-bar')&&!/Filming/.test(document.querySelector('main:not([hidden])').innerText)"
  t=time.time();B('Video').click();pg.set_input_files('input[aria-label="Choose photos and clips"]',['/tmp/ph/flower.jpg','/tmp/DSCF1234.jpg']);idle();B('Quick cut').click();idle();[(pg.locator('[aria-label^="Shot 3,"]').click(),B('Remove shot').click()) for _ in range(pg.locator('[aria-label^="Shot "]').count()-2)]
  pg.get_by_role('tab',name='Look',exact=True).click();B('Make all photos move').click();time.sleep(1);until(FREE,400,'animate all');print('animated in %.0fs'%(time.time()-t),[x[-12:] for x in pg.locator('[aria-label^="Shot "]').all_inner_texts()],pg.locator('main:not([hidden]) [role=alert]').all_inner_texts())
  pg.locator('[aria-label^="Shot 2,"]').click();pg.wait_for_timeout(1500);print('panel',pg.get_by_text('This photo moves in 3D').count(),pg.locator('aside p').first.inner_text());pg.screenshot(path='/tmp/v/n1.png')
  pg.keyboard.press('Control+z');pg.wait_for_timeout(400);print('undo, 3D shots left',pg.get_by_text('3D',exact=True).count());pg.keyboard.press('Control+Shift+z');pg.wait_for_timeout(400);print('redo',pg.get_by_text('3D',exact=True).count())
  pg.locator('[aria-label^="Shot 1,"]').click();B('Change the movement').click();time.sleep(1);until("/brisa/.test(document.querySelector('main:not([hidden])').innerText)",120,'motion open');pg.wait_for_timeout(2500);pg.screenshot(path='/tmp/v/n2.png')
  print('frame',pg.locator('main:not([hidden]) [aria-pressed=true]').all_inner_texts(),'picked',pg.locator('main:not([hidden]) [role=radio][aria-checked=true]').all_inner_texts())
  pg.get_by_role('radio',name='Slide right').click();B('Use in the reel').click();time.sleep(1);until("!!document.querySelector('main:not([hidden]) section[aria-label=Timeline]')&&"+FREE,300,'back to reel');pg.wait_for_timeout(800);print('reel',pg.locator('[data-reel-info]').inner_text(),'3D',pg.get_by_text('3D',exact=True).count())
  B('Back to the still photo').click();pg.wait_for_timeout(400);print('still again',pg.get_by_text('3D',exact=True).count());pg.keyboard.press('Control+z');pg.wait_for_timeout(300)
  B('Export').click();t=time.time();B('Make the video').click();until("/Saved reel/.test(document.body.innerText)",200,'export');open('/tmp/v/reel3d.mp4','wb').write(blob('saved.data'));print('export %.0fs'%(time.time()-t))
  B('Photo').click();pg.set_input_files('input[aria-label="Choose a photo"]','/tmp/ph/coffee.jpg');U.opened(pg,'coffee.jpg');B('Motion').click();pg.wait_for_timeout(500);print('photos beside it',pg.locator('main:not([hidden]) .roll li').count())
  until(FREE,300,'photo in motion');pg.screenshot(path='/tmp/v/n4.png');pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(1500);print('w',pg.evaluate('document.documentElement.scrollWidth'));pg.screenshot(path='/tmp/v/n3.png')
  print([e for e in errs if 'GL Driver' not in e])
""")
