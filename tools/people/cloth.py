# Dresses the man: a tunic and trousers from his own surface, eased off it, a few percent too big where cloth gathers, and dropped.
from where import WORK
import sys, time; sys.dont_write_bytecode=True
from man import *
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
B=lambda p: np.stack([p[...,0],-p[...,2],p[...,1]],-1); Bi=lambda p: np.stack([p[...,0],p[...,2],-p[...,1]],-1)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
body=[f for f,g in zip(F,G) if g=='body']
def grp(*n): return sum((W[a] for a in W if a.startswith(n)),np.zeros(len(V)))
wh,wa,wl,wf,wn=grp('wrist','metacarpal','finger'),grp('upperarm','lowerarm','wrist','metacarpal','finger'),grp('upperleg','lowerleg','foot','toe'),grp('foot','toe'),grp('neck02','neck03','head','jaw','levator','oculi','orbic','oris','risor','special','tongue','eye')
def along(p,a,b): d=b-a; return ((p-a)@d)/(d@d)
def make(sel): # a mesh of its own
    ids={}; f2=[]
    for f in sel:
        f2.append([ids.setdefault(i,len(ids)) for i in f])
    return np.array(list(ids)),f2
def tocloth(name,sel,lev,off,iters,keepcrease=False):
    ids,fs=make(sel); me=bpy.data.meshes.new(name); me.from_pydata([tuple(q) for q in B(P[ids])],[],fs); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True)
    s=o.modifiers.new('s','SUBSURF'); s.levels=lev; s.render_levels=lev; bpy.ops.object.modifier_apply(modifier='s')
    me=o.data; n=len(me.vertices); p=np.empty(n*3); me.vertices.foreach_get('co',p); p=p.reshape(-1,3)
    e=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',e); e=e.reshape(-1,2)
    deg=np.bincount(e.ravel(),minlength=n)
    ff=[tuple(q.vertices) for q in me.polygons]
    from collections import Counter
    # smooth like tight cloth over hollows, never closer than `off` to the skin
    q0=Bi(p); own=off(np.stack([np.abs(q0[:,0]),q0[:,1],q0[:,2]],1))
    for it in range(iters):
        a=np.zeros_like(p); np.add.at(a,e[:,0],p[e[:,1]]); np.add.at(a,e[:,1],p[e[:,0]]); a/=deg[:,None]; p=p*.4+a*.6
        if it%4==3 or it==iters-1:
            for i in range(n):
                h=SK.find_nearest(Vector(p[i])); 
                if h[0] is None: continue
                d=Vector(p[i])-h[0]; s=d.dot(h[1]); 
                if s<own[i]: p[i]+=np.array(h[1])*(own[i]-s)
    me.vertices.foreach_set('co',p.ravel()); me.update(); return o,p,e,n
def edgeverts(me):
    c=np.zeros(len(me.edges),int); 
    for q in me.polygons:
        for k in q.edge_keys: pass
    bm=bmesh.new(); bm.from_mesh(me); r=[v.index for v in bm.verts if v.is_boundary]; bm.free(); return np.array(r)
