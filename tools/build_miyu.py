"""Build Miyu's editable call portrait. Blender 3.6+, no external dependencies."""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector
from math import sin, cos, pi

out = Path(sys.argv[sys.argv.index("--")+1]).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, rough=.48, metallic=0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=(*color,1)
    p.inputs["Roughness"].default_value=rough
    p.inputs["Metallic"].default_value=metallic
    return m

skin=material("Peach porcelain",(.82,.46,.39),.57)
skinShade=material("Warm lash line",(.53,.19,.19))
lip=material("Rose lip",(.58,.23,.25))
mouth=material("Mouth interior",(.065,.012,.025))
white=material("Eye ivory",(.94,.85,.89),.29)
dark=material("Lashes and pupil",(.019,.006,.025),.39)
iris=material("Violet iris rim",(.17,.034,.35),.32)
irisLight=material("Amethyst iris",(.43,.12,.74),.29)
spark=material("Catchlight",(.99,.89,1),.25)
hair=[material("Plum hair "+str(i),c,.39+i*.045) for i,c in enumerate(((.014,.006,.020),(.024,.009,.032),(.034,.014,.043),(.051,.020,.064)))]
knit=material("Ivory lavender knit",(.69,.57,.70),.87)
rib=material("Raised knit",(.75,.65,.77),.9)
shell=material("Pearlescent lavender",(.54,.34,.72),.28,.23)
padding=material("Headphone padding",(.11,.065,.16),.78)
bowMat=material("Violet ribbon",(.35,.11,.59),.5)
petal=material("Orchid petal",(.82,.38,.71))
gold=material("Charm set",(.8,.55,.33),.32,.62)

def pivot(name, where, parent=None):
    ob=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(ob)
    ob.parent=parent
    ob.location=where
    return ob

root=pivot("Miyu",(0,0,0))
torso=pivot("Breath",(0,0,0),root)
head=pivot("Head",(.18,-.04,1.20),torso)
head.rotation_euler=(.035,-.18,.23)

def mesh(name, verts, faces, mat, parent):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    ob=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(ob)
    ob.parent=parent
    ob.data.materials.append(mat)
    for p in data.polygons: p.use_smooth=True
    return ob

def ell(name,loc,scale,mat,parent,seg=24,rings=16,rot=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=rings)
    ob=bpy.context.object
    ob.name=name
    ob.parent=parent
    ob.location=loc
    ob.scale=scale
    ob.rotation_euler.y=rot
    ob.data.materials.append(mat)
    for p in ob.data.polygons:p.use_smooth=True
    return ob

def tube(name,points,width,depth,mat,parent,steps=30,sides=8,taper=True):
    pts=[Vector(p) for p in points]
    def path(u):
        i=min(int(u),len(pts)-2)
        t=u-i
        b,c=pts[i:i+2]
        a=pts[max(0,i-1)]
        d=pts[min(len(pts)-1,i+2)]
        return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
    vertices=[]
    for j in range(steps+1):
        f=j/steps
        u=f*(len(pts)-1)
        p=path(u)
        tangent=(path(min(len(pts)-1,u+.002))-path(max(0,u-.002))).normalized()
        right=tangent.cross(Vector((0,1,0))).normalized()
        if right.length<.01:right=Vector((1,0,0))
        up=tangent.cross(right)
        taper_factor=(.02+.98*max(0,sin(pi*(.23+.77*f)))**.72) if taper else 1
        for k in range(sides):
            a=2*pi*k/sides
            vertices.append(p+taper_factor*(width*cos(a)*right+depth*sin(a)*up))
    faces=[(j*sides+k,j*sides+(k+1)%sides,(j+1)*sides+(k+1)%sides,(j+1)*sides+k)
           for j in range(steps) for k in range(sides)]
    return mesh(name,vertices,faces,mat,parent)

