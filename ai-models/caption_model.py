"""Makes the caption model from the sherpa-onnx export of OpenAI Whisper base (MIT): the word table goes to 8 bits, and the attention that tells when each word was spoken becomes an output.
Usage: conv.py <folder with base-decoder.int8.onnx> <out.onnx>"""
import onnx,numpy as np,sys
from onnx import numpy_helper as nh,helper as H,TensorProto as T
m=onnx.load(sys.argv[1]+'/base-decoder.int8.onnx');g=m.graph
t=next(i for i in g.initializer if i.name=='textDecoder.token_embedding.weight');a=nh.to_array(t);s=np.maximum(np.abs(a).max(1),1e-8)/127;q=np.clip(np.round(a/s[:,None]),-127,127).astype('i1')
g.initializer.remove(t);g.initializer.extend([nh.from_array(q,'table'),nh.from_array(s.astype('f')[:,None],'table_scale')])
new=[]
for n in g.node:
  if n.op_type=='Identity' and n.input[0]==t.name:continue
  if n.op_type=='Gather' and n.input[0]==t.name:
    new+=[H.make_node('Gather',['table','tokens'],['row_q'],axis=0),H.make_node('Gather',['table_scale','tokens'],['row_s'],axis=0),H.make_node('Cast',['row_q'],['row_f'],to=T.FLOAT),H.make_node('Mul',['row_f','row_s'],[n.output[0]])];continue
  if n.op_type=='MatMul' and n.input[0]=='onnx::MatMul_4544':
    new+=[H.make_node('DynamicQuantizeLinear',[n.input[1]],['xq','xs','xz']),H.make_node('MatMulInteger',['table','xq','','xz'],['li']),H.make_node('Cast',['li'],['lf'],to=T.FLOAT),H.make_node('Mul',['lf','xs'],['l1']),H.make_node('Mul',['l1','table_scale'],[n.output[0]])];continue
  new.append(n)
HEADS={3:[1],4:[2,3,7],5:[1,2,4,6]};parts=[]
for L,h in HEADS.items():
  g.initializer.append(nh.from_array(np.array(h,'i8'),f'heads{L}'));new.append(H.make_node('Gather',[f'/Softmax_{2*L+1}_output_0',f'heads{L}'],[f'pick{L}'],axis=1));parts.append(f'pick{L}')
new+=[H.make_node('Concat',parts,['picked'],axis=1),H.make_node('ReduceMean',['picked'],['attention'],axes=[1],keepdims=0)]
del g.node[:];g.node.extend(new);g.output.append(H.make_tensor_value_info('attention',T.FLOAT,['a','b','c']))
onnx.checker.check_model(m);onnx.save(m,sys.argv[2])
