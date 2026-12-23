# 現代版角色：一個乾淨的形狀＋兩顆眼睛。材質、顏色在 app 裡算
from lib2 import *
CH={}
def char(id,name,kind,**kw):
    def deco(fn): CH[id]=dict(name=name,kind=kind,fn=fn,**kw); return fn
    return deco
G,A,T="幾何","動物","科技"
R=math.radians
C=(0,0,1.08)
def face(y=-.8,z=1.12,gap=.44,size=1.0,x=0,**kw): return dict(p=(x,y,z),gap=gap,size=size,**kw)
def tilt(objs,rx=0,ry=0,rz=0,c=C):
    e=bpy.data.objects.new("e",None); bpy.context.collection.objects.link(e); e.location=c
    for o in _flat(objs):
        o.parent=e; o.matrix_parent_inverse=Matrix.Translation(-Vector(c))
    e.rotation_euler=(R(rx),R(ry),R(rz)); return e
from lib import _flat

# ------------------------------------------------ 幾何
@char("orb","圓球",G)
def orb(m): ball(C,(.98,.98,.98),m.body,seg=128); return face(y=-.96,gap=.46)
@char("squircle","方糖",G)
def squircle(m): superball(C,(.94,.86,.94),.46,m.body); return face(y=-.86,gap=.46)
@char("capsule","膠囊",G)
def capsule(m): fuse([ball((0,0,.72),(.70,.70,.70)),ball((0,0,1.44),(.70,.70,.70)),cyl((0,0,1.08),.70,.72,None,bevel=0,seg=128)],voxel=.024,smooth=4,mat=m.body); return face(y=-.70,z=1.36,gap=.40)
@char("arch","拱門",G)
def arch(m):
    o=[(-.86,-.94)]+[(-.86*math.cos(t),.02+.92*math.sin(t)) for t in np.linspace(0,math.pi,60)]+[(.86,-.94)]
    puff(rpoly_open(o,.24),.62,m.body,center=C,edge=.40); return face(y=-.62,z=1.20,gap=.46)
def rpoly_open(o,r):
    """拱門：只把下面兩個角磨圓"""
    b=rpoly([o[0],o[1],(0,2),o[-2],o[-1]],r) if False else None
    n=14; L=[(-.86+r-r*math.sin(t),-.94+r-r*math.cos(t)) for t in np.linspace(0,math.pi/2,n)]; Q=[(-x,z) for x,z in L[::-1]]
    return L+o[1:-1]+Q
@char("drop","水滴",G)
def drop(m):
    fuse(chain([(0,0,.86),(0,0,1.55),(.06,0,2.02)],[.86,.40,.10],n=26,seg=64),voxel=.024,smooth=16,mat=m.body); return face(y=-.84,z=.98,gap=.44)
@char("ring","圓環",G)
def ring(m): torus((0,0,1.08),.66,.33,m.body,rot=(math.pi/2,0,0)); return face(y=-.33,z=1.74,gap=.30,size=.72)
@char("burst","星芒",G)
def burst(m): puff(polar(lambda t:.86+.105*math.cos(10*t)),.60,m.body,center=C,edge=.46); return face(y=-.60,gap=.46)
@char("clover","四葉",G)
def clover(m): puff(polar(lambda t:.84+.17*math.cos(4*t+math.pi)),.62,m.body,center=C,edge=.52); return face(y=-.62,gap=.44)
@char("bloom","花瓣",G)
def bloom(m): puff(polar(lambda t:.84+.13*abs(math.cos(3*(t-math.pi/2)))**.8),.58,m.body,center=C,edge=.46); return face(y=-.60,gap=.44)
@char("spark","閃光",G)
def spark(m): puff(polar(lambda t: 1.10/((abs(math.cos(t))**.86+abs(math.sin(t))**.86)**(1/.86))*1.0),.58,m.body,center=C,edge=.46); return face(y=-.56,gap=.34,size=.92)
@char("tri","三角",G)
def tri(m): puff(rpoly([(-1.10,-.80),(1.10,-.80),(0,1.08)],.40),.62,m.body,center=(0,0,1.02),edge=.50); return face(y=-.62,z=.92,gap=.42)
@char("hexa","六角",G)
def hexa(m): puff(rpoly([(1.0*math.cos(math.pi/6+i*math.pi/3),1.0*math.sin(math.pi/6+i*math.pi/3)) for i in range(6)],.26),.62,m.body,center=C,edge=.42); return face(y=-.62,gap=.46)
@char("pebble","石頭",G)
def pebble(m):
    puff(polar(lambda t:.90+.10*math.cos(t-.5)+.055*math.cos(2*t+.9)+.035*math.sin(3*t)),.66,m.body,center=(-.03,0,1.04),edge=.62); return face(y=-.66,x=.02,gap=.46)