def radial(name,rings,mat,parent,n=64,front_power=1):
    verts=[]
    for z,w,f,b in rings:
        for k in range(n):
            a=2*pi*k/n
            h=cos(a)
            verts.append((w*sin(a),-(f if h>=0 else b)*(1 if h>=0 else -1)*abs(h)**(front_power if h>=0 else 1),z))
    faces=[(j*n+k,(j+1)*n+k,(j+1)*n+(k+1)%n,j*n+(k+1)%n)
           for j in range(len(rings)-1) for k in range(n)]
    ob=mesh(name,verts,faces,mat,parent)
    mod=ob.modifiers.new("Smooth silhouette","SUBSURF")
    mod.levels=2
    mod.render_levels=2
    return ob

face=radial("Face",[(.018,.01,.08,.02),(.045,.115,.245,.11),(.13,.246,.347,.225),(.255,.365,.385,.30),
    (.40,.447,.388,.395),(.54,.447,.366,.411),(.67,.425,.342,.41),(.78,.365,.30,.36),(.88,.255,.22,.28),(.93,.02,.02,.02)],skin,head,40,.67)
ell("Neck",(.09,.022,1.15),(.177,.166,.31),skin,torso,32,20,.25)
ell("Shoulders",(-.06,.07,.94),(.701,.278,.237),skin,torso,40,24,.14)
ell("Forward shoulder",(-.54,-.116,.90),(.223,.23,.25),skin,torso,32,20,-.24)
radial("Sweater",[(.035,.48,.28,.23),(.17,.59,.32,.24),(.39,.61,.36,.29),(.60,.59,.31,.26),(.76,.60,.27,.24)],knit,torso,36)
for side in (-1,1):
    if side<0: ell("Loose sleeve",(-.51,-.23,.38),(.296,.278,.43),knit,torso,32,22,-.30)

    ell("Ear",(.445*side,.007,.36),(.064,.08,.119),skin,head)
    ell("Piercing",(.469*side,-.065,.287),(.012,.012,.012),gold,head,12,8)
for i in range(-13,14):
    x=i*.039
    y=-.277*math.sqrt(1-(x/.67)**2)
    tube("Rib stitch",[(x,y+.022,.692),(x,y-.002,.723),(x,y+.016,.754)],.006,.005,rib,torso,5,5,False)

def bow(x,y,z,scale,parent):
    for s in (-1,1):
        ell("Bow loop",(x+s*.056*scale,y,z+.009*scale),(.059*scale,.018*scale,.037*scale),bowMat,parent,16,10,-s*.31)
        tube("Ribbon tail",[(x,y,z),(x+s*.037*scale,y-.008,z-.065*scale),(x+s*.064*scale,y+.004,z-.105*scale)],.024*scale,.008*scale,bowMat,parent,11)
    ell("Ribbon knot",(x,y-.014*scale,z),(.023*scale,.019*scale,.023*scale),bowMat,parent,16,10)

bow(.04,-.319,.67,1.15,torso)
tube("Pendant chain",[(-.25,-.196,1.022),(-.14,-.244,.924),(0,-.268,.875),(.14,-.244,.924),(.25,-.196,1.022)],.005,.005,gold,torso,25,6,False)
ell("Amethyst pendant",(0,-.276,.873),(.024,.011,.029),shell,torso,16,12)
# Sculpt the bridge and tip into the facial surface.
bpy.context.view_layer.objects.active=face
bpy.ops.object.modifier_apply(modifier=face.modifiers[0].name)
for vertex in face.data.vertices:
    x,y,z=vertex.co
    if y<-.25:
        bridge=.028*math.exp(-(x/.049)**2-((z-.408)/.125)**2)
        tip=.061*math.exp(-(x/.042)**2-((z-.332)/.034)**2)
        alae=.014*math.exp(-((abs(x)-.032)/.021)**2-((z-.314)/.022)**2)
        vertex.co.y-=bridge+tip+alae


