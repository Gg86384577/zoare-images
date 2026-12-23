# render.py 的結果 → app 用的檔：每個造型一張灰階 webp，8 格：朝向 x、朝向 y、柔光、透明度｜深一階、深色玻璃、發光、（空）
import sys, os, json, glob
import numpy as np
from PIL import Image
from scipy import ndimage
src, out = sys.argv[1], sys.argv[2]; S = 288; Q = 93
os.makedirs(out, exist_ok=True); tot = 0; rows = []; KIND = {"幾何": "shape", "動物": "animal", "科技": "tech"}
def norm(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-6)
def load(d,id):
    z=np.load(f"{d}/{id}.npz"); a=np.clip(z["a"].astype(np.float32),0,1); k=np.maximum(a,1e-3)
    N=norm(z["N"].astype(np.float32)/k); L=z["L"].astype(np.float32)/k; Z=np.clip(z["Z"].astype(np.float32)/k,0,1)
    w=ndimage.gaussian_filter(a,(2.0,2.0,0)); L=ndimage.gaussian_filter(L*a,(2.0,2.0,0))/np.maximum(w,1e-3)   # 柔光本來就很平，順一下就沒有雜點
    return dict(a=a,N=N,L=L,Z=Z),json.load(open(f"{d}/{id}.json"))
def fill(x,a):
    """透明的地方填成旁邊的值，壓縮時邊邊才不會髒"""
    m=(a>.5).astype(np.float32); w=x*m; k=m.copy(); r=x.copy(); done=m>0
    for s in (2,4,8,16):
        bw=ndimage.gaussian_filter(w,s); bk=ndimage.gaussian_filter(k,s); q=(~done)&(bk>1e-3); r[q]=(bw/np.maximum(bk,1e-6))[q]; done=done|q
    r[~done]=.5; return r
def rs(x): return np.asarray(Image.fromarray(x.astype(np.float32),"F").resize((S,S),Image.LANCZOS))
for id in sorted(os.path.basename(p)[:-5] for p in glob.glob(f"{src}/*.json")):
    D,j=load(src,id); a=D["a"][...,0]; N,L,Z=D["N"],D["L"][...,0],D["Z"]
    glow=np.minimum(Z[...,0],Z[...,1]); body=np.clip(Z[...,0]-glow,0,1); deep=np.clip(Z[...,1]-glow,0,1); glass=np.clip(1-body-deep-glow-Z[...,2],0,1)
    ch=[fill(N[...,0]*.5+.5,a),fill(N[...,1]*.5+.5,a),fill(np.clip(L/1.3,0,1),a),a,fill(deep,a),fill(glass,a),fill(glow,a),np.zeros_like(a)]
    T=np.zeros((S*2,S*4),np.uint8)
    for i,c in enumerate(ch): T[(i//4)*S:(i//4+1)*S,(i%4)*S:(i%4+1)*S]=np.clip(rs(c)*255+.5,0,255).astype(np.uint8)
    p=f"{out}/{id}.webp"; Image.fromarray(T).convert("RGB").save(p,quality=Q,method=6); n=os.path.getsize(p); tot+=n; rows.append((n,id))
print(len(rows),"個",round(tot/1024),"KB",sorted(rows)[-4:])
for n, id in rows:
    j = json.load(open(f"{src}/{id}.json")); r = lambda x: round(x, 3)
    print(f'  {{ id: "{id}", name: "{j["name"]}", kind: "{KIND[j["kind"]]}", eye: "{j["eye"]}", ex: [{r(j["ex"][0])}, {r(j["ex"][1])}], ey: {r(j["ey"])}, size: {r(j["size"])} }},')
