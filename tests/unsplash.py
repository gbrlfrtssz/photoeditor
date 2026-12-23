# The Unsplash list where the panel cannot run (phones), and a search that finds nothing at first.
import sys;sys.path.insert(0,'/home/claude/web-app/tests');import ui as U
src=open('/home/claude/web-app/tests/masks.py').read()
exec(src[:src.index("from PIL import Image\nimport io,numpy as np\nwith sync")])
import json
H=['L=Lp{q-pIU-;_NtRM{tRogj@axRk','L.NmA|Rlxvaf_NWEW=WXx]n~M_oc','L87nIBNHD,t50is,tOWBZzkBs*bH','LfIE|fw@Iqt6?wxZofofIq%L%1az']
res=[{'id':str(i),'short_description':'stone temple with lit spires at night','blur_hash':H[i%4],'width':[5907,5049,3305,3300][i%4],'height':[3938,3456,3669,2201][i%4],'user':{'name':'Michael Hart'},'urls':{'regular':'https://images.unsplash.com/photo-'+str(i)+'?w=1080','small':'https://images.unsplash.com/coffee.jpg'},'links':{'html':'https://unsplash.com/photos/x'+str(i),'download':'https://unsplash.com/photos/x/download'}} for i in range(12)]
EX=lambda embed:"const u=claude.use;window.asked=[];claude.use=async n=>n==='mcp'?{callTool:async(s,t,i)=>{asked.push(i.query);return{payload:{results:i.query.split(' ').length>2?[]:%s}}}}:n==='embed'?%s:u(n);"%(json.dumps(res),embed)
with sync_playwright() as p:
  br=p.chromium.launch()
  for name,embed,o in (('phone, no panel','null',dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)),('phone, panel never answers','new Promise(()=>{})',dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)),('computer','u(n)',dict(viewport={'width':1440,'height':900}))):
    c=br.new_context(**o);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(MOCK+';'+EX(embed));pg.goto('http://127.0.0.1:8777/');pg.locator('input[aria-label="Choose a photo"]').first.set_input_files('/tmp/DSCF1234.jpg');pg.locator('.head p.name').wait_for(state='attached',timeout=60000);U.refs(pg);pg.wait_for_timeout(5000)
    print(name,'| asked',pg.evaluate('asked'),'| list',pg.locator('ul[aria-label="Unsplash results"] li').count(),'| panel text',pg.locator('.layer').get_by_text('[Unsplash results').count(),'| width',pg.evaluate('document.documentElement.scrollWidth'),errs,'| open to copy',pg.get_by_text('Open to copy',exact=True).count(),pg.get_by_text('Open to copy',exact=True).first.get_attribute('href') if name=='computer' else '')
    if name=='computer':pg.screenshot(path='/tmp/u2.png')
    if 'no panel' in name:pg.locator('ul[aria-label="Unsplash results"]').scroll_into_view_if_needed();pg.screenshot(path='/tmp/u1.png')