def eye(side):
    x=side*.188
    z=.471
    fig=pivot("Gaze_L" if side<0 else "Gaze_R",(x,-.421,z+.008),head)
    # Asymmetric upper and lower rims give the exposed sclera an almond outline.
    verts=[(x,-.427,z)]
    for row in range(1,9):
        r=row/8
        for i in range(48):
            a=2*pi*i/48
            u=cos(a)*r
            arc=sin(a)*r
            verts.append((x+.147*u,-.423+.050*r*r,z+side*.024*u+arc*(.063 if arc>0 else .048)))
    polygons=[(0,1+i,1+(i+1)%48) for i in range(48)]
    polygons.extend((1+j*48+i,1+(j+1)*48+i,1+(j+1)*48+(i+1)%48,1+j*48+(i+1)%48)
                    for j in range(7) for i in range(48))
    mesh("Almond sclera",verts,polygons,white,head)
    ell("Iris rim",(0,0,0),(.062,.014,.052),iris,fig,28,18)
    ell("Iris inner",(0,-.009,-.005),(.055,.01,.048),irisLight,fig)
    ell("Pupil",(0,-.017,.002),(.025,.006,.034),dark,fig)
    for dx,dz,sz in ((-.024,.029,.015),(.028,-.022,.007)):
        ell("Eye highlight",(dx,-.024,dz),(sz,.005,sz),spark,fig,12,8)
    def boundary(a):
        return x+.147*cos(a),-.381-.013*sin(a)**2,z+( .063 if sin(a)>0 else .048)*sin(a)+side*.024*cos(a)
    for top in (True,False):
        points=[boundary((0 if top else pi)+k*pi/12) for k in range(13)]
        tube("Upper lash" if top else "Lower lash",points,.009 if top else .0038,.009 if top else .004,dark if top else skinShade,head,22,7,False)
    u=x+side*.14
    for i in range(3):
        tube("Outer lash",[(u-side*i*.019,-.397,z+.029+i*.009),(u+side*(.033-i*.014),-.391,z+.057+i*.008)],.006,.006,dark,head,6,5)
    tube("Brow",[(x-side*.13,-.369,.604),(x-side*.027,-.383,.624),(x+side*.070,-.368,.63),(x+side*.122,-.334,.611)],.016,.009,hair[0],head,20,7)
    # The lid starts above the iris and sweeps down to the curved lower rim.
    v=[]
    count=24
    for row in range(5):
        for k in range(count+1):
            u=k/count*2-1
            s=math.sqrt(max(0,1-u*u))
            v.append((x+u*.163,-.462+.046*u*u,z+side*.018*u+(.068*s+.009)+row*.01))
    faces=[(j*(count+1)+k,j*(count+1)+k+1,(j+1)*(count+1)+k+1,(j+1)*(count+1)+k) for j in range(4) for k in range(count)]
    lid=mesh("Lid_L" if side<0 else "Lid_R",v,faces,skin,head)
    lid.shape_key_add(name="Basis")
    blink=lid.shape_key_add(name="Blink")
    for i,co in enumerate(v):
        u=(i%(count+1))/count*2-1
        s=math.sqrt(max(0,1-u*u))
        row=i//(count+1)
        blink.data[i].co.z=z+side*.018*u+(-.059+row*.038)*s+.006
for side in (-1,1):eye(side)

jaw=pivot("Jaw",(0,-.387,.221),head)
shapes={"A":(.119,.043),"I":(.128,.022),"U":(.062,.027),"E":(.121,.03),"O":(.079,.044),"Closed":(.102,.002),"FV":(.109,.013),"Smile":(.122,.012)}
def contour(a,w,h):
    return (w*cos(a),-.015+.044*cos(a)**2,h*sin(a)+.012*cos(a)**2+.010*cos(a))
def morph(name,mat,strip=False):
    verts=[]
    for row in range(2 if strip else 1):
        for k in range(64):
            a=2*pi*k/64
            p=contour(a,.105+row*.008,.007+row*.009)
            verts.append(p)
    faces=[(k,(k+1)%64,(k+1)%64+64,k+64) for k in range(64)] if strip else [tuple(range(64))]
    ob=mesh(name,verts,faces,mat,jaw)
    ob.shape_key_add(name="Basis")
    for key,(w,h) in shapes.items():
        sk=ob.shape_key_add(name=key)
        for i in range(len(verts)):
            row=i//64
            sk.data[i].co=contour((i%64)*2*pi/64,w+row*.008,h+row*.009)
    return ob
morph("MouthInterior",mouth)
morph("LipContour",lip,True)

