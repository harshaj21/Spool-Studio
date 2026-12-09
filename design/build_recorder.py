"""Generate the Spool Studio visualization using Blender 4.x (background, Cycles CPU).
Run: blender -b -P build_recorder.py -- /your/output/directory
The separation of rotor geometry allows stop/start animation in the browser.
"""
import bpy, math, os, sys
from mathutils import Vector
from math import sin, cos, pi
from pathlib import Path

out=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else Path.cwd()
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def mat(name,c,metal=0,rough=.43):
    m=bpy.data.materials.new(name); m.diffuse_color=(*c,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
def srgb(s):
    x=[int(s[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4) for n in x)
def paint(n,s,m=0,r=.43): return mat(n,srgb(s),m,r)
metal=paint('Pale brushed aluminium','d5d0bb',.62,.29)
bright=paint('Polished nickel','c5c6b9',.83,.19)
sage=paint('Sage gray enamel','7c8479',.23,.33)
panel=paint('Upper olive graphite enamel','424c45',.22,.36)
black=paint('Bakelite','222522',.12,.3)
recess=paint('Black oiled recess','111511',.06,.44)
tape=paint('Brown oxide on polyester','362a21',.14,.39)
wood=paint('Walnut','865e3e',.06,.43)
birch=paint('Walnut trim','a0754d',.13,.4)
cream=paint('Ivory keys','eee4cc',.12,.31)
ivory=paint('Dial face','e7cfa0',.14,.38)
rust=paint('Oxide red','a94a32',.15,.35)
ink=paint('Lettering','283027',0,.46)
label=paint('Panel screenprint','d9d6bd',.06,.56)
# Fine longitudinal irregular grain on wood, physically measured in local coordinates.
nt=wood.node_tree
coord=nt.nodes.new('ShaderNodeTexCoord'); scale=nt.nodes.new('ShaderNodeVectorMath'); scale.operation='MULTIPLY'; scale.inputs[1].default_value=(15,12,1.2)
nt.links.new(coord.outputs['Generated'],scale.inputs[0])
noise=nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value=3; noise.inputs['Detail'].default_value=2.3
nt.links.new(scale.outputs[0],noise.inputs['Vector']); ramp=nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color=(*srgb('66452d'),1); ramp.color_ramp.elements[1].color=(*srgb('a87d52'),1)
nt.links.new(noise.outputs['Fac'], ramp.inputs[0]); nt.links.new(ramp.outputs[0],nt.nodes.get('Principled BSDF').inputs['Base Color'])

def mesh(name,vs,fs,m):
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o);o.data.materials.append(m); return o
def finish(o,b=0):
    if b:
        q=o.modifiers.new('Machined edges','BEVEL');q.width=b;q.segments=3
        q=o.modifiers.new('Face normals','WEIGHTED_NORMAL');q.keep_sharp=True
    return o
def box(name,x,y,z,w,d,h,m,b=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z));o=bpy.context.object;o.name=name;o.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(m);return finish(o,b)
def disk(name,x,y,z,r,d,m,b=.012,n=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=d,rotation=(pi/2,0,0),location=(x,y,z))
    o=bpy.context.object;o.name=name;o.data.materials.append(m);return finish(o,b)
def line(name,pts,r,m):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=1;data.bevel_depth=r;data.bevel_resolution=2
    s=data.splines.new('POLY');s.points.add(len(pts)-1)
    for p,v in zip(s.points,pts):p.co=(*v,1)
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(m);return o
def arc(name,cx,cy,cz,r,a,b,m,th=.009):
    return line(name,[(cx+r*cos(t),cy,cz+r*sin(t)) for t in [a+(b-a)*k/46 for k in range(47)]],th,m)
def text(name,s,x,y,z,h,m,align='CENTER'):
    c=bpy.data.curves.new(name,'FONT');c.body=s;c.size=h;c.align_x=align;c.align_y='CENTER';c.extrude=0
    f='/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf'
    if os.path.exists(f): c.font=bpy.data.fonts.get('DejaVu Sans Condensed Bold') or bpy.data.fonts.load(f,check_existing=True)
    o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.location=(x,y,z);o.rotation_euler=(pi/2,0,0);o.data.materials.append(m);return o
