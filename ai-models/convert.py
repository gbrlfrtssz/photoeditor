import sys,torch,numpy as np,onnxruntime as o,os,warnings;warnings.filterwarnings('ignore')
sys.path.insert(0,'/home/claude/models/ms')
from onnxruntime.quantization import quantize_dynamic,QuantType
W='/home/claude/models/work/'
def ex(m,a,n,i,out,**k):
    torch.onnx.export(m,a,W+n+'.onnx',input_names=i,output_names=out,opset_version=17,dynamo=False,**k);print(n,os.path.getsize(W+n+'.onnx')/1e6)
g=torch.jit.load('/home/claude/models/migan_traced.pt',map_location='cpu').eval();x=torch.rand(1,4,512,512)-.5
with torch.no_grad():ex(g,(x,),'migan',['x'],['y'])
y=g(x).detach().numpy();y2=o.InferenceSession(W+'migan.onnx').run(None,{'x':x.numpy()})[0];print('migan max diff',abs(y-y2).max(),y.min(),y.max())
from mobile_sam import sam_model_registry
from mobile_sam.utils.onnx import SamOnnxModel
s=sam_model_registry['vit_t'](checkpoint='/home/claude/models/mobile_sam.pt').eval()
im=torch.rand(1,3,1024,1024)
with torch.no_grad():
    ex(s.image_encoder,(im,),'sam_enc',['x'],['e'])
    e=s.image_encoder(im);e2=o.InferenceSession(W+'sam_enc.onnx').run(None,{'x':im.numpy()})[0];print('enc diff',abs(e.numpy()-e2).max(),e.shape)
    d=SamOnnxModel(s,return_single_mask=False)
    class D(torch.nn.Module):
        def __init__(z):super().__init__();z.d=d
        def forward(z,e,c,l,m,h):
            d=z.d;sp=d._embed_points(c,l);de=d._embed_masks(m,h);ma,sc=d.model.mask_decoder.predict_masks(image_embeddings=e,image_pe=d.model.prompt_encoder.get_dense_pe(),sparse_prompt_embeddings=sp,dense_prompt_embeddings=de);return ma,sc
    ex(D(),(e,torch.rand(1,3,2)*1024,torch.tensor([[1.,0.,-1.]]),torch.zeros(1,1,256,256),torch.tensor([0.])),'sam_dec',['e','c','l','m','h'],['masks','scores'],dynamic_axes={'c':{1:'n'},'l':{1:'n'}})
for n,t in (('migan',['Conv']),('sam_enc',['MatMul','Gemm','Conv']),('sam_dec',['MatMul','Gemm'])):
    try:quantize_dynamic(W+n+'.onnx',W+n+'_q.onnx',op_types_to_quantize=t,weight_type=QuantType.QUInt8);print(n,'q',os.path.getsize(W+n+'_q.onnx')/1e6)
    except Exception as ex_:print(n,'ERR',str(ex_)[:200])