ell("Hair foundation",(0,.11,.62),(.49,.395,.42),hair[0],head,40,24)
# Weighted follow-through pivots keep movement at the sides and back of the hairstyle.
for side in (-1,1):
    hairPivot=pivot("Hair_L" if side<0 else "Hair_R",(.41*side,.13,.68),head)
    for i in range(8):
        f=i/7
        tube("Long wave",[(side*(.04-.17*f),.065+.18*f,.10-.11*f),(side*(.10+.06*f),.022+.16*f,-.16),
            (side*(.05+.10*f),-.05+.2*f,-.43),(side*(.19+.09*f),-.16+.22*f,-.69),
            (side*(.17+.18*f),-.19+.25*f,-.98),(side*(.05+.24*f),-.22+.30*f,-1.11)],.102-.041*f,.067,hair[[0,1,0,2,0,1,0,2][i]],hairPivot,33,10)
    for i in range(4):
        f=i/3
        tube("Temple lock",[(side*(.26+.07*f),-.20,.84-.025*f),(side*(.416+.04*f),-.304,.66),(side*(.469+.022*f),-.29,.42),
            (side*(.465+.05*f),-.331,.24),(side*(.329+.06*f),-.413,.17-.14*f)],.052-.018*f,.035,hair[i],head,28,10)

for side in (-1,1):
    follow=bpy.data.objects["Hair_L" if side<0 else "Hair_R"]
    for i in range(11):
        f=i/10
        tube("Fine loose strands",[(side*(.022+.023*f),-.10,.002),
            (side*(.082+.038*f),-.095,-.23),(side*(.086+.062*f),-.119,-.43),
            (side*(.226+.06*f),-.20,-.69),(side*(.222+.10*f),-.22,-.91),
            (side*(.14+.12*f),-.28,-1.14)],.0034+.003*f,.0035,hair[(i+1)%3],follow,28,6)
for i,(end,z) in enumerate([(-.46,.54),(-.35,.58),(-.24,.62),(-.14,.605),(-.045,.567),(.055,.621),(.25,.65),(.42,.56)]):
    tube("Swept fringe",[(.095+.018*i,-.266,.947),(end*.46,-.385,.822),(end*.81,-.404,.708),(end,-.418,z)],.060 if i<5 else .058,.020,hair[(i+1)%4],head,28,10)
for s in (-1,1):
    tube("Headband",[(0,.088,1.017),(s*.31,.057,.962),(s*.46,.025,.82),(s*.52,.006,.57)],.044,.057,shell,head,27,10,False)
    ell("Earpad",(s*.476,.008,.449),(.081,.139,.174),padding,head)
    ell("Ear cup",(s*.523,-.004,.452),(.073,.126,.150),shell,head,32,20,-s*.13)
    mesh("Cat ear",[(s*.23,.025,.94),(s*.44,.032,.85),(s*.404,.036,1.148),(s*.23,.119,.94),(s*.44,.108,.85),(s*.404,.060,1.12)],
        [(0,2,1),(3,4,5),(0,1,4,3),(0,3,5,2),(1,2,5,4)],shell,head)
    mesh("Cat ear insert",[(s*.272,.019,.953),(s*.411,.026,.986),(s*.397,.03,1.109)],[(0,2,1)],petal,head)
glow=material("Headset cat emblem",(.77,.46,1),.39)
emitter=glow.node_tree.nodes.get("Principled BSDF")
emitter.inputs["Emission"].default_value=(.8,.42,1,1)
emitter.inputs["Emission Strength"].default_value=2
outline=[(-.035,-.014),(-.040,.023),(-.027,.051),(-.011,.036),(.014,.037),(.031,.054),
         (.041,.023),(.041,-.013),(.019,-.033),(-.010,-.035),(-.035,-.014)]
tube("Illuminated cat outline",[(-.519+x,-.133,.453+z) for x,z in outline],.0034,.0034,glow,head,32,6,False)
for x in (-.531,-.505):
    ell("Cat emblem eye",(x,-.137,.45),(.004,.002,.004),glow,head,10,6)
bow(-.452,-.123,.755,.85,head)
for k in range(5):
    a=k*2*pi/5
    ell("Flower clip",(-.34+.032*cos(a),-.429,.683+.032*sin(a)),(.017,.012,.030),petal,head,16,10,pi/2-a)
ell("Flower center",(-.34,-.441,.683),(.013,.009,.013),gold,head,12,8)