@char("heart","愛心",G)
def heart(m):
    f=[]
    for i in range(220):
        t=2*math.pi*i/220; x=16*math.sin(t)**3; y=13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t); f.append((x*.0625,y*.0625+.10))
    from scipy.ndimage import gaussian_filter1d as g
    f=np.array(f); f=np.stack([g(f[:,0],3,mode="wrap"),g(f[:,1],3,mode="wrap")],1)
    puff([tuple(q) for q in f],.60,m.body,center=C,edge=.50); return face(y=-.60,z=1.20,gap=.44)
@char("stack","疊盤",G)
def stack(m):
    for z,r,k in ((.50,.90,m.deep),(1.02,.96,m.body),(1.56,.78,m.deep)): superball((0,0,z),(r,r,.27),1,k,e2=.62)
    return face(y=-.96,z=1.04,gap=.46,size=.86)
@char("duo","雙球",G)
def duo(m): ball((-.06,0,.80),(.80,.80,.80),m.body,seg=128); ball((.42,-.02,1.66),(.40,.40,.40),m.deep,seg=96); return face(y=-.80,z=.90,x=-.06,gap=.42)
@char("tilt","斜膠囊",G)
def tiltc(m):
    a=R(38); d=(math.sin(a)*.44,math.cos(a)*.44); fuse([ball((d[0],0,1.08+d[1]),(.66,.66,.66)),ball((-d[0],0,1.08-d[1]),(.66,.66,.66)),cyl((0,0,1.08),.66,.88,None,rot=(0,a,0),bevel=0,seg=128)],voxel=.024,smooth=4,mat=m.body); return face(y=-.66,z=1.22,x=.10,gap=.40)
@char("dome","半圓",G)
def dome_(m):
    r=.20; o=[(1.04*math.cos(t),-.46+1.20*math.sin(t)) for t in np.linspace(.10,math.pi-.10,80)]; o=[(1.04-r+r*math.cos(t),-.46+.0+r*math.sin(t)) for t in np.linspace(-math.pi/2,.0,12)]+o+[(-1.04+r-r*math.cos(t),-.46+r*math.sin(t)) for t in np.linspace(0,-math.pi/2,12)]
    puff(o,.66,m.body,center=(0,0,.92),edge=.50); return face(y=-.66,z=.92,gap=.46)
@char("leaf","葉片",G)
def leaf(m):
    k=.86; r=.22; o=[]
    for t in np.linspace(math.pi/2,0,30): o.append((-k+2*k*math.sin(t)*0+ (k- (k*2-.0)*(1-math.cos(0)))*0,0)) if False else None
    big=1.12; q=[]
    q+=[(k-r+r*math.cos(t),k-r+r*math.sin(t)) for t in np.linspace(0,math.pi/2,14)]                      # 右上小圓角
    q+=[(-k+big-big*math.sin(t),k-big+big*math.cos(t)) for t in np.linspace(0,math.pi/2,40)]              # 左上大圓角
    q+=[(-k+r-r*math.cos(t),-k+r-r*math.sin(t)) for t in np.linspace(0,math.pi/2,14)]                     # 左下小圓角
    q+=[(k-big+big*math.sin(t),-k+big-big*math.cos(t)) for t in np.linspace(0,math.pi/2,40)]              # 右下大圓角
    puff(q,.64,m.body,center=C,edge=.54); return face(y=-.64,z=1.10,gap=.46)
