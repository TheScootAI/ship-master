import sys; sys.argv=sys.argv[:1]+sys.argv[1:]
from body import *
from pack import *
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from PIL import Image
t0=time.time(); I=BONES.index
baked=[p for p in PARTS if p['bake']]
def clean(c,f,small=400):
    """Little islands join what is around them."""
    e={}
    for i,t in enumerate(f.tolist()):
        for k in range(3): e.setdefault(frozenset((t[k],t[(k+1)%3])),[]).append(i)
    pr=np.array([x for x in e.values() if len(x)==2])
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    for _ in range(4):
        same=pr[c[pr[:,0]]==c[pr[:,1]]]; _,l=connected_components(coo_matrix((np.ones(len(same)),(same[:,0],same[:,1])),shape=(len(f),len(f))),directed=False); n=np.bincount(l); dif=pr[c[pr[:,0]]!=c[pr[:,1]]]
        if not (n<small).any(): break
        for x,y in np.r_[dif,dif[:,::-1]]:
            if n[l[x]]<small and n[l[y]]>=n[l[x]]: c[l==l[x]]=c[y]; n[l[x]]=10**9
    return c
def seams(p):
    """Classes of triangles that must not hang together, and lines of vertices that are cut."""
    v,f,n=p['v'],p['f'],p['name']; m=v[f].mean(1); fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); w=p['w']
    import heapq
    nb=[set() for _ in v]
    for t in f.tolist():
        for k in range(3): nb[t[k]].add(t[(k+1)%3]); nb[t[(k+1)%3]].add(t[k])
    def path(starts,ends,off):  # the shortest way along edges that stays near a line
        best={i:0. for i in starts}; prev={}; h=[(0.,i) for i in starts]; ends=set(ends)
        while h:
            c,a=heapq.heappop(h)
            if c>best[a]: continue
            if a in ends: break
            for b in nb[a]:
                x=c+np.linalg.norm(v[a]-v[b])*(1+60*off[b])
                if x<best.get(b,9e9): best[b]=x; prev[b]=a; heapq.heappush(h,(x,b))
        r=[a]; 
        while a in prev: a=prev[a]; r.append(a)
        return {frozenset(x) for x in zip(r[:-1],r[1:])}
    if n in('tunic','coat','vest'):
        arm_=clean((w[f].mean(1)[:,3:9].sum(1)>.5)*1,f) if n!='vest' else np.zeros(len(f),int); cut=set(); az=np.abs(v[:,2]-.004); av=np.zeros(len(v),bool)
        rim=border(f); rim=np.unique(rim)
        if n!='vest':
            sl=np.unique(f[arm_==1]); on=np.intersect1d(sl,np.unique(f[arm_==0])); loc=(v-q['sh'])@R; off=np.where(loc[:,0]<.0,np.abs(loc[:,2]),.05+np.abs(loc[:,2])); off[np.setdiff1d(np.arange(len(v)),sl)]=9
            s_=[on[np.argmin(np.abs(loc[on,2])+(loc[on,0]>-.02)*9)]]; e_=[i for i in rim if armt(v[i:i+1])[0]>.42]; cut|=path(s_,e_,off)
            on=[on[np.argmax(v[on,1])]]
        else: on=[i for i in rim if v[i,0]>.15 and v[i,1]>1.35]
        nk=[i for i in rim if v[i,0]<.125 and v[i,1]>1.38 and abs(v[i,2]-.004)<.03]; cut|=path(on,nk,az+np.maximum(0,1.40-v[:,1]))
        return arm_,cut
    if n=='trousers':
        loc=(v-q['hp'])@Ls; rim=np.unique(border(f)); off=np.where(loc[:,0]<0,np.abs(loc[:,2]),.05+np.abs(loc[:,2])); mid=[i for i in rim if v[i,0]==0]; s_=[mid[np.argmin(v[mid,1])]]; return np.zeros(len(f),int),path(s_,[i for i in rim if v[i,1]<.4],off)
    if n=='boot':
        b=(m-q['an'])@Ls; under=(fn[:,1]/np.linalg.norm(fn,axis=1)<-.6)&(b[:,1]<-.055); c=clean(np.where(under,1,np.where(b[:,1]>.1695,2,0)),f); bv_=(v-q['an'])@Ls
        up=set(f[c==0].ravel().tolist()); return c,path(list(up&set(f[c==2].ravel().tolist())),list(up&set(f[c==1].ravel().tolist())),np.abs(bv_[:,0])+np.where(bv_[:,2]>0,0,.2))
    return np.zeros(len(f),int),set()
def unwrap(p):
    me=bpy.data.meshes.new(p['name']); me.from_pydata([tuple(x) for x in p['v']],[],p['f'].tolist()); me.update(); o=bpy.data.objects.new(p['name'],me); bpy.context.scene.collection.objects.link(o)
    c,cuts=seams(p); bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces)==2 and (c[e.link_faces[0].index]!=c[e.link_faces[1].index] or frozenset((e.verts[0].index,e.verts[1].index)) in cuts): e.seam=True
    bm.to_mesh(me); bm.free(); me.uv_layers.new(name='uv'); 
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED',margin=.002); bpy.ops.object.mode_set(mode='OBJECT')
    u=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',u); return u.reshape(-1,3,2)
