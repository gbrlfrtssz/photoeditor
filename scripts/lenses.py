import xml.etree.ElementTree as E,glob,json,re
L=[];C={}
f=lambda v:float(v) if v else 0.
r5=lambda v:float('%.5g'%v)
for p in sorted(glob.glob('lensfun/data/db/*.xml')):
  for n in E.parse(p).getroot():
    if n.tag=='camera':
      m=[x.text for x in n.findall('model') if not x.get('lang')][0];mk=n.find('maker').text;C[re.sub('[^a-z0-9]','',(m if m.lower().startswith(mk.lower()) else mk+m).lower())]=f(n.find('cropfactor').text)
    if n.tag=='lens':
      cal=n.find('calibration')
      if cal is None:continue
      ms=[x.text for x in n.findall('model') if not x.get('lang')]
      en=[x.text for x in n.findall('model') if x.get('lang')=='en']
      t=(n.find('type').text if n.find('type') is not None else 'rectilinear')
      if not ms:continue
      ar=n.find('aspect-ratio');a=1.5
      if ar is not None:
        a=eval(ar.text.replace(':','/')) if ':' in ar.text else float(ar.text)
      D=[];T=[];V={}
      for x in cal:
        fo=f(x.get('focal'))
        if x.tag=='distortion':
          if x.get('model')=='ptlens':D.append([fo,f(x.get('a')),f(x.get('b')),f(x.get('c'))])
          elif x.get('model')=='poly3':D.append([fo,0,f(x.get('k1')),0])
        elif x.tag=='tca':
          if x.get('model')=='linear':T.append([fo,f(x.get('kr') or 1),0,0,f(x.get('kb') or 1),0,0])
          else:T.append([fo,f(x.get('vr') or 1),f(x.get('cr')),f(x.get('br')),f(x.get('vb') or 1),f(x.get('cb')),f(x.get('bb'))])
        elif x.tag=='vignetting' and x.get('model')=='pa':
          k=(fo,f(x.get('aperture')));d=f(x.get('distance') or 1000)
          if k not in V or V[k][0]<=d:V[k]=(d,f(x.get('k1')),f(x.get('k2')),f(x.get('k3')))
      if not(D or T or V):continue
      mk=n.find('maker').text
      name=(en or ms)[0]
      if not name.lower().startswith(mk.lower().split()[0]):name=mk.replace(' Optical Co','')+' '+name
      e={'n':name,'k':sorted({re.sub('[^a-z0-9]','',m.lower()) for m in ms+en}),'c':f(n.find('cropfactor').text),'m':[m.text for m in n.findall('mount')]}
      if a!=1.5:e['a']=r5(a)
      for k,v in(('d',D),('t',T)):
        if v:e[k]=[[r5(z) for z in q] for q in sorted(v)]
      if V:e['v']=[[r5(k[0]),r5(k[1])]+[float('%.3g'%z) for z in v[1:]] for k,v in sorted(V.items())]
      L.append(e)
print(len(L),len(C))
# only what is needed: apertures in whole stops are close enough
s=json.dumps({'lenses':L,'cameras':C},separators=(',',':'))
open('public/lenses.js','w').write('/* From the Lensfun database, CC BY-SA 3.0, lensfun.github.io. Made smaller by scripts/lenses.py. */\nwindow.__lenses='+s)
print(len(s)/1e6)
print([l['n'] for l in L if 'Fujifilm X' in l['m']][:200:9])