@char("plus","十字",G)
def plus(m):
    a,b=1.0,.44; p=[(b,a),(-b,a),(-b,b),(-a,b),(-a,-b),(-b,-b),(-b,-a),(b,-a),(b,-b),(a,-b),(a,b),(b,b)]
    puff(rpoly(p,.26),.60,m.body,center=C,edge=.44); return face(y=-.60,gap=.44)
@char("cloud","雲朵",G)
def cloud(m):
    puff(smin_outline([(-.58,-.22,.46),(-.20,.20,.54),(.34,.10,.50),(.66,-.26,.42),(.05,-.30,.50)],k=.055),.62,m.body,center=(0,0,1.10),edge=.50); return face(y=-.62,z=1.08,gap=.46)
@char("flame","火焰",G)
def flame(m):
    from scipy.interpolate import splprep,splev
    p=[(0,-.92),(.62,-.70),(.84,-.12),(.62,.42),(.46,.18),(.30,.62),(-.06,1.12),(-.20,.62),(-.62,.26),(-.84,-.22),(-.58,-.74)]
    tck,_=splprep(np.array(p+[p[0]]).T,s=.004,per=True); x,z=splev(np.linspace(0,1,260),tck)
    puff(list(zip(x,z)),.62,m.body,center=(0,0,1.02),edge=.50); return face(y=-.62,z=.84,gap=.44)
@char("gem","寶石",G)
def gem(m):
    import bmesh
    bm=bmesh.new(); n=8; rg=lambda r,z,o=0:[bm.verts.new((r*math.cos(2*math.pi*(i+o)/n),r*math.sin(2*math.pi*(i+o)/n),z)) for i in range(n)]
    t=rg(.56,1.86,.5); g=rg(1.02,1.40,0); g2=rg(1.02,1.30,0); b=bm.verts.new((0,0,.12)); bm.faces.new(t)
    for i in range(n):
        j=(i+1)%n; bm.faces.new((g[i],g[j],t[i])); bm.faces.new((t[i],g[j],t[j])); bm.faces.new((g2[i],g2[j],g[j],g[i])); bm.faces.new((b,g2[j],g2[i]))
    me=bpy.data.meshes.new("gem"); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new("gem",me); bpy.context.collection.objects.link(o); o.data.materials.append(m.body); o.rotation_euler=(0,0,R(22.5))
    v=o.modifiers.new("b","BEVEL"); v.width=.05; v.segments=5; v.limit_method="ANGLE"; v.angle_limit=R(8); return face(y=-.80,z=1.08,gap=.42)
@char("aster","星號",G)
def aster(m):
    k=[]
    for i in range(3):
        a=R(60*i); d=(math.sin(a)*.70,math.cos(a)*.70); k+=chain([(d[0],0,1.08+d[1]),(-d[0],0,1.08-d[1])],[.33,.33],n=22,squash=(1,1.1,1),seg=48)
    k.append(ball(C,(.62,.46,.62))); fuse(k,voxel=.024,smooth=10,mat=m.body); return face(y=-.48,gap=.42)
# ------------------------------------------------ 動物（只留形狀）
def blobs(m,parts,voxel=.024,smooth=10): fuse(parts,voxel=voxel,smooth=smooth,mat=m.body)
@char("cat","貓",A)
def cat(m):
    k=[superball((0,0,1.0),(.90,.80,.84),.62)]
    for s in (1,-1): k+=chain([(s*.56,0,1.50),(s*.70,0,2.00)],[.30,.07],n=10,squash=(1,.7,1))
    blobs(m,k,smooth=8); return face(y=-.80,z=1.06,gap=.46)
