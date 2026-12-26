# 3D 角色的共用零件：材質、燈光、鏡頭、基本形狀、算圖、拆成兩層（可染色的底＋固定顏色和亮光）
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

RES = 320

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "cycles" not in bpy.context.preferences.addons: bpy.ops.preferences.addon_enable(module="cycles")
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "FIXED"; s.render.threads = 3
    return s

# ---------------------------------------------------------------- 材質
def _principled(name, color, rough=.38, coat=.55, coat_rough=.12, sss=.0, metallic=0, spec=.5, mask=0.0, emit=None, emit_strength=0, alpha=1, transmission=0, ior=1.45):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    b.inputs["IOR"].default_value = ior
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (.25, .22, .2)
        b.inputs["Subsurface Scale"].default_value = .35
    if transmission: b.inputs["Transmission Weight"].default_value = transmission
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = emit_strength
    aov = nt.nodes.new("ShaderNodeOutputAOV"); aov.aov_name = "tint"; aov.inputs["Value"].default_value = mask
    return m

def srgb(h):
    h = h.lstrip("#"); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

class Mats:
    """tint＝之後可以換顏色的地方（算圖時是淺灰），deep＝同一個顏色深一階，pale＝同一個顏色淡一階，其他是固定的顏色"""
    def __init__(s):
        g = dict(coat=1, coat_rough=.07)
        s.tint = _principled("tint", (.8, .8, .8), rough=.46, mask=1.0, **g)
        s.deep = _principled("deep", (.50, .50, .50), rough=.46, mask=1.0, **g)
        s.pale = _principled("pale", (.86, .85, .84), rough=.5, mask=.42, coat=.6, coat_rough=.12)
        s.white = _principled("white", srgb("#fffaf4"), rough=.45, coat=.8, coat_rough=.1)
        s.cream = _principled("cream", srgb("#fff0dc"), rough=.5, coat=.6, coat_rough=.12)
        s.dark = _principled("dark", srgb("#2b2a3a"), rough=.3, **g)
        s.black = _principled("black", srgb("#17171f"), rough=.16, coat=1, coat_rough=.04)
        s.pink = _principled("pink", srgb("#ff9fb8"), rough=.45, coat=.7, coat_rough=.1)
        s.blush = _principled("blush", srgb("#ffc9d6"), rough=.48, coat=.6, coat_rough=.12)
        s.orange = _principled("orange", srgb("#ff9a35"), rough=.4, **g)
        s.yellow = _principled("yellow", srgb("#ffd24a"), rough=.4, **g)
        s.green = _principled("green", srgb("#62d184"), rough=.42, **g)
        s.leaf = _principled("leaf", srgb("#3fbf6c"), rough=.42, **g)
        s.brown = _principled("brown", srgb("#8a5636"), rough=.4, **g)
        s.caramel = _principled("caramel", srgb("#8f4a1d"), rough=.2, coat=1, coat_rough=.04)
        s.clay = _principled("clay", srgb("#d9774a"), rough=.5, coat=.5, coat_rough=.15)
        s.waffle = _principled("waffle", srgb("#e8a95c"), rough=.5, coat=.5, coat_rough=.15)
        s.red = _principled("red", srgb("#ff5560"), rough=.34, **g)
        s.blue = _principled("blue", srgb("#58a8ff"), rough=.34, **g)
        s.sky = _principled("sky", srgb("#a9e2ff"), rough=.12, coat=1, coat_rough=.03)
        s.lilac = _principled("lilac", srgb("#c3a6ff"), rough=.4, **g)
        s.gold = _principled("gold", srgb("#ffc94d"), rough=.22, coat=1, coat_rough=.04, metallic=.35)
        s.nori = _principled("nori", srgb("#26332c"), rough=.55, coat=.3)
        s.metal = _principled("metal", srgb("#cfd6e6"), rough=.2, metallic=.7, coat=.6)
        s.glass = _principled("glass", srgb("#171c38"), rough=.06, coat=1, coat_rough=.02)
        s.glow = _principled("glow", srgb("#9ef3ff"), emit=srgb("#7fe9ff"), emit_strength=1.0, coat=0)

# ---------------------------------------------------------------- 形狀
def _link(o, mat, smooth=True):
    if mat: o.data.materials.append(mat)
    if smooth and o.type == "MESH":
        for p in o.data.polygons: p.use_smooth = True
    return o

