# blender -b --python mascot.py -- <Obi|Phebe> <pose> <frames 'a,b,c' or 'a-b'> <outdir> [size] [samples]
import bpy, bmesh, sys, math, random
from mathutils import Vector, Euler, noise
A=sys.argv[sys.argv.index('--')+1:]
WHO,POSE,FR,OUT=A[:4]; SIZE=int(A[4]) if len(A)>4 else 480; SPP=int(A[5]) if len(A)>5 else 64
N=18 if POSE=='wave' else 36 # frames in a loop
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; C=S.collection
random.seed(3)
def hexc(h,a=1):
    f=lambda v:(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
    return tuple(f(int(h[i:i+2],16)/255) for i in (1,3,5))+(a,)
def obj(name,me,mat=None):
    o=bpy.data.objects.new(name,me); C.objects.link(o)
    if mat: me.materials.append(mat)
    return o
# ── materials ──
def mat(name): 
    m=bpy.data.materials.new(name); m.use_nodes=True; return m,m.node_tree.nodes,m.node_tree.links
def bsdf(name,color,rough=.5,**kw):
    m,n,l=mat(name); b=n['Principled BSDF']; b.inputs['Base Color'].default_value=hexc(color); b.inputs['Roughness'].default_value=rough
    for k,v in kw.items(): b.inputs[k].default_value=v
    return m
def furmat():
    m,n,l=mat('fur'); n.clear()
    out=n.new('ShaderNodeOutputMaterial'); h=n.new('ShaderNodeBsdfHairPrincipled'); h.parametrization='COLOR'
    info=n.new('ShaderNodeHairInfo'); r=n.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].color=hexc('#E22A34'); r.color_ramp.elements[1].color=hexc('#FFA598')
    e=r.color_ramp.elements.new(.55); e.color=hexc('#FF5257')
    l.new(info.outputs['Intercept'],r.inputs[0]); l.new(r.outputs[0],h.inputs['Color'])
    h.inputs['Roughness'].default_value=.42; h.inputs['Radial Roughness'].default_value=.6

    # A little plain diffuse keeps the coral true instead of going dark in the depths.
    d=n.new('ShaderNodeBsdfDiffuse'); l.new(r.outputs[0],d.inputs[0]); mx=n.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.5
    l.new(h.outputs[0],mx.inputs[1]); l.new(d.outputs[0],mx.inputs[2]); l.new(mx.outputs[0],out.inputs[0]); return m
def cloth(name,a,b,rough=.75,sheen=.6,scale=90,gold=None):
    m,n,l=mat(name); p=n['Principled BSDF']; p.inputs['Roughness'].default_value=rough
    p.inputs['Sheen Weight'].default_value=sheen; p.inputs['Sheen Roughness'].default_value=.35
    uv=n.new('ShaderNodeUVMap'); 
    def wave(d,s):
        w=n.new('ShaderNodeTexWave'); w.bands_direction=d; w.inputs['Scale'].default_value=s; w.inputs['Distortion'].default_value=.4; l.new(uv.outputs[0],w.inputs[0]); return w
    x=wave('X',scale); y=wave('Y',scale*.6); mul=n.new('ShaderNodeMath'); mul.operation='MULTIPLY'; l.new(x.outputs[1],mul.inputs[0]); l.new(y.outputs[1],mul.inputs[1])
    r=n.new('ShaderNodeMixRGB'); r.inputs[1].default_value=hexc(a); r.inputs[2].default_value=hexc(b); l.new(mul.outputs[0],r.inputs[0]); col=r.outputs[0]
    if gold:
        # Woven aso-oke stripes along v.
        sep=n.new('ShaderNodeSeparateXYZ'); l.new(uv.outputs[0],sep.inputs[0]); ramp=n.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation='CONSTANT'
        els=ramp.color_ramp.elements; els[0].color=(0,0,0,1); els[1].position=.999; els[1].color=(0,0,0,1)
        for p0,p1 in gold:
            e=els.new(p0); e.color=(1,1,1,1); e=els.new(p1); e.color=(0,0,0,1)
        l.new(sep.outputs[1],ramp.inputs[0]); g=n.new('ShaderNodeMixRGB'); l.new(ramp.outputs[0],g.inputs[0]); l.new(col,g.inputs[1]); g.inputs[2].default_value=hexc('#F2B457'); col=g.outputs[0]
        l.new(ramp.outputs[0],p.inputs['Metallic'])
    l.new(col,p.inputs['Base Color'])
    bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.35; bp.inputs['Distance'].default_value=.01; l.new(mul.outputs[0],bp.inputs['Height']); l.new(bp.outputs[0],p.inputs['Normal'])
    return m