def simulate(o,p,pin,ease,frames=45,mass=.25,tension=18,bend=.09,quality=5,selfc=True):
    for name,val in(('pin',pin),('ease',ease)):
        g=o.vertex_groups.new(name=name)
        for i,w in enumerate(val): g.add([i],float(np.clip(w,0,1)),'REPLACE')
    c=o.modifiers.new('c','CLOTH'); s=c.settings; s.quality=quality; s.mass=mass; s.air_damping=2.5
    s.tension_stiffness=tension; s.compression_stiffness=tension; s.shear_stiffness=tension*.4; s.bending_stiffness=bend; s.tension_damping=8; s.compression_damping=8; s.shear_damping=8; s.bending_damping=.6
    s.vertex_group_mass='pin'; s.pin_stiffness=1; s.vertex_group_shrink='ease'; s.shrink_min=0; s.shrink_max=-.30
    q=c.collision_settings; q.collision_quality=2; q.distance_min=.003; q.use_self_collision=selfc; q.self_distance_min=.003; q.self_friction=8; q.friction=6
    c.point_cache.frame_start=1; c.point_cache.frame_end=frames; sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=frames; t=time.time()
    for f in range(1,frames+1): sc.frame_set(f); bpy.context.view_layer.update()
    ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; r=np.empty(len(ev.vertices)*3); ev.vertices.foreach_get('co',r); print(flush=True,*[o.name,len(r)//3,'verts',round(time.time()-t),'s']); return r.reshape(-1,3)
if __name__=='__main__':
    from view import *
    reset(); LEV=int(sys.argv[1]); SC=len(sys.argv)>2
    sk=mesh('skin',B(P),body); sk.modifiers.new('k','COLLISION'); sk.collision.thickness_outer=.003; sk.collision.cloth_friction=5
    SK=BVHTree.FromPolygons([tuple(q) for q in B(P)],body)
    q=SIDE[1]; 
    sel=[f for f in body if P[f][:,1].min()>.955 and wn[f].max()<.9 and P[f][:,1].max()<1.53 and wh[f].max()<.6 and wl[f].max()<.6]
    o,p,e,n=tocloth('tunic',sel,LEV,lambda m:.011-.006*ss(1.44,1.48,m[:,1])+.007*ss(1.3,1.08,m[:,1])*(m[:,0]<.24)+.007*ss(0,.3,along(m,q['sh'],q['el']))*(m[:,0]>.27),40*LEV)
    g=Bi(p); ax=np.abs(g[:,0]); lim=1; y=g[:,1]; m=np.stack([ax,g[:,1],g[:,2]],1)
    fore=along(m,q['el'],q['wr']); up=along(m,q['sh'],q['el']); d_el=np.linalg.norm(m-q['el'],axis=1); arm=(m@(q['R']@[1,0,0.])>q['sh']@(q['R']@[1,0,0.])-.09)&(ax>.2)
    bd=np.zeros(n); bd[edgeverts(o.data)]=1
    pin=np.maximum(bd,ss(.985,.970,y)); pin=np.maximum(pin,ss(1.455,1.475,y)*(np.hypot(ax,g[:,2]-.02)<.10)); isarm=ss(.16,.24,ax)*ss(1.5,1.38,y)
    cuff=ss(.86,.93,fore)*isarm*(ax>.4); pin=np.maximum(pin,cuff)
    ease=.22+.75*np.exp(-(d_el/.10)**2)+.55*np.exp(-((y-1.03)/.07)**2)*(1-isarm)+.35*ss(.4,.85,fore)*(ax>.4)+.3*np.exp(-((ax-.23)/.05)**2)*ss(1.42,1.30,y)
    ease*=1-.75*(ss(1.12,1.2,y)*(ax<.17))
    r=simulate(o,p,pin,ease,selfc=SC); np.savez(WORK+'out/tunic.npz',v=Bi(r),v0=Bi(p),f=np.array([list(z.vertices) for z in o.data.polygons],dtype=object),allow=1)
    o.hide_render=True; o.modifiers.clear(); tun=mesh('T',r,[list(z.vertices) for z in o.data.polygons],mat=mat('c',(.25,.24,.2),.9)); o.modifiers.clear(); bpy.data.objects.remove(o)
    sel=[f for f in body if P[f][:,1].max()<1.045 and wa[f].max()<.3 and wf[f].max()<.25]
    o,p,e,n=tocloth('trousers',sel,LEV,lambda m:.012+.010*ss(.92,.75,m[:,1])+.007*ss(.6,.42,m[:,1])-.022*ss(.40,.55,along(m,q['kn'],q['an'])),46*LEV)
    g=Bi(p); m=np.stack([np.abs(g[:,0]),g[:,1],g[:,2]],1); y=g[:,1]; bd=np.zeros(n); bd[edgeverts(o.data)]=1
    d_kn=np.linalg.norm(m-q['kn'],axis=1); shin=along(m,q['kn'],q['an'])
    pin=np.maximum(bd,ss(1.0,1.02,y)); pin=np.maximum(pin,ss(.50,.60,shin)*(y<.4))
    ease=.18+.5*np.exp(-(d_kn/.11)**2)+.55*np.exp(-((shin-.36)/.2)**2)*(y<.45)+.5*np.exp(-((np.hypot(m[:,0]-.06,y-.82))/.06)**2)
    r=simulate(o,p,pin,ease,tension=22,bend=.14,selfc=SC); np.savez(WORK+'out/trousers.npz',v=Bi(r),v0=Bi(p),f=np.array([list(z.vertices) for z in o.data.polygons],dtype=object),allow=1)
    fs=[list(z.vertices) for z in o.data.polygons]; bpy.data.objects.remove(o); tro=mesh('R',r,fs,mat=mat('c2',(.25,.24,.2),.9))
    lights((0,-0,1),2.0)
    sk.modifiers.clear(); shot(WORK+'out/cl1.png',(0,0,.9),(1.2,5,1.2) if 0 else (1.2,5.,1.1),900,1300,75,20)
    shot(WORK+'out/cl2.png',(0,0,.9),(-.9,-5.,1.1),900,1300,75,20)
