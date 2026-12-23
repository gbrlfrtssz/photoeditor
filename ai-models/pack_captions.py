"""Packs a worker and its files as scripts the page can load. Usage: pack.py <bundled worker> <folder with enc.onnx dec.onnx tokens> <public/ai>"""
import gzip,base64,json,sys
w,src,out=sys.argv[1:]
def put(name,text):open(f'{out}/{name}.js','w').write(f'(self.packs??={{}}).{name}={json.dumps(text)}')
put('hearing',open(w).read())
b=lambda x:base64.b64encode(gzip.compress(x,9)).decode()
e=b(open(src+'/enc.onnx','rb').read());d=b(open(src+'/dec.onnx','rb').read());h=len(d)//2
put('hear1',e);put('hear2',d[:h]);put('hear3',d[h:])
put('hear4',b('\n'.join(l.split()[0] for l in open(src+'/tokens.txt')).encode()))
print(len(e),h)