FUR=furmat(); SKIN=bsdf('skin','#E8383F',.9)
INK=bsdf('ink','#0B0B0D',.06,**{'Coat Weight':1.0,'Coat Roughness':.02}); MOUTH=bsdf('mouth','#2A0508',.5); TONGUE=bsdf('tongue','#FF8E92',.35,**{'Subsurface Weight':.3})
WHITE,n,l=mat('white'); n.clear(); e=n.new('ShaderNodeEmission'); e.inputs[1].default_value=1.6; o=n.new('ShaderNodeOutputMaterial'); l.new(e.outputs[0],o.inputs[0])
# ── shapes ──
def blob(name,fn,mat,sub=5):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1)
    for v in bm.verts: v.co=Vector(fn(v.co.normalized()))
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth(); return obj(name,me,mat)
def sup(p,ex=2.12):
    k=(abs(p.x)**ex+abs(p.y)**ex+abs(p.z)**ex)**(-1/ex); return p*k
def body(p):
    q=sup(p); z=q.z; w=1.0-.10*max(z,0)+.05*max(-z,0)
    v=Vector((q.x*1.08*w,q.y*.90*w,q.z*1.02))
    d=Vector((.80,-.05,-.60)).normalized(); t=max(0,p.dot(d)); v+=Vector((.44,-.02,-.30))*(t**22)*(0 if POSE=='peek' else 1) # the speech-bubble tail
    return v
FACE_Y=lambda x,z:-(.90*(max(0,1-(abs(x)/1.08)**2.12-(abs(z)/1.02)**2.12))**(1/2.12))
EYES=[(-.35,.12),(.35,.12)]; MZ=-.20
def fur(o,count,length,face=False,child=14,seed=1,rough=.03):
    g=o.vertex_groups.new(name='d'); gl=o.vertex_groups.new(name='l')
    for v in o.data.vertices:
        d=1.;ln=1.
        if face and v.co.y<0:
            for ex,ez in EYES:
                r=math.hypot((v.co.x-ex)/.170,(v.co.z-ez)/.216); ln=min(ln,.16+.84*max(0,min(1,(r-.9)/1.0)))
            r=math.hypot(v.co.x/.20,(v.co.z-MZ)/.13); d=0 if r<.72 else d; ln=min(ln,.26+.74*max(0,min(1,(r-.8)/1.2)))
        g.add([v.index],d,'REPLACE'); gl.add([v.index],ln,'REPLACE')
    o.modifiers.new('fur','PARTICLE_SYSTEM'); ps=o.particle_systems[0]; ps.seed=seed; s=ps.settings
    s.type='HAIR'; s.count=count; s.hair_length=length; s.hair_step=4; s.render_step=3; s.display_step=3; s.use_advanced_hair=True
    s.factor_random=.012; s.tangent_factor=.0; s.normal_factor=.02; s.object_align_factor=(0,0,-.018); s.brownian_factor=.008
    s.child_type='INTERPOLATED'; s.rendered_child_count=child; s.child_percent=2; s.child_length=1; 
    s.clump_factor=.16; s.clump_shape=-.3; s.roughness_1=rough*.6; s.roughness_1_size=.4; s.roughness_2=rough*1.3; s.roughness_endpoint=.045; s.roughness_end_shape=1
    s.root_radius=.55; s.tip_radius=.12; s.radius_scale=.0085; s.material=len(o.data.materials)
    ps.vertex_group_density='d'; ps.vertex_group_length='l'
    return ps