def screw(x,y,z,r=.039):
    disk('Slotted nickel fastener',x,y,z,r,.012,bright,.003,24)
    line('Fastener slot',[(x-r*.63,y-.008,z-r*.27),(x+r*.63,y-.008,z+r*.27)],r*.11,black)
# Case, side veneers, removable chassis, rear ventilation, rubber feet.
box('Walnut chassis',0,0,2.24,4.98,1.65,4.25,wood,.13)
box('Back protective cap',0,.77,2.23,4.82,.17,4.04,panel,.09)
for x in [-2.456,2.456]:
    box('Solid walnut cheek',x,-.012,2.25,.18,1.79,4.26,wood,.075)
    box('Side inset hardware',x+(.087 if x>0 else -.087),.42,2.47,.033,.19,.51,black,.012)
    for z in [.37,4.10]:
        box('End-grain edge detail',x,-.03,z,.183,1.61,.015,birch,.004)
for x in (-1.85,1.85):
    for y in (-.5,.5):box('Soft rubber foot',x,y,.11,.53,.39,.15,black,.05)
box('Chassis lip',0,-.849,2.25,4.77,.17,4.19,bright,.055)
box('Upper recording panel',0,-.949,2.84,4.67,.065,2.90,panel,.035)
box('Lower recording panel',0,-.95,.846,4.67,.069,1.13,sage,.03)
box('Black panel gap',0,-.988,1.43,4.65,.024,.038,black,.006)
for x in (-2.19,2.19):
    for z in (.43,1.29,1.58,4.14): screw(x,-.994,z)
for j in range(19):box('Top cooling slit',-.86+j*.098,.19,4.375,.036,.51,.012,black,.008)
for x in (-1.32,1.32):
    box('Handle bracket',x,.05,4.40,.18,.3,.12,bright,.024)
    box('Handle upright',x,.045,4.53,.125,.18,.24,black,.04)
box('Carrying handle',0,.045,4.651,2.73,.21,.18,black,.075)
# Reel wells, flange, tape pack and physical banding behind the punched alloy faces.
reels=[(-1.13,3.16,0.12),(1.13,3.16,.56)]
face_y=-1.316
for cx,cz,phase in reels:
    disk('Reel well',cx,-1.007,cz,1.085,.062,recess,.016)
    disk('Rear reel flange',cx,-1.102,cz,1.036,.055,metal,.012)
    disk('Oxide tape pack',cx,-1.18,cz,.958,.15,tape,.015)
    for r in [.49,.57,.64,.696,.75,.82,.878,.92]:
        arc('Tape layer',cx,-1.257,cz,r,0,2*pi,black,.003)
# Tape path under pressure rollers and shield.
line('Oxide tape path',[(-1.91,-1.156,2.64),(-1.43,-1.156,1.92),(-.95,-1.156,1.80),(.98,-1.156,1.80),(1.48,-1.156,1.94),(1.93,-1.156,2.65)],.022,tape)
for x in (-1.43,1.43):
    disk('Roller mount',x,-1.055,1.97,.18,.122,black,.02)
    disk('Nickel roller',x,-1.175,1.97,.133,.17,bright,.016)
    disk('Roller cap',x,-1.27,1.97,.070,.035,black,.008)