def ball(loc=(0,0,0), scale=(1,1,1), mat=None, rot=(0,0,0), seg=64):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg//2, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = scale if hasattr(scale, "__len__") else (scale,)*3
    return _link(o, mat)

def rbox(loc=(0,0,0), size=(1,1,1), r=.2, mat=None, rot=(0,0,0), seg=10):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("b", "BEVEL"); b.width = r; b.segments = seg; b.limit_method = "NONE"
    return _link(o, mat)

def cyl(loc=(0,0,0), r=1, h=1, mat=None, rot=(0,0,0), r2=None, bevel=.1, seg=64):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=h, location=loc, rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r2, depth=h, location=loc, rotation=rot)
    o = bpy.context.object
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 8; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40)
    return _link(o, mat)

def torus(loc=(0,0,0), R=1, r=.1, mat=None, rot=(0,0,0), scale=(1,1,1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=72, minor_segments=24, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = scale
    return _link(o, mat)

def tube(points, r=.05, mat=None, radii=None, res=24):
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 8; c.use_fill_caps = True; c.resolution_u = res
    sp = c.splines.new("NURBS" if len(points) > 3 else "POLY") if False else c.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for i, p in enumerate(points):
        bp = sp.bezier_points[i]; bp.co = p; bp.handle_left_type = bp.handle_right_type = "AUTO"
        if radii: bp.radius = radii[i]
    o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o)
    if mat: c.materials.append(mat)
    ends = [ball(points[0], r * (radii[0] if radii else 1), mat, seg=24), ball(points[-1], r * (radii[-1] if radii else 1), mat, seg=24)]
    return [o, *ends]

def poly(outline, depth=.4, mat=None, loc=(0,0,0), rot=(math.pi/2,0,0), bevel=.12, puff=0, seg=8):
    """一個平面輪廓（x,z）拉出厚度、邊邊磨圓；puff＞0 會鼓起來像氣球"""
    c = bpy.data.curves.new("p", "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = depth / 2; c.bevel_depth = bevel; c.bevel_resolution = seg
    sp = c.splines.new("POLY"); sp.points.add(len(outline) - 1); sp.use_cyclic_u = True
    for i, (x, y) in enumerate(outline): sp.points[i].co = (x, y, 0, 1)
    o = bpy.data.objects.new("p", c); bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = rot
    if mat: c.materials.append(mat)
    return o

def to_mesh(o):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    return bpy.context.object

def fuse(objs, voxel=.028, smooth=10, factor=.7, mat=None):
    """把幾塊黏成一塊、接縫磨圓：像一體成形的軟膠"""
    ms = [to_mesh(o) for o in _flat(objs)]
    bpy.ops.object.select_all(action="DESELECT")
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    r = o.modifiers.new("r", "REMESH"); r.mode = "VOXEL"; r.voxel_size = voxel; r.use_smooth_shade = True
    k = o.modifiers.new("k", "SMOOTH"); k.iterations = smooth; k.factor = factor
    o = to_mesh(o)
    if mat:
        o.data.materials.clear(); o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
    return o

def _flat(x):
    out = []
    for y in (x if isinstance(x, (list, tuple)) else [x]):
        out += _flat(y) if isinstance(y, (list, tuple)) else [y]
    return out

def mirror(fn): return [fn(1), fn(-1)]

def group(objs, loc=(0,0,0), rot=(0,0,0), scale=1):
    e = bpy.data.objects.new("g", None); bpy.context.collection.objects.link(e)
    for o in _flat(objs): o.parent = e
    e.location = loc; e.rotation_euler = rot; e.scale = (scale,)*3 if not hasattr(scale, "__len__") else scale
    return e

# ---------------------------------------------------------------- 燈光與鏡頭
def area(loc, target, size, power, color=(1,1,1), sy=None):
    d = bpy.data.lights.new("a", "AREA"); d.energy = power; d.color = color; d.size = size
    if sy: d.shape = "RECTANGLE"; d.size_y = sy
    o = bpy.data.objects.new("a", d); bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o

def softbox(loc, target, size, power, color=(1,1,1), gloss=True, sy=None):
    o = area(loc, target, size, power, color)
    o.data.shape = "ELLIPSE" if sy else "DISK"
    if sy: o.data.size_y = sy
    o.visible_glossy = gloss
    return o

def studio(s, key=1.0, rim=1.0):
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ"); ramp = nt.nodes.new("ShaderNodeValToRGB"); mp = nt.nodes.new("ShaderNodeMapRange")
    mp.inputs["From Min"].default_value = -1; mp.inputs["From Max"].default_value = 1
    nt.links.new(tc.outputs["Generated"], sep.inputs[0]); nt.links.new(sep.outputs["Z"], mp.inputs["Value"]); nt.links.new(mp.outputs[0], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0])
    ramp.color_ramp.elements[0].color = (.30, .27, .42, 1); ramp.color_ramp.elements[0].position = .2
    ramp.color_ramp.elements[1].color = (.74, .78, .92, 1); ramp.color_ramp.elements[1].position = .9
    bg.inputs[1].default_value = .56
    softbox((-3.0, -4.4, 5.2), (0, 0, .95), 1.7, 400*key, (1, .97, .93), sy=2.3)                # 主光：左上；身上那一塊亮光就是它
    softbox((5.0, -4.4, 2.4), (0, 0, .9), 4.6, 105*key, (.88, .92, 1), gloss=False)             # 補光：右邊，不留反光
    softbox((0, -5.5, 1.0), (0, 0, .9), 5.0, 55*key, (1, .97, .97), gloss=False)                # 正面淡淡一層，臉才清楚
    softbox((3.6, 2.9, 3.2), (0, 0, 1.0), 1.8, 380*rim, (.80, .88, 1), sy=3.0)                  # 邊光：右後，冷
    softbox((-3.8, 2.8, 2.0), (0, 0, .9), 1.4, 210*rim, (1, .86, .93), sy=2.6)                  # 邊光：左後，粉

def camera(s, center=(0, 0, 1.08), span=2.72, pitch=7, dist=12):
    c = bpy.data.cameras.new("c"); o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o)
    p = math.radians(pitch); v = Vector((0, -math.cos(p), math.sin(p))) * dist
    o.location = Vector(center) + v; o.rotation_euler = (-v).to_track_quat("-Z", "Y").to_euler()
    c.sensor_width = 36; c.lens = 36 * dist / span
    s.camera = o
    return o