ROOT=bpy.data.objects.new('root',None); C.objects.link(ROOT)
def child(o,p=ROOT): o.parent=p; return o
B=child(blob('body',body,SKIN,6)); B.data.materials.append(FUR); fur(B,11000,.150,True,22)
def limb(name,rx,ry,rz,n):
    o=child(blob(name,lambda p:Vector((p.x*rx,p.y*ry,p.z*rz)),SKIN,4)); o.data.materials.append(FUR); fur(o,n,.10,child=14,seed=len(name)); return o
# Arms hang from a shoulder pivot.
ARMS=[]
for s,nm in((-1,'armL'),(1,'armR')):
    o=child(blob(nm,lambda p:Vector((p.x*.185*(1+.12*max(0,-p.z)),p.y*.18*(1+.12*max(0,-p.z)),p.z*.33-.26)),SKIN,4)); o.data.materials.append(FUR); fur(o,1500,.10,child=14,seed=7+s); o.location=(s*1.0,-.12,-.05); ARMS.append((s,o))
FEET=[]
if POSE!='peek':
    for s,nm in((-1,'footL'),(1,'footR')):
        o=limb(nm,.27,.33,.20,1500); o.location=(s*.42,-.42,-.95); FEET.append(o)
# ── face ──
EY=[]
for i,(x,z) in enumerate(EYES):
    y=FACE_Y(x,z); piv=child(bpy.data.objects.new('eye%d'%i,None),B); C.objects.link(piv); piv.location=(x,y-.035,z); piv.rotation_euler=(0,0,.28 if x>0 else -.28)
    e=child(blob('ball%d'%i,lambda p:Vector((p.x*.150,p.y*.090,p.z*.196)),INK,4),piv)
    g1=child(blob('g%d'%i,lambda p:Vector((p.x*.048,p.y*.012,p.z*.058)),WHITE,3),piv); g1.location=(-.045,-.087,.083)
    g2=child(blob('h%d'%i,lambda p:Vector((p.x*.02,p.y*.008,p.z*.022)),WHITE,3),piv); g2.location=(.045,-.080,-.075)
    # closed: a soft upturned lash line
    cu=bpy.data.curves.new('lid%d'%i,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=.024; cu.bevel_resolution=4; cu.use_fill_caps=True; sp=cu.splines.new('NURBS'); sp.points.add(4); sp.use_endpoint_u=True
    for j in range(5):
        u=j/2-1; sp.points[j].co=(u*.14,-.055+.03*u*u,-.02+.075*(1-u*u),1)
    lid=child(obj('lid%d'%i,cu,INK),piv); EY.append((piv,[e,g1,g2],lid))
def tube(name,pts,r,mat):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=4; cu.use_fill_caps=True; sp=cu.splines.new('NURBS'); sp.points.add(len(pts)-1); sp.use_endpoint_u=True
    for q,p in zip(sp.points,pts): q.co=(*p,1)
    return obj(name,cu,mat)
my=FACE_Y(0,MZ)
SMILE=child(tube('smile',[(u*.13,my-.075+.03*u*u,MZ-.055*(1-u*u)+.02) for u in(-1,-.5,0,.5,1)],.02,INK),B)
def dshape(w,h,y0):
    bm=bmesh.new(); vs=[]
    K=28
    for ring,(sc,dy) in enumerate(((1,0),(.97,-.022),(.80,-.03))):
        r=[]
        for k in range(K):
            a=2*math.pi*k/K; x=math.cos(a)*w; z=math.sin(a)*h; z=z*.22 if z>0 else z
            r.append(bm.verts.new((x*sc,y0+dy+.05*(x*sc)**2/.04*.25,z*sc)))
        vs.append(r)
    for r1,r2 in zip(vs,vs[1:]):
        for k in range(K): bm.faces.new((r1[k],r1[(k+1)%K],r2[(k+1)%K],r2[k]))
    bm.faces.new(vs[-1]); me=bpy.data.meshes.new('open'); bm.to_mesh(me); bm.free(); me.shade_smooth(); return me
OPEN=child(obj('open',dshape(.135,.15,0),MOUTH),B); OPEN.location=(0,my-.055,MZ+.02)
TON=child(blob('tongue',lambda p:Vector((p.x*.075,p.y*.02,p.z*.05)),TONGUE,3),OPEN); TON.location=(0,-.028,-.092)
# ── headwear ──
def grid(name,f,nu,nv,mat,closed=True,thick=.03):
    bm=bmesh.new(); uvl=bm.loops.layers.uv.new('UVMap'); V=[[bm.verts.new(f(i/nu,j/nv)) for i in range(nu+(0 if closed else 1))] for j in range(nv+1)]
    for j in range(nv):
        for i in range(nu):
            i2=(i+1)%nu if closed else i+1; fc=bm.faces.new((V[j][i],V[j][i2],V[j+1][i2],V[j+1][i]))
            for lp,(a,b) in zip(fc.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))): lp[uvl].uv=(a/nu,b/nv)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth(); o=child(obj(name,me,mat),B)
    if thick: m=o.modifiers.new('t','SOLIDIFY'); m.thickness=thick; m.offset=1
    m=o.modifiers.new('s','SUBSURF'); m.levels=1; m.render_levels=2; return o