@char("bunny","兔",A)
def bunny(m):
    k=[superball((0,0,.80),(.80,.74,.72),.72)]
    for s in (1,-1): k+=chain([(s*.32,.02,1.30),(s*.36,.04,2.06)],[.22,.20],n=16,squash=(1,.8,1))
    blobs(m,k,smooth=9); return face(y=-.74,z=.90,gap=.42)
@char("bear","熊",A)
def bear(m):
    k=[superball((0,0,.98),(.92,.82,.86),.74)]+[ball((s*.66,.02,1.70),(.31,.24,.31)) for s in (1,-1)]
    blobs(m,k,smooth=8); return face(y=-.82,z=1.06,gap=.46)
@char("fox","狐",A)
def fox(m):
    puff(rpoly([(0,-1.02),(.98,.30),(.86,1.06),(.34,.62),(-.34,.62),(-.86,1.06),(-.98,.30)],.17),.62,m.body,center=(0,0,1.10),edge=.46); return face(y=-.60,z=1.18,gap=.50)
@char("owl","鴞",A)
def owl(m):
    k=[superball((0,0,1.02),(.80,.72,.94),.80)]
    for s in (1,-1): k+=chain([(s*.44,0,1.72),(s*.66,0,2.06)],[.24,.05],n=8,squash=(1,.8,1))
    blobs(m,k,smooth=8)
    for q in (1,-1): superball((q*.34,-.60,1.22),(.33,.16,.35),.95,m.deep)
    poly([(-.10,.08),(.10,.08),(0,-.13)],depth=.10,bevel=.045,loc=(0,-.80,.98),mat=m.glow); return face(y=-.78,z=1.23,gap=.66,eye="white")
@char("whale","鯨",A)
def whale(m):
    k=[superball((-.10,0,.86),(.92,.76,.66),.86)]+chain([(.62,.04,.86),(.98,.06,1.34)],[.26,.12],n=10)
    for s in (1,-1): k+=chain([(.98,.06,1.36),(.98+s*.20+.06,.06,1.62)],[.12,.07],n=8,squash=(1,.6,1))
    blobs(m,k,smooth=10); return face(y=-.76,z=.94,x=-.28,gap=.46)
@char("octo","章魚",A)
def octo(m):
    k=[superball((0,0,1.24),(.82,.78,.80),.86)]
    for i in range(6):
        a=R(-90+(i-2.5)*52); k+=chain([(.50*math.cos(a),.50*math.sin(a),.70),(.78*math.cos(a),.74*math.sin(a),.24)],[.24,.16],n=9)
    blobs(m,k,smooth=9); return face(y=-.78,z=1.26,gap=.44)
@char("frog","蛙",A)
def frog(m):
    k=[superball((0,0,.86),(.94,.80,.72),.80)]+[ball((s*.44,-.10,1.54),(.33,.33,.33)) for s in (1,-1)]
    blobs(m,k,smooth=7); return face(y=-.43,z=1.58,gap=.88,size=.95)
@char("bird","鳥",A)
def bird(m):
    k=[superball((-.04,0,.98),(.84,.80,.84),.94)]+chain([(-.56,.02,1.10),(-1.02,.04,1.52)],[.30,.06],n=12,squash=(1,.8,1))
    blobs(m,k,smooth=12); cyl((.86,-.26,1.02),.17,.40,m.deep,r2=.02,rot=(0,math.pi/2,R(-22)),bevel=.03); return face(y=-.78,z=1.16,x=.20,gap=.44)
@char("shark","鯊",A)
def shark(m):
    k=[superball((0,0,.94),(.84,.80,.80),.88)]+chain([(0,.10,1.62),(.20,.22,2.10)],[.34,.05],n=12,squash=(.6,1,1))
    for s in (1,-1): k+=chain([(s*.70,0,.72),(s*1.06,.06,.46)],[.22,.06],n=9,squash=(1,.7,1))
    blobs(m,k,smooth=9); return face(y=-.80,z=1.06,gap=.48)