bpy.ops.wm.read_factory_settings(use_empty=True)
# the glove brings its own layout from MakeHuman
vtk={}
for f,ft,g in zip(F,FT,G):
    if g=='body': vtk[frozenset(f)]=dict(zip(f,ft))
DENS=dict(tunic=1,trousers=.92,boot=.8,glove=.85,vest=.62,coat=.66,skirt=.5)
alluv=[]
for p in baked:
    if p['name']=='glove':
        u=[]; 
        for f in hsel:
            c=vtk[frozenset(f)]
            for i in range(1,len(f)-1): u.append([VT[c[f[0]]],VT[c[f[i]]],VT[c[f[i+1]]]])
        u=np.array(u); u=u if (p['f'][0]==np.array(tris([[m[i] for i in hsel[0]]])[0])).all() else u[:,::-1]
    else: u=unwrap(p)
    # islands to the same scale
    key=np.round(u.reshape(-1,2)*2e5).astype(int); vid=p['f'].ravel(); k=np.concatenate([key,vid[:,None]],1); _,c=np.unique(k,axis=0,return_inverse=True); c=c.ravel().reshape(-1,3)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    nc=c.max()+1; _,lab=connected_components(coo_matrix((np.ones(len(c)*2),(np.r_[c[:,0],c[:,1]],np.r_[c[:,1],c[:,2]])),shape=(nc,nc)),directed=False); isl=lab[c[:,0]]
    a3=np.linalg.norm(np.cross(p['v'][p['f'][:,1]]-p['v'][p['f'][:,0]],p['v'][p['f'][:,2]]-p['v'][p['f'][:,0]]),axis=1); a2=np.abs(np.cross(u[:,1]-u[:,0],u[:,2]-u[:,0]))
    for i in np.unique(isl): s=isl==i; u[s]*=np.sqrt(a3[s].sum()/max(1e-12,a2[s].sum()))*DENS[p['name']]
    p['corner']=c; p['isl']=isl; alluv.append(u); print(p['name'],'islands',len(np.unique(isl)))
# pack all of it into the square
me=bpy.data.meshes.new('all'); V_=[];F_=[];b=0
off=0
for p,u in zip(baked,alluv):
    # split by corner so that islands stay apart
    n=p['corner'].max()+1; v=np.zeros((n,3)); v[p['corner'].ravel(),:2]=u.reshape(-1,2); V_.append(v+[off,0,0]);F_.append(p['corner']+b); b+=n; off+=5
V_=np.concatenate(V_);F_=np.concatenate(F_); me.from_pydata([tuple(x) for x in V_],[],F_.tolist()); me.update(); o=bpy.data.objects.new('all',me); bpy.context.scene.collection.objects.link(o); l=me.uv_layers.new(name='uv'); l.data.foreach_set('uv',V_[F_.ravel()][:,:2].ravel())
for x in bpy.context.selected_objects: x.select_set(False)
bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=.006,shape_method='CONVEX'); bpy.ops.object.mode_set(mode='OBJECT')
u=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',u); u=u.reshape(-1,3,2); u=u/max(1,u.max())*.985; print('uv',u.min(),u.max(),round(time.time()-t0))
at=0
for p in baked:
    n=len(p['f']); c=p['corner']; uv=np.zeros((c.max()+1,2)); uv[c.ravel()]=u[at:at+n].reshape(-1,2); p['uvs']=uv; at+=n
from PIL import ImageDraw
im=Image.new('RGB',(N,N),'white'); d=ImageDraw.Draw(im)
# ---------- low versions
for p in baked:
    n=normals(p['v'],p['f'],p['name'] not in('boot','glove')); p['n']=n
    # corners also part where the zone changes
    z=p['z'].astype(int); cz=p['corner']*16+z[:,None]; uq,ci=np.unique(cz,return_inverse=True); ci=ci.ravel().reshape(-1,3)
    v=p['v']; w=np.ones(len(v)); j=p['w']; w+=2.5*np.minimum(1,j[:,I('elb')]*2)+2.0*np.minimum(1,j[:,I('kn')]*2)+2*np.minimum(1,j[:,I('sh')]*1.5)+1.0*np.minimum(1,j[:,I('hip')])
    if p['name']=='glove': w+=3*(j[:,I('f2')]+j[:,I('f1')]+j[:,I('thumb')])
    T_,C_=lowpoly(v,p['f'],ci,p['target'],w); p['lt'],p['lc']=T_,C_; p['luv']=p['uvs'][uq//16]; p['lz']=uq%16; p['lw']=None; print(p['name'],len(p['f']),'->',len(T_),round(time.time()-t0),flush=True)
    for t in p['luv'][C_]: d.polygon([tuple(x*N) for x in t],outline=['red','blue','green','orange','purple','brown','black'][baked.index(p)%7])
im.save(OUT+'uvbody.png')
import pickle; pickle.dump(dict(parts=PARTS,hand=HAND),open(OUT+'body.pkl','wb'))
