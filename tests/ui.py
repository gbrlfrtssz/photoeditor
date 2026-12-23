"""Where things are in the editor, for the other tests."""
import re
def _b(pg,n):return pg.get_by_role('button',name=n,exact=True)
def settle(pg):
  pg.locator('.fly').wait_for(state='detached')
  for _ in range(60):
    if not pg.locator('.edit:not([hidden])[inert]').count():break
    pg.wait_for_timeout(100)
def shut(pg):
  if pg.locator('.edit:not([hidden])[data-side=true] .shut').count():pg.locator('.edit:not([hidden]) .shut').click();pg.wait_for_timeout(450)
def layer(pg):
  if pg.locator('.layer').count():pg.locator('.layer .top .icon-btn').click()
def tab(pg,n):
  settle(pg);layer(pg)
  if pg.evaluate('innerWidth')<=820:shut(pg)
  pg.get_by_role('tab',name=n,exact=True).locator('visible=true').click()
def side(pg,n):
  b=pg.locator('.tabs button[aria-expanded]:visible',has_text=n)
  if b.get_attribute('aria-expanded')!='true':b.click();pg.wait_for_timeout(450)
def refs(pg):
  settle(pg)
  if pg.locator('.layer[aria-label="Find references"]').count():return
  tab(pg,'References');_b(pg,'Find or add').click()
def films(pg):tab(pg,'Looks');pg.get_by_role('button',name=re.compile('^All .* films')).click()
def adjust(pg):tab(pg,'Light');side(pg,'All controls')
def masks(pg):tab(pg,'Masks');side(pg,'Mask tools')
def analysis(pg,ms=60000):settle(pg);layer(pg);side(pg,'AI analysis');pg.get_by_text('Editing opportunities').wait_for(timeout=ms)
def reference(pg):tab(pg,'References');side(pg,'Reference details')
def film(pg):tab(pg,'Looks');side(pg,'Film details')
def opened(pg,name):pg.locator(f'.head p.name[title="{name}"]').wait_for(timeout=60000);settle(pg)
def view(pg,n):
  """compare, side or edited"""
  layer(pg);c,s=_b(pg,'Before and after'),_b(pg,'Side by side')
  for b,k in((c,'compare'),(s,'side')):
    if (b.get_attribute('aria-pressed')=='true')!=(k==n):b.click()