@char("dog","狗",A)
def dog(m):
    superball((0,0,1.02),(.84,.78,.86),.70,m.body)
    for q in (1,-1): one(chain([(q*.66,-.06,1.62),(q*.98,-.10,1.36),(q*1.00,-.12,.92)],[.20,.24,.20],n=20,squash=(.72,1,1)),m.deep,voxel=.02,smooth=6)
    superball((0,-.80,.84),(.12,.08,.085),.9,m.glass); return face(y=-.78,z=1.12,gap=.54)
@char("koala","無尾熊",A)
def koala(m):
    k=[superball((0,0,.98),(.80,.76,.78),.76)]+[ball((q*.86,.04,1.34),(.40,.24,.40)) for q in (1,-1)]
    blobs(m,k,smooth=8); superball((0,-.76,.92),(.14,.12,.20),.86,m.glass); return face(y=-.74,z=1.12,gap=.80)
@char("unicorn","獨角",A)
def unicorn(m):
    k=[superball((0,0,.92),(.84,.78,.80),.76)]
    for q in (1,-1): k+=chain([(q*.52,.04,1.50),(q*.64,.06,1.86)],[.20,.06],n=9,squash=(1,.7,1))
    blobs(m,k,smooth=8)
    for i in range(5): z=1.70+i*.115; r=.19-.034*i; superball((0,-.22+.02*i,z),(r,r,.085),1,m.glow,e2=.8)
    return face(y=-.77,z=.98,gap=.46)
@char("dino","小龍",A)
def dino(m):
    k=[superball((0,0,1.00),(.86,.80,.84),.72)]+chain([(.60,.20,.50),(1.02,.24,.30)],[.30,.08],n=12); blobs(m,k,smooth=9)
    for x,z,r,a in ((-.42,1.80,.16,-20),(0,1.92,.20,0),(.42,1.80,.16,20),(.78,1.46,.13,48)): cyl((x,.04,z),r,.34,m.deep,r2=.03,rot=(0,R(a),0),bevel=.04)
    return face(y=-.80,z=1.08,gap=.46)
# ------------------------------------------------ 科技
def visor(m,z=1.08,w=.72,h=.44,y=-.80,d=.10,e=.42): superball((0,y,z),(w,d,h),1,m.glass,e2=e) if False else rbox((0,y,z),(w*2,d*2,h*2),min(w,h)*.62,m.glass)
@char("robo","機器人",T,eye="glow")
def robo(m):
    superball(C,(.94,.80,.82),.44,m.body); o=superball((0,-.70,1.08),(.72,.18,.54),.44,m.glass); cyl((0,0,1.96),.05,.24,m.deep,bevel=.02); ball((0,0,2.12),(.13,.13,.13),m.glow)
    for s in (1,-1): cyl((s*.95,0,1.08),.24,.16,m.deep,rot=(0,math.pi/2,0),bevel=.06)
    return face(y=-.88,gap=.46,eye="glow")
@char("astro","太空人",T,eye="glow")
def astro(m):
    ball(C,(.96,.94,.96),m.body,seg=128); ball((0,-.36,1.08),(.76,.66,.64),m.glass,seg=128); torus((0,-.50,1.08),.70,.07,m.deep,rot=(math.pi/2,0,0),scale=(1.0,.86,1)); return face(y=-1.0,gap=.42,eye="glow")
@char("orbit","行星",T)
def orbit(m):
    ball(C,(.76,.76,.76),m.body,seg=128); o=torus(C,1.10,.075,m.deep,rot=(R(18),R(-16),0),scale=(1,1,.7)); return face(y=-.75,z=1.16,gap=.40)