if WHO=='Obi':
    CL=cloth('fila','#050507','#1D1B24',.7,.25,70,gold=[(.03,.045),(.075,.115),(.145,.16),(.36,.37),(.40,.43),(.46,.47)])
    def fila(u,v):
        a=2*math.pi*u
        # a centre line that rises, then bends over to his right and hangs
        if v<.46: t=v/.46; cx=-.03*t; cz=.60+.62*t; th=0; r=.80-.05*t
        else:
            t=(v-.46)/.54; th=t*2.0; R=.44; cx=-.03-R*(1-math.cos(th)); cz=1.22+R*math.sin(th)*.72; r=.75*(1-.12*t)*max(0,1-t**5)**.5
        lx=math.cos(a)*r; ly=math.sin(a)*r*.86
        x=cx+lx*math.cos(th); z=cz+lx*math.sin(th)*.62
        n1=noise.noise(Vector((lx*2.4,ly*2.4,v*4.5))); soft=min(1,v*2.5)
        x+=n1*.07*soft; z+=n1*.06*soft-.07*(abs(lx)/.8)**2*(1-v)
        crease=.05*math.sin(v*26+lx*2)*math.exp(-((v-.55)/.16)**2)*max(0,-math.cos(a)); 
        return Vector((x-crease,ly+.04,z+crease))
    h=grid('fila',fila,72,40,CL,True,.035); h.rotation_euler=(.06,-.05,0); h.location=(0,.02,-.02)
