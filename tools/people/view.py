import bpy, numpy as np, math
from mathutils import Vector
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name,V,F,smooth=True,mat=None):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(v) for v in V],[],[tuple(int(i) for i in f) for f in F]); m.update()
    if smooth: m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
    o=bpy.data.objects.new(name,m); bpy.context.scene.collection.objects.link(o)
    if mat: m.materials.append(mat)
    return o
def mat(name,rgb,rough=0.6,sss=0,spec=0.5):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*rgb,1); b.inputs['Roughness'].default_value=rough
    if sss: b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Scale'].default_value=0.01
    return m
def lights(at=(0,0,1.6),r=1.0):
    for d,e,c,s in [((-1.2,-1.6,1.4),90,(1,.95,.88),.7),((1.6,-0.8,0.3),25,(.7,.8,1),1.0),((0.6,1.6,1.2),90,(1,.9,.8),.5)]:
        l=bpy.data.lights.new('l','AREA'); l.energy=e*r*r; l.color=c; l.size=s*r; o=bpy.data.objects.new('l',l); o.location=Vector(at)+Vector(d)*r
        o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o)
    w=bpy.data.worlds.new('w'); w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.16,.17,.19,1); bpy.context.scene.world=w
def shot(path,at,frm,w=500,h=600,lens=70,samples=24):
    s=bpy.context.scene; c=bpy.data.cameras.new('c'); c.lens=lens; o=bpy.data.objects.new('c',c); s.collection.objects.link(o)
    o.location=frm; o.rotation_euler=(Vector(at)-Vector(frm)).to_track_quat('-Z','Y').to_euler(); s.camera=o
    s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.device='CPU'; s.cycles.use_denoising=True; s.render.threads_mode='FIXED'; s.render.threads=3
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.filepath=path; s.view_settings.view_transform='AgX'
    bpy.ops.render.render(write_still=True)