@char("screen","螢幕",T,eye="glow")
def screen(m):
    superball((0,0,1.16),(.98,.50,.78),.34,m.body); superball((0,-.42,1.16),(.80,.14,.60),.30,m.glass); cyl((0,.04,.30),.12,.34,m.deep,bevel=.03); superball((0,0,.14),(.50,.40,.10),.7,m.deep); return face(y=-.56,z=1.16,gap=.48,eye="glow")
@char("chip","晶片",T)
def chip(m):
    superball(C,(.78,.36,.78),.26,m.body)
    for i in (-1,0,1):
        for s in (1,-1): rbox((s*.90,.04,1.08+i*.40),(.30,.16,.16),.07,m.deep); rbox((i*.40,.04,1.08+s*.90),(.16,.16,.30),.07,m.deep)
    return face(y=-.38,gap=.44)
@char("phones","耳機",T)
def phones(m):
    ball((0,0,1.02),(.84,.82,.84),m.body,seg=128); one(chain([(.96*math.cos(t),0,1.06+.98*math.sin(t)) for t in np.linspace(0,math.pi,9)],[.075]*9,n=90,seg=32),m.deep,voxel=.018,smooth=6)
    for s in (1,-1): superball((s*.90,-.02,1.00),(.17,.30,.34),.7,m.deep)
    return face(y=-.81,z=1.06,gap=.44)
@char("bulb","燈泡",T)
def bulb(m):
    fuse([ball((0,0,1.32),(.80,.80,.80)),cyl((0,0,.66),.40,.44,None,bevel=0,seg=96)],voxel=.024,smooth=18,mat=m.body)
    for z,r in ((.40,.38),(.25,.35),(.11,.26)): superball((0,0,z),(r,r,.09),1,m.deep,e2=.6)
    return face(y=-.79,z=1.34,gap=.42)
@char("signal","天線",T)
def signal(m):
    superball((0,0,.92),(.86,.78,.76),.66,m.body)
    for s in (1,-1): tube([(s*.30,0,1.60),(s*.46,0,1.98)],.045,m.deep); ball((s*.48,0,2.03),(.11,.11,.11),m.glow)
    return face(y=-.78,z=.98,gap=.46)

@char("bubble","對話框",T)
def bubble(m):
    p=[(-1.0,.80),(-1.0,-.52),(-.46,-.52),(-.62,-1.0),(.10,-.52),(1.0,-.52),(1.0,.80)]
    puff(rpoly([p[0],p[1],p[2],p[3],p[4],p[5],p[6]],.30) if False else rpoly(p,.17),.60,m.body,center=(0,0,1.16),edge=.40); return face(y=-.60,z=1.30,gap=.48)
@char("cursor","游標",T)
def cursor(m):
    p=[(-.74,1.04),(-.74,-.86),(-.26,-.42),(.10,-1.06),(.52,-.84),(.18,-.22),(.86,-.16)]
    puff(rpoly(p,.15),.60,m.body,center=(.0,0,1.08),edge=.44); return face(y=-.58,z=1.16,x=-.22,gap=.40,size=.92)
@char("rocket","火箭",T)
def rocket(m):
    fuse(chain([(0,0,.62),(0,0,1.20),(0,0,1.98)],[.52,.60,.10],n=26,seg=64),voxel=.024,smooth=10,mat=m.body)
    for q in (1,-1): one(chain([(q*.50,.04,.78),(q*.80,.06,.42)],[.24,.12],n=10,squash=(1,.6,1)),m.deep,voxel=.022,smooth=6)
    superball((0,0,.14),(.30,.30,.14),1,m.glow,e2=.9); return face(y=-.60,z=1.20,gap=.38)
@char("wisp","精靈",T)
def wisp(m):
    fuse(chain([(-.06,0,1.30),(-.04,0,.86),(.24,.02,.44),(.72,.04,.28)],[.80,.66,.34,.07],n=34,seg=64),voxel=.024,smooth=14,mat=m.body); return face(y=-.80,z=1.34,x=-.06,gap=.44)
