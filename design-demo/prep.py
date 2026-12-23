import json,base64,io,numpy as np,onnxruntime as ort
from PIL import Image,ImageDraw
E='da/assets/examples/demo%02d.jpg'
P=[(16,'Sunset bikes',(.405,.45),(.41,.62),(.41,.3)),(1,'High street',(.79,.62),(.82,.55)),(11,'Alley cats',(.36,.2),(.42,.5),(.3,.08)),(2,'Sunflowers',(.36,.3),(.325,.36),(.375,.5)),(7,'Hoop',(.4,.3),(.35,.35)),(15,'Staircase',(.93,.87))]
R=[(4,'Moss and gold','moss forest glass ball golden light moody'),(12,'Ember petals','flower orange warm macro'),(14,'Teal glass','glass teal cool mirror bottles'),(6,'Iron bridge','bridge black and white contrast architecture'),(10,'Garden room','interior light window white'),(13,'Museum shelf','ceramic green museum'),(3,'Ochre still life','painting ochre warm still life'),(19,'Harvest field','painting field yellow summer'),(9,'Blue valley','illustration blue lake mountain')]
jb=lambda im,q=82:'data:image/jpeg;base64,'+base64.b64encode((lambda b:(im.save(b,'JPEG',quality=q),b.getvalue())[1])(io.BytesIO())).decode()
pb=lambda im:'data:image/png;base64,'+base64.b64encode((lambda b:(im.save(b,'PNG'),b.getvalue())[1])(io.BytesIO())).decode()
dep=ort.InferenceSession('/home/claude/motion/dl/q8all.onnx');W='/home/claude/models/work/'
enc=ort.InferenceSession(W+'sam_enc.onnx');dec=ort.InferenceSession(W+'sam_dec.onnx')
m,s=np.array([.485,.456,.406],'f'),np.array([.229,.224,.225],'f');photos=[];sheet=Image.new('RGB',(1500,1020))
for k,(n,name,*pts) in enumerate(P):
    full=Image.open(E%n).convert('RGB');im=full.copy();im.thumbnail((1500,1500))
    a=(np.asarray(full.resize((518,518),3),'f')/255-m)/s
    d=dep.run(None,{dep.get_inputs()[0].name:a.transpose(2,0,1)[None]})[0].squeeze();d=(d-np.percentile(d,1))/(np.percentile(d,99)-np.percentile(d,1));dp=Image.fromarray((np.clip(d,0,1)*255).astype('u1')).resize((384,int(384*im.height/im.width)),3)
    t=1024/max(full.size);w,h=round(full.width*t),round(full.height*t);x=np.zeros((1024,1024,3),'f');x[:h,:w]=(np.asarray(full.resize((w,h),3),'f')-[123.675,116.28,103.53])/[58.395,57.12,57.375]
    e=enc.run(None,{'x':x.transpose(2,0,1)[None]})[0];c=np.array([[p[0]*w,p[1]*h] for p in pts]+[[0,0]],'f')[None];l=np.array([[1]*len(pts)+[-1]],'f')
    M,S=dec.run(None,{'e':e,'c':c,'l':l,'m':np.zeros((1,1,256,256),'f'),'h':np.zeros(1,'f')});M=M.reshape(-1,256,256);S=S.ravel();b=1+int(S[1:].argmax()) if len(pts)<3 else int(S.argmax())
    g=M[b][:round(256*h/1024),:round(256*w/1024)];mk=Image.fromarray((np.clip(1/(1+np.exp(-g*2)),0,1)*255).astype('u1')).resize((480,round(480*h/w)),3)
    photos.append([name,jb(im),jb(dp,85),pb(mk.quantize(16).convert('L'))])
    v=im.resize((480,round(480*h/w)));v=Image.composite(Image.new('RGB',v.size,(255,80,70)),v,mk.point(lambda q:q//2));sheet.paste(v,((k%3)*500,(k//3)*510));sheet.paste(dp.resize((240,160)),((k%3)*500,(k//3)*510+335));print(name,S.round(2),b)
refs=[]
for n,name,tags in R:
    im=Image.open(E%n).convert('RGB');im.thumbnail((820,820));refs.append([name,jb(im,80),tags])
L=np.frombuffer(open('luts.bin','rb').read(),'u1').reshape(-1,1024,4)[...,:3];lut=pb(Image.fromarray(L.copy()))
out={'recipes':json.load(open('recipes.json')),'lut':lut,'photos':photos,'refs':refs};open('page/data.js','w').write('window.DATA='+json.dumps(out)+';\n');sheet.save('prep.jpg');print(L.shape,len(lut)/1e6,len(json.dumps(out))/1e6)
