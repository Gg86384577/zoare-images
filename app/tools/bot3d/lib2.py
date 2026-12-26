# 現代版：外形極簡，材質在 app 裡即時算（霧面、果凍、幻彩、金屬）。這裡只算外形資料：法線、柔光、遮蔽、透明度、分區
from lib import *
import bmesh
from lib import _link, _flat

def base_mat(name, idx, albedo=.8, rough=.5):
    """idx：0 主體（可換色）、1 主體深一階、2 白、3 深色玻璃、4 主色亮光（會發光的小東西）"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (albedo,)*3 + (1,); b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = 0; b.inputs["Coat Weight"].default_value = 0
    a = nt.nodes.new("ShaderNodeOutputAOV"); a.aov_name = "zone"
    a.inputs["Color"].default_value = ((1,0,0,1),(0,1,0,1),(0,0,1,1),(0,0,0,1),(1,1,0,1))[idx]
    return m

class Zones:
    def __init__(s):
        s.body = base_mat("body",0); s.deep = base_mat("deep",1); s.white = base_mat("white",2); s.glass = base_mat("glass",3); s.glow = base_mat("glow",4)

def studio2(s):
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (1,1,1,1); bg.inputs[1].default_value = .42
    softbox((-3.2,-4.6,5.6),(0,0,1),4.6,420,(1,1,1)); softbox((4.8,-3.6,2.0),(0,0,.9),4.6,70,(1,1,1)); softbox((0,3.6,4.0),(0,0,1.2),3.4,190,(1,1,1))

def setup2(samples=32, res=320, over=2):
    s = bpy.context.scene; s.render.resolution_x = s.render.resolution_y = res*over; s.render.film_transparent = True
    s.cycles.samples = samples; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .015; s.cycles.use_denoising = False; s.cycles.max_bounces = 3
    s.view_settings.view_transform = "Standard"; vl = s.view_layers[0]
    for k in ("use_pass_combined","use_pass_diffuse_direct","use_pass_diffuse_indirect","use_pass_normal"): setattr(vl,k,True)
    a = vl.aovs.add(); a.name = "zone"; a.type = "COLOR"
    im = s.render.image_settings; im.media_type = "MULTI_LAYER_IMAGE"; im.file_format = "OPEN_EXR_MULTILAYER"; im.color_depth = "16"; im.exr_codec = "ZIP"

def layers2(exr, over=2):
    import OpenEXR
    f = OpenEXR.File(exr, separate_channels=True); ch = {}
    for part in f.parts: ch.update(part.channels)
    def get(key, comps):
        out = []
        for c in comps:
            n = [x for x in ch if x.endswith(f"{key}.{c}")]
            if not n: raise SystemExit(f"no {key}.{c} in {list(ch)}")
            out.append(np.asarray(ch[n[0]].pixels, dtype=np.float32))
        return np.stack(out, -1)
    A = np.clip(get("Combined","A"),0,1); L = (get("Diffuse Direct","RGB")+get("Diffuse Indirect","RGB")).mean(-1,keepdims=True); N = get("Normal","XYZ"); Z = get("zone","RGB")
    # 世界法線 → 鏡頭看出去：x 右、y 上、z 朝鏡頭
    R3 = np.array(bpy.context.scene.camera.matrix_world.to_3x3()); Nc = N @ R3
    def down(x): h,w = x.shape[:2]; return x.reshape(h//over,over,w//over,over,-1).mean((1,3))
    return dict(a=down(A), L=down(L), N=down(Nc*A), Z=down(Z))

# ---------------------------------------------------------------- 現代外形的零件
def superball(loc, r, e=.5, mat=None, seg=128, e2=None):
    """超橢球：e=1 是球，越小越方（圓角方塊）；e2 是上下方向"""
    e2 = e if e2 is None else e2; rx,ry,rz = r; bm = bmesh.new(); rings=[]
    sp = lambda x,p: math.copysign(abs(x)**p, x)
    n = seg//2
    for i in range(1,n):
        v = -math.pi/2+math.pi*i/n; rings.append([bm.verts.new((rx*sp(math.cos(v),e2)*sp(math.cos(u),e), ry*sp(math.cos(v),e2)*sp(math.sin(u),e), rz*sp(math.sin(v),e2))) for u in (2*math.pi*j/seg for j in range(seg))])
    lo = bm.verts.new((0,0,-rz)); hi = bm.verts.new((0,0,rz))
    for a,b in zip(rings,rings[1:]):
        for j in range(seg): bm.faces.new((a[j],a[(j+1)%seg],b[(j+1)%seg],b[j]))
    for j in range(seg): bm.faces.new((lo,rings[0][(j+1)%seg],rings[0][j])); bm.faces.new((hi,rings[-1][j],rings[-1][(j+1)%seg]))
    me = bpy.data.meshes.new("sq"); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new("sq",me); bpy.context.collection.objects.link(o); o.location = loc
    return _link(o,mat)

def _in(P,Q):
    """哪些點在輪廓裡（奇偶規則）"""
    x,y = Q[:,0],Q[:,1]; r = np.zeros(len(Q),bool)
    for (x1,y1),(x2,y2) in zip(P,np.roll(P,-1,0)):
        c = (y1>y)!=(y2>y)
        if c.any(): r ^= c & (x < (x2-x1)*(y-y1)/((y2-y1) or 1e-12)+x1)
    return r

def smin_outline(circles, k=.12, n=420, r0=None):
    """幾個圓融在一起的輪廓（雲朵）：從中心往外找邊界"""
    out=[]; cx,cz=np.mean([c[0] for c in circles]),np.mean([c[1] for c in circles])
    for i in range(n):
        a=2*math.pi*i/n; lo,hi=0,3
        def f(r):
            x,z=cx+r*math.cos(a),cz+r*math.sin(a); d=[math.hypot(x-c[0],z-c[1])-c[2] for c in circles]
            return -k*math.log(sum(math.exp(-q/k) for q in d))
        r=2.4
        while r>0 and f(r)>0: r-=.02
        lo,hi=r,r+.02
        for _ in range(12):
            m=(lo+hi)/2; lo,hi=(m,hi) if f(m)<0 else (lo,m)
        out.append((cx+lo*math.cos(a),cz+lo*math.sin(a)))
    return out

def puff(outline, depth=.62, mat=None, center=(0,0,1.0), edge=.42, power=2.2, res=190):
    """把一個平面輪廓吹成胖胖的：離邊越遠越厚（像靠墊），正面平順；邊緣的點剛好落在輪廓上，不會有鋸齒"""
    from scipy import ndimage
    P = np.array(outline,dtype=np.float64); lo = P.min(0)-.10; hi = P.max(0)+.10; S = (hi-lo).max(); st = S/res; nx = int((hi[0]-lo[0])/st)+2; nz = int((hi[1]-lo[1])/st)+2
    gx,gz = np.meshgrid(lo[0]+np.arange(nx)*st, lo[1]+np.arange(nz)*st); Q = np.stack([gx.ravel(),gz.ravel()],1)
    inside = _in(P,Q).reshape(nz,nx)
    # 到輪廓的真正距離（對每一段線算最近點）
    A = P; B = np.roll(P,-1,0); AB = B-A; ll = np.maximum((AB**2).sum(1),1e-12); best = np.full(len(Q),1e9); near = np.zeros_like(Q)
    for i in range(len(A)):
        t = np.clip(((Q-A[i])@AB[i])/ll[i],0,1)[:,None]; c = A[i]+AB[i]*t; dd = ((Q-c)**2).sum(1); m = dd<best; best[m] = dd[m]; near[m] = c[m]
    d = np.sqrt(best).reshape(nz,nx); near = near.reshape(nz,nx,2); sd = np.where(inside,d,-d)
    ds = ndimage.gaussian_filter(np.where(inside,d,0),2.2); f = np.clip(sd/(edge*.35),0,1); dd = d*(1-f)+ds*f      # 中間的稜線磨平
    t = np.clip(dd/edge,0,1); h = np.where(inside,depth*(1-(1-t)**power)**(1/power),0)
    use = sd > -st*1.05; bm = bmesh.new(); idx = {}
    for j in range(nz):
        for i in range(nx):
            if not use[j,i]: continue
            if sd[j,i] < st*.35: x,z = near[j,i]; v = bm.verts.new((center[0]+x,center[1],center[2]+z)); idx[i,j] = (v,v)
            else: x,z = gx[j,i],gz[j,i]; idx[i,j] = (bm.verts.new((center[0]+x,center[1]-h[j,i],center[2]+z)),bm.verts.new((center[0]+x,center[1]+h[j,i]*.8,center[2]+z)))
    def quad(vs):
        u = []
        for v in vs:
            if v not in u: u.append(v)
        if len(u) >= 3:
            try: bm.faces.new(u)
            except ValueError: pass
    for j in range(nz-1):
        for i in range(nx-1):
            q = [(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
            if all(p in idx for p in q): quad([idx[p][0] for p in q]); quad([idx[p][1] for p in q][::-1])
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=st*.12)
    me = bpy.data.meshes.new("puff"); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new("puff",me); bpy.context.collection.objects.link(o)
    k = o.modifiers.new("k","SMOOTH"); k.iterations = 3; k.factor = .5
    return _link(o,mat)

def polar(fn, n=360): return [(fn(2*math.pi*i/n)*math.cos(2*math.pi*i/n), fn(2*math.pi*i/n)*math.sin(2*math.pi*i/n)) for i in range(n)]

def rpoly(pts, r, n=16):
    """多邊形，角磨圓（半徑 r）"""
    out=[]; k=len(pts)
    for i in range(k):
        a,b,c=[Vector((*pts[(i+d)%k],0)) for d in (-1,0,1)]; u=(a-b).normalized(); v=(c-b).normalized(); ang=u.angle(v); t=r/math.tan(ang/2); t=min(t,(a-b).length*.49,(c-b).length*.49); rr=t*math.tan(ang/2)
        cen=b+(u+v).normalized()*(rr/math.sin(ang/2)); p0=b+u*t; p1=b+v*t; a0=math.atan2(p0.y-cen.y,p0.x-cen.x); a1=math.atan2(p1.y-cen.y,p1.x-cen.x); d=(a1-a0+math.pi)%(2*math.pi)-math.pi
        for j in range(n+1): w=a0+d*j/n; out.append((cen.x+rr*math.cos(w),cen.y+rr*math.sin(w)))
    return out