else:
    CL=cloth('gele','#07070A','#24222C',.36,.12,90,gold=[(.05,.075),(.90,.93)]); 
    def band(k):
        def f(u,v):
            a=2*math.pi*u; r=1+.03*k; z=.58+.13*k+(v-.5)*.26
            tw=.10*math.sin(a+k*2.1)*(1 if k%2 else -1)
            bul=.075*math.sin(math.pi*v)+.012*math.sin(v*22+a*3)
            return Vector((math.cos(a)*(.88-.085*k+bul),math.sin(a)*(.75-.07*k+bul)+.04,z+tw+.05*math.sin(a)*-1))
        return f
    for k in range(3): grid('band%d'%k,band(k),96,16,CL,True,.02)
    def fan(R,a0,a1,y0,pl,ph,back):
        def f(u,v):
            a=a0+(a1-a0)*u; uu=u+.035*math.sin(u*9+ph); ple=math.sin(uu*math.pi*2*pl+ph)*.075*(.25+v)*(1+.4*math.sin(u*13)); r=.10+R*v*(1+.035*math.sin(uu*math.pi*2*pl+ph+1)+.10*math.sin(u*math.pi)+.05*math.sin(u*5+ph))
            return Vector((math.cos(a)*r*1.10,y0+ple+back*v*v,.72+math.sin(a)*r*.98))
        return f
    grid('fan1',fan(.98,math.radians(12),math.radians(160),.16,7,0,.30),200,24,CL,False,.018)
    grid('fan2',fan(.74,math.radians(38),math.radians(192),-.04,5,1.3,.10),180,24,CL,False,.018)
    kn=child(blob('knot',lambda p:Vector((p.x*.20*(1+.08*math.sin(p.z*9)),p.y*.13,p.z*.15)),CL,4),B); kn.location=(.05,-.36,.84); kn.rotation_euler=(.35,.5,0)
# ── light: a big soft key, warm fill, and strong rims so the fur glows at the edges ──
def area(loc,size,power,color,look=(0,0,0)):
    d=bpy.data.lights.new('a','AREA'); d.size=size; d.energy=power; d.color=hexc(color)[:3]; o=obj('a',d); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((-2.6,-4.2,3.6),3.2,285,'#FFF6F0'); area((3.8,-3.4,1.0),3.5,110,'#FFD9D2')
area((-3.0,3.2,2.6),2.0,470,'#FFFFFF'); area((3.2,3.0,2.2),2.0,500,'#FFE9E4'); area((0,1.5,4.6),2.2,240,'#FFFFFF')
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; W.node_tree.nodes['Background'].inputs[0].default_value=hexc('#FFE3DE'); W.node_tree.nodes['Background'].inputs[1].default_value=.75
# In 'peek' the sheet hides everything below its edge except the paws, which come over it.
LEDGE=-.52
if POSE=='peek':
    me=bpy.data.meshes.new('hold'); me.from_pydata([(-6,-1.02,LEDGE),(6,-1.02,LEDGE),(6,-1.02,-6),(-6,-1.02,-6)],[],[(0,1,2,3)]); h=obj('hold',me); h.is_holdout=True; h.visible_shadow=False; h.visible_diffuse=False; h.visible_glossy=False; h.visible_transmission=False
# ── camera ──
cam=bpy.data.cameras.new('c'); cam.lens=126; co=obj('c',cam); S.camera=co; 
cy=-13.5; co.location=(0,cy,.95); co.rotation_euler=(Vector((0,0,.34))-co.location).to_track_quat('-Z','Y').to_euler(); cam.sensor_width=36; cam.sensor_fit='HORIZONTAL'
R=S.render; R.engine='CYCLES'; R.resolution_x=SIZE; R.resolution_y=SIZE; R.film_transparent=True; R.image_settings.file_format='PNG'; R.image_settings.color_mode='RGBA'
cy_=S.cycles; cy_.device='CPU'; cy_.samples=SPP; cy_.use_adaptive_sampling=True; cy_.adaptive_threshold=.03; cy_.use_denoising=True; cy_.denoiser='OPENIMAGEDENOISE'; cy_.max_bounces=8; cy_.transparent_max_bounces=8
S.cycles_curves.shape='THICK' if False else 'RIBBONS'
R.use_persistent_data=True
S.view_settings.view_transform='AgX' if False else 'Standard'
# ── acting ──
smooth=lambda t:t*t*(3-2*t)
def pulse(f,a,b,ease=4): # 1 between a and b, eased
    if f<a or f>b: return 0
    return smooth(min(1,(f-a)/ease,(b-f)/ease))
