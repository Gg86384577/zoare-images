# bot 角色的形狀怎麼來的（要加新造型才用得到，app 本身不需要這些檔）
#
#   準備：Python 3.13 的虛擬環境，裝 bpy（Blender 的 Python 版）、pillow、numpy、scipy、OpenEXR
#   1. 在 modern.py 加一個造型（函式回傳兩眼的位置），檔頭有寫法
#   2. python render.py out 代號1,代號2 48 320 2      （all＝全部；每個約 1 分鐘，一次開兩三個平行跑）
#   3. python pack.py out ../../media/bots            （包成 app 用的 webp，並印出 js/data/figures.js 要加的那一行）
#   顏色和材質不在這裡：由 app/js/core/figure.js 在手機上即時算。
import sys, time, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
import modern as mod
out=sys.argv[1]; os.makedirs(out,exist_ok=True); ids=list(mod.CH) if sys.argv[2]=="all" else sys.argv[2].split(",")
samples,res,over=[int(x) for x in (sys.argv[3:6]+["32","288","2"][len(sys.argv)-3:])][:3]
for id in ids:
    if id not in mod.CH: continue
    t=time.time(); s=reset(); s.render.threads=int(os.environ.get("THREADS","2")); m=Zones(); studio2(s); camera(s); setup2(samples,res,over)
    try: f=mod.CH[id]["fn"](m)
    except (Exception,SystemExit) as e: print("FAIL",id,type(e).__name__,e,flush=True); continue
    P=lambda q: tuple(round(v,4) for v in project(q)); x,y,z=f["p"]; g=f["gap"]
    l,r=P((x-g/2,y,z)),P((x+g/2,y,z))
    s.render.filepath=f"{out}/{id}.exr"; bpy.ops.render.render(write_still=True)
    d=layers2(f"{out}/{id}.exr",over); np.savez_compressed(f"{out}/{id}.npz",**{k:v.astype(np.float16) for k,v in d.items()}); os.remove(f"{out}/{id}.exr")
    a=d["a"][...,0]; ys,xs=np.where(a>.02)
    json.dump(dict(id=id,name=mod.CH[id]["name"],kind=mod.CH[id]["kind"],eye=f.get("eye","dark"),ex=[l[0],r[0]],ey=(l[1]+r[1])/2,size=f["size"],box=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())],res=res),open(f"{out}/{id}.json","w"),ensure_ascii=False)
    print(id,round(time.time()-t,1),flush=True)