box('Head housing',0,-1.07,1.87,1.83,.37,.48,black,.081)
box('Head shield',0,-1.253,1.88,1.62,.085,.32,metal,.05)
for k in range(12):box('Shield grille',-.54+k*.1,-1.298,1.89,.032,.01,.137,recess,.008)
# Twin VU meters with a custom printed scale and mechanical pointers.
for i,x in enumerate((-1.61,-.72)):
    box('Meter bezel',x,-1.013,.995,.82,.10,.55,black,.045)
    box('Meter print',x,-1.071,1.002,.735,.027,.425,ivory,.031)
    arc('Scale',x,-1.092,.72,.398,pi*.22,pi*.78,ink,.006)
    for j in range(13):
        a=(.22+.56*j/12)*pi;r=.4
        line('Gauge mark',[(x+(r-.028)*cos(a),-1.095,.72+(r-.028)*sin(a)),(x+(r+.014)*cos(a),-1.095,.72+(r+.014)*sin(a))],.004, rust if j<4 else ink)
    a=pi*(.65 if i==0 else .44);line('Meter needle',[(x,-1.1,.801),(x+.372*cos(a),-1.1,.762+.372*sin(a))],.009,rust)
    text('VU mark','VU',x,-1.102,.884,.068,ink)
# Grouped mechanical piano keys, a milled level knob, and on-panel legends.
text('Playback legend','TRANSPORT',.59,-.998,1.237,.093,ink)
for k,m in enumerate((cream,cream,cream,black,rust)):
    x=-.15+k*.353
    box('Key well',x,-1.002,.883,.345,.1,.44,recess,.036)
    box('Transport key',x,-1.094,.885,.295,.146,.343,m,.043)
    if k<3: text('Transport symbol',['II','<','>'][k],x,-1.173,.89,.088,ink)
disk('Level knob surround',1.82,-1.015,.9,.29,.063,black,.014)
disk('Level cap',1.82,-1.11,.90,.242,.15,metal,.022)
disk('Brushed knob face',1.82,-1.191,.90,.203,.021,bright,.009)
line('Level indicator',[(1.82,-1.206,.96),(1.77,-1.206,1.075)],.013,black)
for a in range(13):
    q=pi*(.05+a*.9/12)
    line('Level index',[(1.82+.297*cos(q),-1.001,.90+.297*sin(q)),(1.82+.331*cos(q),-1.001,.90+.331*sin(q))],.009,ink)
text('Meter legend','STEREO   •   LEVEL',-1.17,-.992,.57,.106,ink)
text('Machine mark','S P O O L',0,-.992,4.057,.112,label)
text('Serial face','MONITOR',1.81,-.995,.505,.087,ink)
# Mathematically constructed faceplates with three generous curved sector openings.
def rotor(cx,cz,phase):
    verts=[]; faces=[]
    def vertex(r,a,y):
        v=(r*cos(a),y,r*sin(a));verts.append(v);return len(verts)-1
    def quad(a,b,c,d):faces.append((a,b,c,d))
    # Four concentric annuli across two planes. Only the outer ring, hub and spokes are filled.
    n=180; per=n//3
    theta=[2*pi*i/n for i in range(n)]
    for face in [0,1]:
        for i,a in enumerate(theta):
            t=i%per;delta=min(t,per-t)
            # Tapered, rounded sector slots narrowing near each spoke.
            s=min(1, max(0,(delta-5)/5)); s=(1-(1-s)**2)**.5
            ri=.58-.181*s;ro=.58+.277*s
            for r in (.152,ri,ro,1.026):vertex(r,a,-.023 if not face else .023)
    def v(f,i,j):return f*n*4+(i%n)*4+j
    for i in range(n):
        j=(i+1)%n
        for f in (0,1):
            for band in (0,2):
                q=[v(f,i,band),v(f,i,band+1),v(f,j,band+1),v(f,j,band)]
                faces.append(tuple(q if not f else q[::-1]))
        for rr in range(4):
            q=[v(0,i,rr),v(0,j,rr),v(1,j,rr),v(1,i,rr)]
            faces.append(tuple(q if rr in (0,2) else q[::-1]))
    o=mesh('Turning pierced aluminium reel',verts,faces,metal);o.location=(cx,face_y,cz);o.rotation_euler.y=phase
    # Merge coincident points where aperture closes to create continuous spokes.
    import bmesh
    bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00002);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
    finish(o,.012)
    for a in (0,2*pi/3,4*pi/3):
        x=.306*cos(a);z=.306*sin(a);pin=disk('Reel assembly pin',0,0,0,.031,.012,black,.004,20);pin.parent=o;pin.location=(x,-.027,z)
    return o
