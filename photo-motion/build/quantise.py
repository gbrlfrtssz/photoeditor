import onnx,onnx.inliner,onnxruntime as o,numpy as np,cv2,time,os,glob
from onnxruntime.quantization import quantize_dynamic,QuantType
from collections import Counter
m=onnx.inliner.inline_local_functions(onnx.load('depth_anything_v2_vits.onnx'));onnx.save(m,'in.onnx')
so=o.SessionOptions();so.graph_optimization_level=o.GraphOptimizationLevel.ORT_ENABLE_BASIC;so.optimized_model_filepath='opt.onnx';o.InferenceSession('in.onnx',so)
m=onnx.load('opt.onnx');print(Counter(n.op_type for n in m.graph.node),os.path.getsize('opt.onnx')/1e6)
for tag,kw in (('q8mm',dict(op_types_to_quantize=['MatMul'],per_channel=True,weight_type=QuantType.QInt8,extra_options={'MatMulConstBOnly':True})),('q8all',dict(op_types_to_quantize=['MatMul','Gemm','Conv'],weight_type=QuantType.QUInt8,extra_options={'MatMulConstBOnly':True}))):
    try:quantize_dynamic('opt.onnx',f'{tag}.onnx',**kw);print(tag,os.path.getsize(f'{tag}.onnx')/1e6)
    except Exception as e:print(tag,'ERR',str(e)[:300])
def run(s,f):
    im=cv2.cvtColor(cv2.imread(f),cv2.COLOR_BGR2RGB)
    x=(cv2.resize(im,(518,518),interpolation=cv2.INTER_AREA)/255.-[.485,.456,.406])/[.229,.224,.225];t=time.time();y=s.run(None,{s.get_inputs()[0].name:x.transpose(2,0,1)[None].astype('f')})[0].squeeze();return y,time.time()-t
so=o.SessionOptions();so.intra_op_num_threads=1
S={k:o.InferenceSession(k+'.onnx',so) for k in('opt','q8mm','q8all') if os.path.exists(k+'.onnx')}
rows=[]
for f in sorted(glob.glob('/tmp/ph/*.jpg'))+['/tmp/DSCF1234.jpg','/tmp/raw_xt4_out.jpg']:
    r=[cv2.resize(cv2.imread(f),(260,260))];ref=None
    for k,s in S.items():
        y,t=run(s,f);n=(y-y.min())/(y.max()-y.min());ref=n if ref is None else ref;print(os.path.basename(f),k,'%.2fs'%t,'corr %.4f mae %.4f'%(np.corrcoef(ref.ravel(),n.ravel())[0,1],abs(ref-n).mean()));r.append(cv2.cvtColor(cv2.resize((n*255).astype('u1'),(260,260)),cv2.COLOR_GRAY2BGR))
    rows.append(np.hstack(r))
cv2.imwrite('/tmp/depths.png',np.vstack(rows))
