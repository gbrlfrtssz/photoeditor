import onnx,numpy as np,os,sys
from onnx import numpy_helper as nh,helper as H
def wq(src,dst):
    m=onnx.load(src);g=m.graph;ini={i.name:i for i in g.initializer};
    for n in list(g.node): # constants that hold weights
        if n.op_type=='Constant' and n.attribute[0].name=='value':
            a=nh.to_array(n.attribute[0].t)
            if a.size>1024 and a.dtype==np.float32:g.initializer.append(nh.from_array(a,n.output[0]));ini[n.output[0]]=g.initializer[-1];g.node.remove(n)
    use={}
    for n in g.node:
        for k,i in enumerate(n.input):use.setdefault(i,[]).append((n,k))
    new=[];c=0
    for name,t in list(ini.items()):
        a=nh.to_array(t)
        if a.dtype!=np.float32 or a.size<1024 or a.ndim<2:continue
        ns=use.get(name,[])
        n,k=ns[0] if ns else (None,0)
        ax=0
        if n is not None and n.op_type=='MatMul':ax=a.ndim-1
        elif n is not None and n.op_type=='ConvTranspose':ax=1
        elif n is not None and n.op_type=='Gemm':ax=0 if any(x.name=='transB' and x.i for x in n.attribute) else 1
        r=tuple(i for i in range(a.ndim) if i!=ax);s=np.maximum(np.abs(a).max(r),1e-8)/127;sh=[1]*a.ndim;sh[ax]=-1
        q=np.clip(np.round(a/s.reshape(sh)),-127,127).astype('i1')
        g.initializer.remove(t);g.initializer.extend([nh.from_array(q,name+'_q'),nh.from_array(s.astype('f'),name+'_s'),nh.from_array(np.zeros(len(s),'i1'),name+'_z')])
        new.append(H.make_node('DequantizeLinear',[name+'_q',name+'_s',name+'_z'],[name],axis=ax));c+=1
    old=list(g.node);del g.node[:];g.node.extend(new+old);onnx.save(m,dst);print(dst,c,os.path.getsize(dst)/1e6)
for n in('migan','sam_enc','sam_dec'):wq(n+'.onnx',n+'_q.onnx')