rotors=[rotor(*r) for r in reels]
for x,z,p in reels:
    disk('Spindle cup',x,-1.36,z,.205,.102,black,.018)
    disk('Spindle lock',x,-1.427,z,.145,.089,bright,.015)
    disk('Spindle inset',x,-1.481,z,.075,.032,black,.008)
    box('Spindle tab',x,-1.499,z,.099,.016,.034,bright,.008)
def aim(o,t):o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(6.9,-14.5,7.75));cam=bpy.context.object;aim(cam,(0,-.02,2.30));scene.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=6.85
def area(n,p,t,energy,size,color):
    a=bpy.data.lights.new(n,'AREA');a.energy=energy;a.shape='DISK';a.size=size;a.color=color
    o=bpy.data.objects.new(n,a);bpy.context.collection.objects.link(o);o.location=p;aim(o,t)
area('Softbox left',(-4,-5.5,9),(0,0,2),900,6,(1,.92,.79))
area('Front fill',(2,-6,5),(0,-1,2),480,5,(.91,.94,1))
area('Rim softbox',(4,3,7),(0,0,2),770,4,(1,.84,.66))
scene.world=bpy.data.worlds.new('Studio environment');scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.72,.73,.69,1);scene.world.node_tree.nodes['Background'].inputs[1].default_value=.45
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=24;scene.cycles.use_denoising=False;scene.cycles.max_bounces=4;scene.render.film_transparent=True
scene.render.resolution_x=810;scene.render.resolution_y=700;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA';scene.view_settings.view_transform='AgX'
scene.render.threads_mode='FIXED';scene.render.threads=4
scene.render.filepath=str(out/'recorder.png');bpy.ops.render.render(write_still=True)
# Camera-space correspondence of the reel planes for the packaging stage.
from bpy_extras.object_utils import world_to_camera_view as proj
import json
def pixels(p):
    q=proj(scene,cam,Vector(p));return [q.x*scene.render.resolution_x,(1-q.y)*scene.render.resolution_y]
coords=[]
for cx,cz,phase in reels:
    y=face_y-.027
    coords.append([pixels((cx,y,cz)),pixels((cx+1,y,cz)),pixels((cx,y,cz+1))])
(out/'projection.json').write_text(json.dumps(coords))
# A loop spans one third of a turn, the exact symmetry interval of the front flange.
# Rendering only the reel region saves time. The rest of the scene uses the still.
if '--animate' in sys.argv:
    (out/'motion-frames').mkdir(exist_ok=True)
    for k,rot in enumerate(rotors):
        base=rot.rotation_euler.y
        for t,spin in [(1,0),(31,2*pi/3)]:
            rot.rotation_euler.y=base+spin
            rot.keyframe_insert(data_path='rotation_euler',index=1,frame=t)
        for fc in rot.animation_data.action.fcurves:
            for key in fc.keyframe_points:key.interpolation='LINEAR'
    xs=[];ys=[]
    for center,u,v in coords:
        dx=(u[0]-center[0],v[0]-center[0]);dy=(u[1]-center[1],v[1]-center[1])
        for k in range(40):
            a=2*pi*k/40
            xs.append(center[0]+1.04*(cos(a)*dx[0]+sin(a)*dx[1]))
            ys.append(center[1]+1.04*(cos(a)*dy[0]+sin(a)*dy[1]))
    scene.render.use_border=True;scene.render.use_crop_to_border=False
    scene.render.border_min_x=max(0,min(xs)/810-.008);scene.render.border_max_x=min(1,max(xs)/810+.008)
    scene.render.border_min_y=max(0,1-max(ys)/700-.008);scene.render.border_max_y=min(1,1-min(ys)/700+.008)
    scene.render.filepath=str(out/'motion-frames'/'f_');scene.frame_start=1;scene.frame_end=30
    # A short tool-room loop; objects outside the rotor faces are taken from the still.
    scene.cycles.samples=10
    bpy.ops.render.render(animation=True)