# The raised arm is independent of the head. Keep the palm close to the cheek
# while the subtle conversational rotation plays around the model's rest pose.
tube("Raised sleeve",[(.47,.04,.25),(.67,-.18,.43),(.62,-.36,.66),(.51,-.42,.88),(.46,-.43,1.06)],.218,.177,knit,torso,34,16,False)
tube("Rib-knit cuff",[(.515,-.432,.86),(.478,-.445,.97),(.455,-.454,1.07)],.135,.115,rib,torso,16,16,False)
for i in range(20):
    a=2*pi*i/20
    u,v=.139*cos(a),.115*sin(a)
    tube("Cuff rib",[(.515+u,-.432+v,.85),(.478+u,-.445+v,.96),(.455+u,-.454+v,1.066)],.004,.004,knit,torso,8,5,False)
tube("Wrist",[(.46,-.451,1.014),(.445,-.449,1.126),(.503,-.432,1.245)],.084,.059,skin,torso,14,12,False)
ell("Palm against cheek",(.483,-.439,1.296),(.105,.063,.15),skin,torso,30,22,-.38)
for i in range(4):
    x=.452+i*.033
    z=1.405+i*.013
    tube("Curled finger",[(x+.015,-.415,z-.094),(x+.039,-.435,z+.022),(x+.017,-.467,z+.048),(x-.012,-.481,z+.024),(x-.025,-.476,z-.027)],.026-i*.002,.022,skin,torso,22,10,False)
tube("Thumb",[(.456,-.466,1.236),(.407,-.481,1.293),(.407,-.474,1.352)],.035,.029,skin,torso,15,10,False)
# Fine parallel ribs on the visible knit are recessed into the cloth surface.
for i in range(37):
    xf=i/36*2-1
    x=xf*.48
    for j in range(3):
        z=.45+j*.066
        y=-.331+.119*xf*xf
        tube("Knitted wale",[(x,y+.013,z),(x+.002,y,z+.027),(x+.004,y+.006,z+.054)],
             .0021,.0017,rib,torso,6,5,False)
# Low-poly room geometry sits behind the animated portrait.
room=pivot("Room",(0,1.02,0),root)
wall=material("Plum wall",(.070,.023,.106),.93)
frameMat=material("Window trim",(.25,.135,.33),.77)
pane=material("Twilight glass",(.024,.027,.081),.4)
wood=material("Shelf",(.25,.132,.28),.7)
leaf=material("Pothos",(.136,.218,.058),.74)
neon=material("Miyu neon",(.78,.15,.63))
p=neon.node_tree.nodes.get("Principled BSDF")
p.inputs["Emission"].default_value=(.79,.17,.65,1)
p.inputs["Emission Strength"].default_value=2.9
def block(name,where,scale,mat,parent):
    bpy.ops.mesh.primitive_cube_add()
    ob=bpy.context.object
    ob.name=name
    ob.parent=parent
    ob.location=where
    ob.scale=scale
    ob.data.materials.append(mat)
    return ob
block("Wall",(0,.19,1.42),(2.7,.04,1.70),wall,room)
block("Window",(.86,.10,1.70),(.63,.035,.67),pane,room)
for x in (.25,.86,1.48):block("Window mullion",(x,.02,1.70),(.025,.056,.67),frameMat,room)
for z in (1.04,1.48,1.94,2.37):block("Window rail",(.86,.02,z),(.65,.055,.025),frameMat,room)
block("Sill",(.82,-.045,1.035),(.70,.17,.034),wood,room)
block("Desk",(-.86,-.10,.78),(.55,.19,.045),wood,room)
ell("Plush body",(-.92,-.07,.93),(.185,.12,.19),padding,room)
ell("Plush head",(-.93,-.095,1.09),(.173,.14,.136),padding,room)
for q in (-1,1):
    ell("Plush ear",(-.93+q*.119,-.081,1.18),(.064,.065,.079),padding,room)
    ell("Plush eye",(-.93+q*.051,-.231,1.094),(.014,.01,.014),dark,room,12,8)