def setup(samples=96, res=RES, over=2):
    s = bpy.context.scene
    s.render.resolution_x = s.render.resolution_y = res * over; s.render.resolution_percentage = 100
    s.render.film_transparent = True
    s.cycles.samples = samples; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .02
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 6; s.cycles.sample_clamp_indirect = 3
    s.view_settings.view_transform = "Standard"
    vl = s.view_layers[0]
    for k in ("use_pass_combined", "use_pass_diffuse_direct", "use_pass_diffuse_indirect", "use_pass_diffuse_color", "use_pass_glossy_direct", "use_pass_glossy_indirect", "use_pass_glossy_color", "use_pass_emit"): setattr(vl, k, True)
    a = vl.aovs.add(); a.name = "tint"; a.type = "VALUE"
    im = s.render.image_settings
    try: im.media_type = "MULTI_LAYER_IMAGE"
    except Exception: pass
    im.file_format = "OPEN_EXR_MULTILAYER"; im.color_depth = "16"; im.exr_codec = "ZIP"

# ---------------------------------------------------------------- 算圖 → 兩層
def render(path):
    s = bpy.context.scene; s.render.filepath = path; bpy.ops.render.render(write_still=True)

def _enc(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - .055)

def layers(exr, over=2):
    import OpenEXR
    f = OpenEXR.File(exr, separate_channels=True); ch = {}
    for part in f.parts: ch.update(part.channels)
    names = list(ch)
    def get(key, comps):
        out = []
        for c in comps:
            n = [x for x in names if x.endswith(f"{key}.{c}")]
            if not n: raise SystemExit(f"no pass {key}.{c}; have {names}")
            out.append(np.asarray(ch[n[0]].pixels, dtype=np.float32))
        return np.stack(out, -1)
    A = get("Combined", "RGBA")
    rgb, a = A[..., :3], np.clip(A[..., 3:4], 0, 1)
    L = (get("Diffuse Direct", "RGB") + get("Diffuse Indirect", "RGB")) * get("Diffuse Color", "RGB") / .8
    G = (get("Glossy Direct", "RGB") + get("Glossy Indirect", "RGB")) * get("Glossy Color", "RGB")
    M = get("tint", "X") if any(x.endswith("tint.X") for x in names) else get("tint", "V")
    # 縮小到成品尺寸（平均）：等於多取樣，也把雜訊壓掉
    def down(x):
        h, w = x.shape[:2]; return x.reshape(h // over, over, w // over, over, -1).mean((1, 3))
    return dict(rgb=down(rgb), a=down(a), L=down(L), G=down(G), M=down(M))


def project(p):
    """世界座標 → 圖上的比例位置（0–1，左上是 0,0）"""
    s = bpy.context.scene; bpy.context.view_layer.update()
    v = world_to_camera_view(s, s.camera, Vector(p)); return (float(v.x), float(1 - v.y))

def feet(m, x=.34, z=.13, y=-.1, r=(.24,.31,.15), mat=None):
    return [ball((sx*x, y, z), r, mat) for sx in (1,-1)]


# ---------------------------------------------------------------- 再一批零件
def chain(points, radii, n=10, squash=(1, 1, 1), seg=40):
    """沿著一條折線（會自動順成曲線）放一串球，黏起來就是圓頭的耳朵、角、尾巴、觸手"""
    P = [Vector(p) for p in points]; out = []; k = len(P) - 1
    def at(t):
        if k == 1: return P[0].lerp(P[1], t)
        x = t * k; i = min(int(x), k - 1); u = x - i
        p0 = P[max(i-1, 0)]; p1 = P[i]; p2 = P[i+1]; p3 = P[min(i+2, k)]
        return .5 * ((2*p1) + (p2-p0)*u + (2*p0-5*p1+4*p2-p3)*u*u + (3*p1-p0-3*p2+p3)*u*u*u)
    R = list(radii); kr = len(R) - 1
    for j in range(n + 1):
        t = j / n; x = t * kr; i = min(int(x), kr - 1); r = R[i] + (R[i+1] - R[i]) * (x - i)
        p = at(t); out.append(ball(tuple(p), (r*squash[0], r*squash[1], r*squash[2]), None, seg=seg))
    return out

def one(objs, mat, voxel=.022, smooth=6, factor=.6):
    return fuse(objs, voxel=voxel, smooth=smooth, factor=factor, mat=mat)

def dome(p, r, n=1): return p

def on(body, u, v, lift=0):
    """橢球 body=((cx,cy,cz),(rx,ry,rz)) 表面上的一點：u 左右角度、v 上下角度（度），正面是 0,0"""
    (cx, cy, cz), (rx, ry, rz) = body; a, b = math.radians(u), math.radians(v)
    x, y, z = math.sin(a)*math.cos(b), -math.cos(a)*math.cos(b), math.sin(b)
    k = 1 + lift
    return (cx + rx*x*k, cy + ry*y*k, cz + rz*z*k)

def band(body, z0, z1, lift=.018, mat=None, n=14, seg=120, cut=None):
    """繞著橢球一圈的帶子（蜜蜂的條紋、頭巾、腰帶）：z0–z1 是世界高度"""
    import bmesh
    (cx, cy, cz), (rx, ry, rz) = body; bm = bmesh.new(); rings = []
    for i in range(n + 1):
        t = i / n; z = z0 + (z1 - z0) * t; q = max(0, 1 - ((z - cz) / rz) ** 2) ** .5
        k = lift * (math.sin(math.pi * t) ** .45 if 0 < t < 1 else -.6)
        rings.append([bm.verts.new((cx + (rx * q + k) * math.cos(2*math.pi*j/seg), cy + (ry * q + k) * math.sin(2*math.pi*j/seg), z)) for j in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for j in range(seg): bm.faces.new((a[j], a[(j+1) % seg], b[(j+1) % seg], b[j]))
    me = bpy.data.meshes.new("band"); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("band", me); bpy.context.collection.objects.link(o)
    return _link(o, mat)

def blob(objs, mat, voxel=.03, smooth=14, factor=.7): return fuse(objs, voxel=voxel, smooth=smooth, factor=factor, mat=mat)
