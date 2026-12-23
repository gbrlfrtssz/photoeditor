# A reference reel with known cuts: what is measured, what is copied, feedback, undo. Needs /tmp/v/ref.mp4 and ref.json.
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
src=open('/home/claude/web-app/tests/video.py').read();exec(src[:src.index("  B('Video').click()")]+"""
  truth=json.load(open('/tmp/v/ref.json'))
  B('Video').click();pg.set_input_files('input[aria-label="Choose photos and clips"]',ph);idle()
  t=time.time();pg.set_input_files('input[aria-label="Choose a reference video"]','/tmp/v/ref.mp4');B('Use this part').wait_for();pg.wait_for_timeout(2500);B('Use this part').click();idle();print('read in %.1fs'%(time.time()-t),pg.locator('text=BPM >> visible=true').all_inner_texts());pg.screenshot(path='/tmp/v/r1.png')
  open('/tmp/v/refsheet.jpg','wb').write(blob('refsheet'))
  t=time.time();B('Create the reel in this style').click();pg.wait_for_timeout(500);idle();print('made in %.1fs'%(time.time()-t),pg.locator('[data-reel-info]').inner_text());
  m=json.loads(pg.evaluate("(p=>p.match(/REFERENCE, measured: (.*)/)[1])(asked.at(-1)[0])"));x=0
  for i,c in enumerate(m):
    w=truth[i] if i<len(truth) else None;print(i,round(x,2),c['motion'],c['enter'],'| true',w and [round(w[0],2),w[1],w[2]]);x+=c['seconds']
  print('beats',[l.split(', ')[-1] for l in pg.locator('[aria-label^="Shot "]').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')]);pg.screenshot(path='/tmp/v/r2.png')
  pg.get_by_role('button',name='Tip').click();pg.locator('#reel-tip').click();pg.keyboard.type('ta bom?');B('Ask Claude for feedback').click();idle();open('/tmp/v/reelsheet.jpg','wb').write(blob('reelsheet'));pg.wait_for_timeout(300);pg.get_by_text('Texto maior').scroll_into_view_if_needed();pg.screenshot(path='/tmp/v/r3.png')
  B('Remake the reel with this feedback').click();pg.wait_for_timeout(500);idle();print('feedback sent',pg.evaluate("asked.at(-1)[0].includes('Corte a foto 3: Ela repete')"))
  for i in range(2):pg.get_by_role('button',name='Undo').click();idle();pg.wait_for_timeout(400)
  print('undone',pg.locator('[data-reel-info]').inner_text())
  pg.get_by_role('button',name='Technique').click();B('Copy only its cuts, without AI').click();idle();print('no AI',pg.locator('[data-reel-info]').inner_text())
  B('Export').click();t=time.time();B('Make the video').click();pg.get_by_text('Saved reel.mp4').wait_for(timeout=300000);open('/tmp/v/reelref.mp4','wb').write(blob('saved.data'));print('export %.0fs'%(time.time()-t))
  pg.set_input_files('input[aria-label="Choose another reference video"]','/tmp/v/refmute.mp4');B('Use this part').wait_for();pg.wait_for_timeout(2500);B('Use this part').click();idle();print('mute',pg.locator('main:not([hidden]) .side p.num').all_inner_texts())
  pg.set_input_files('input[aria-label="Choose another reference video"]','/tmp/v/hevc.mp4');pg.wait_for_timeout(1500);print('hevc',pg.get_by_text('cannot play this video').count(),B('Use this part').is_disabled());B('Cancel').click()
  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(400);print('w',pg.evaluate('document.documentElement.scrollWidth'))
  print(errs)
""")