def act(f):
    th=2*math.pi*f/N; br=math.sin(th*2)
    B.scale=(1+.012*br,1+.012*br,1-.016*br); ROOT.location=(0,0,.012*br); ROOT.rotation_euler=(0,.022*math.sin(th),.05*math.sin(th))
    lookx=.03*(pulse(f,8,16,3)-pulse(f,19,28,3)); blink=f in(3,4) or f in(31,32); mouth=0; armR=(.14,.30); armL=(.14,-.30)
    for s,o in ARMS: o.rotation_euler=(-.10,-s*(.34+.03*br),0); o.location=(s*1.0,-.14,-.08)
    if POSE=='wave':
        s,o=ARMS[1]; up=1; o.rotation_euler=(-.25,-(2.35+.30*math.sin(th*2)),0); o.location=(1.0,-.18,-.02); mouth=1; ROOT.rotation_euler=(0,-.05+.02*math.sin(th*2),.06); blink=False
    if POSE=='cheer':
        for s,o in ARMS: o.rotation_euler=(-.25,-s*(2.35+.16*math.sin(th*4)),0)
        mouth=1; ROOT.location=(0,0,.10*abs(math.sin(th*2)))
    if POSE=='peek':
        for s,o in ARMS: o.rotation_euler=(-.95,-s*.10,0); o.location=(s*.72,-.93,LEDGE+.16); 
        for s,o in ARMS: o.parent=None
        dip=pulse(f,17,31,5); ROOT.location=(0,0,-.10+.012*br-.05*dip); mouth=0
    if POSE=='think': blink=False; lookx=.05
    for piv,balls,lid in EY:
        x0=piv.name=='eye0'
        for o in balls: o.hide_render=blink
        lid.hide_render=not blink
        for o,bx in zip(balls[1:],(-.042,.045)): o.location.x=bx+lookx
    SMILE.hide_render=bool(mouth); OPEN.hide_render=not mouth; TON.hide_render=not mouth
# Key poses the app moves by itself (src/ui/mascot.tsx): the turn of the head, the eyes and the mouth.
KEYS=dict(open={},blink=dict(shut=(0,1)),wink=dict(shut=(1,),mouth=1),happy=dict(mouth=1),left1=dict(turn=-.17),left2=dict(turn=-.36),right1=dict(turn=.17),right2=dict(turn=.36))
def key(name):
    k=KEYS[name]; act(0); t=k.get('turn',0); mouth=k.get('mouth',0) or POSE=='body'
    ROOT.rotation_euler=(0,-t*.16,t) if POSE=='peek' else (0,0,.06)
    for i,(piv,balls,lid) in enumerate(EY):
        shut=i in k.get('shut',())
        for o in balls: o.hide_render=shut
        lid.hide_render=not shut
    SMILE.hide_render=bool(mouth); OPEN.hide_render=not mouth; TON.hide_render=not mouth
    arm=ARMS[1][1]
    if POSE in('body','arm'): arm.rotation_euler=(-.25,-2.35,0); arm.location=(1.0,-.05,-.02)
    if POSE=='body': arm.hide_render=True # the app draws the waving arm behind it
    if POSE=='arm':
        for o in S.objects:
            if o.type in('MESH','CURVE') and o!=arm: o.hide_render=True
        from bpy_extras.object_utils import world_to_camera_view as w2c
        bpy.context.view_layer.update(); q=w2c(S,co,arm.matrix_world.translation); print('FRAME shoulder',round(q.x,4),round(1-q.y,4),flush=True)
names=FR.split(',') if FR[0].isalpha() else None
frames=names or (range(int(FR.split('-')[0]),int(FR.split('-')[1])+1) if '-' in FR else [int(x) for x in FR.split(',')])
import time
for f in frames:
    (key if names else act)(f); bpy.context.view_layer.update(); t=time.time(); R.filepath=f'{OUT}/{WHO}-{POSE}-{f if names else "%03d"%f}.png'; bpy.ops.render.render(write_still=True); print('FRAME',WHO,POSE,f,round(time.time()-t,1),'s',flush=True)