ell("Plush muzzle",(-.93,-.232,1.052),(.056,.018,.038),rib,room,16,10)
for i in range(11):
    x=-1.15+.024*i+.096*sin(i*1.41)
    z=2.47-.086*i
    ell("Trailing leaf",(x-.22,.072,z+.22),(.060,.028,.12),leaf,room,15,9,.4*sin(i*2.1))
planter=material("Ceramic planter",(.21,.119,.205),.67)
ell("Sill planter",(1.18,-.095,1.145),(.114,.095,.145),planter,room,22,14)
for i in range(8):
    a=i*2.399
    ell("Sill plant leaf",(1.18+.133*sin(a),-.09+.056*cos(a),1.34+.045*i),
        (.067,.026,.105),leaf,room,14,8,a)
warm=material("Amber sill light",(.65,.274,.127))
lamp=warm.node_tree.nodes.get("Principled BSDF")
lamp.inputs["Emission"].default_value=(.89,.36,.17,1)
lamp.inputs["Emission Strength"].default_value=1.8
ell("Warm window light",(.94,-.15,1.092),(.036,.033,.045),warm,room,16,10)
label=bpy.data.curves.new("Miyu sign","FONT")
label.body="Miyu ♡\n  AI"
label.size=.19
label.extrude=.001
sign=bpy.data.objects.new("Miyu sign",label)
bpy.context.collection.objects.link(sign)
sign.parent=room
sign.location=(-1.13,.087,1.71)
sign.rotation_euler.x=pi/2
label.materials.append(neon)

# Batch static parts sharing a material and an animation pivot.
batches={}
for obj in list(bpy.context.scene.objects):
    if obj.type=="MESH" and not obj.data.shape_keys and not obj.modifiers:
        batches.setdefault((obj.parent,obj.data.materials[0]),[]).append(obj)
for (parent,mat),objects in batches.items():
    if len(objects)<2:continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()
    objects[0].name=parent.name+" - "+mat.name

# glTF uses object transforms for head, jaw and hair, plus named facial morph targets.
# Save a single editable idle action for the Blender preview.
for f in (1,49,97,145):
    phase=(f-1)/144*2*pi
    torso.scale=(1,1+.013*sin(phase),1+.008*sin(phase))
    torso.keyframe_insert("scale",frame=f)
    head.rotation_euler=(.028+.007*cos(phase),-.18+.009*sin(phase),.23+.007*sin(phase))
    head.keyframe_insert("rotation_euler",frame=f)
scene=bpy.context.scene
scene.frame_end=145
scene.frame_set(1)

bpy.ops.export_scene.gltf(filepath=str(out/"miyu.glb"),export_morph=True,export_morph_normal=False,export_animations=False,
    export_apply=True,export_yup=True,export_extras=False)
def light(name,loc,power,color,radius):
    d=bpy.data.lights.new(name,'AREA')
    d.energy=power
    d.color=color
    d.shape='DISK'
    d.size=radius
    o=bpy.data.objects.new(name,d)
    scene.collection.objects.link(o)
    o.location=loc
    o.rotation_euler=(Vector((0,0,1.3))-o.location).to_track_quat('-Z','Y').to_euler()
light("Softbox",(-3,-4,5),460,(1,.76,.82),4)
light("Lavender fill",(3,-3,2.3),230,(.74,.68,1),3)
light("Hair rim",(1,2,4),565,(.94,.45,1),2.5)
cam=bpy.data.cameras.new("Portrait")
camera=bpy.data.objects.new("Portrait",cam)
scene.collection.objects.link(camera)
scene.camera=camera
cam.type='ORTHO'
cam.ortho_scale=2.55
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.render.resolution_x=640
scene.render.resolution_y=640
scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new("Lavender backdrop")
scene.world.color=(.10,.075,.12)
camera.location=(.07,-6,1.44)
camera.rotation_euler=(Vector((.025,0,1.19))-camera.location).to_track_quat("-Z","Y").to_euler()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/"Miyu.blend"))
for name,loc in [('reference-angle',(.07,-6,1.44)),('three-quarter',(1.85,-6,1.56))]:
    camera.location=loc
    camera.rotation_euler=(Vector((0,0,1.21))-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(out/(name+".png"))
    bpy.ops.render.render(write_still=True)
