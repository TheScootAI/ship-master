# Everything below the head: cloth, boots, gloves and all that is sewn on, as one half with one atlas. Low triangles, high normals.
from where import WORK
import sys, time, os; sys.dont_write_bytecode=True
from man import *
from lowpoly import lowpoly
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from skimage import measure
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
OUT=WORK+'out/'
q=SIDE[1]; N=1024
def tris(f): 
    r=[]
    for p in f: r+= [[p[0],p[i],p[i+1]] for i in range(1,len(p)-1)]
    return np.array(r,int)
def half(v,f):
    bm=bmesh.new(); vs=[bm.verts.new(p) for p in v]
    for p in f: bm.faces.new([vs[i] for i in p])
    g=bm.verts[:]+bm.edges[:]+bm.faces[:]; bmesh.ops.bisect_plane(bm,geom=g,dist=1e-5,plane_co=(0,0,0),plane_no=(1,0,0),clear_inner=True)
    bmesh.ops.triangulate(bm,faces=bm.faces[:]); bm.verts.index_update(); v=np.array([p.co[:] for p in bm.verts]); f=np.array([[p.index for p in t.verts] for t in bm.faces]); bm.free()
    v[np.abs(v[:,0])<2e-4,0]=0; return v,f
def cut(v,f,keep):  # keep the part where keep(v) is above zero; triangles are cut
    bm=bmesh.new(); vs=[bm.verts.new(p) for p in v]
    for p in f: bm.faces.new([vs[i] for i in p])
    d=keep(v); bmesh.ops.delete(bm,geom=[t for t in bm.faces if max(d[p.index if False else vs.index(p)] for p in t.verts)<0] if False else [],context='FACES')
    return bm
def drop(v,f,ok): f=f[ok]; u=np.unique(f); m=-np.ones(len(v),int); m[u]=np.arange(len(u)); return v[u],m[f],u
def along(p,a,b): d=b-a; return ((p-a)@d)/(d@d)
def outward(v,f,c):  # turn the triangles so that they look away from c(p)
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); m=v[f].mean(1); return f if np.sum(n*(m-c(m)))>0 else f[:,::-1]
# ---------- skin weights, from the man, onto the bones of the game
BONES=['hips','belly','chest','sh','top','elb','low','pro','wrist','f1','f2','thumb','hip','thigh','kn','shin','foot']
def near(p): return SKIN.find_nearest(Vector(p))
SKF=[f for f,g in zip(F,G) if g=='body']; SKIN=BVHTree.FromPolygons([tuple(p) for p in P],SKF)
def smooth(v,f,w,n,lam=.5):
    e=np.unique(np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),axis=1),axis=0); deg=np.bincount(e.ravel(),minlength=len(v))[:,None]
    for _ in range(n): a=np.zeros_like(w); np.add.at(a,e[:,0],w[e[:,1]]); np.add.at(a,e[:,1],w[e[:,0]]); w=w*(1-lam)+a/np.maximum(deg,1)*lam
    return w
def clothweights(v):
    """By place: how far along the trunk or a limb, with a half-way bone in the middle of every joint."""
    m=v.copy(); w=np.zeros((len(v),len(BONES))); I=BONES.index
    R=q['R']; loc=(m-q['sh'])@R; t=-loc[:,1]  # down the arm
    isarm=ss(-.075,-.030,np.where(loc[:,0]>-.12,t-.55*np.maximum(0,-loc[:,0]-.02)*0,-9)+np.minimum(0,(loc[:,0]+.03))*.9)*(m[:,1]>.8)*(m[:,0]>.12)
    fore=t-.28
    a=ss(-.045,.075,t); shw=isarm*(1-a); topw=isarm*a
    e=ss(-.065,-.004,fore); lo=ss(.004,.065,fore)
    w[:,I('sh')]=shw; w[:,I('top')]=topw*(1-e); w[:,I('elb')]=topw*(e-lo); L=topw*lo
    p1=ss(.06,.13,fore); p2=ss(.13,.20,fore); w[:,I('low')]=L*(1-p1); w[:,I('pro')]=L*(p1-p2*p1); w[:,I('wrist')]=L*p1*p2
    rest=1-isarm; y=m[:,1]
    c1=ss(.95,1.02,y); c2=ss(1.03,1.13,y); chest=rest*c2; belly=rest*(c1-c2*c1); down=rest*(1-c1)
    Lr=q['L']; lk=(m-q['hp'])@Lr; tl=-lk[:,1]
    front=np.clip(-m[:,2]/.12,-1,1)
    tl=tl+.09*ss(.075,.02,m[:,0])*ss(.885,.815,y) # the crotch goes along with the legs, or it would hang under a seated man like a tail
    k1=ss(-.060,.010,tl-.02*front+.25*np.minimum(0,m[:,0]-.055)); k2=ss(.015,.105,tl-.02*front+.25*np.minimum(0,m[:,0]-.055))
    leg=down
    w[:,I('hips')]+=leg*(1-k1); w[:,I('hip')]=leg*(k1-k1*k2); T=leg*k1*k2
    kn=tl-.42; a=ss(-.075,-.004,kn); b=ss(.004,.075,kn); w[:,I('thigh')]=T*(1-a); w[:,I('kn')]=T*(a-b); w[:,I('shin')]=T*b
    w[:,I('chest')]=chest; w[:,I('belly')]=belly
    return w/w.sum(1,keepdims=True)
def fromseam(v,f): # how far over the cloth the middle is
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import dijkstra
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); g=coo_matrix((np.linalg.norm(v[e[:,0]]-v[e[:,1]],axis=1)+1e-9,(e[:,0],e[:,1])),shape=(len(v),len(v))).tocsr(); return np.minimum(dijkstra(g,directed=False,indices=np.where(v[:,0]==0)[0],min_only=True),9)
def soft(v,f,n=26): # near the middle both legs pull, evenly in the very middle, or he would tear in two
    w=smooth(v,f,clothweights(v),n); o=(.5*(1-ss(.0,.07,fromseam(v,f)))*ss(.655,.742,v[:,1]))[:,None]; out=np.zeros((len(v),31)); out[:,:17]=w; out[:,26:31]=w[:,12:17]*o; out[:,12:17]=w[:,12:17]*(1-o); return out
def whole(v,f,small=300): # without the crumbs that a cut leaves
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]]]); _,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(v),len(v))),directed=False); n=np.bincount(l[f[:,0]],minlength=l.max()+1); v,f,_=drop(v,f,n[l[f[:,0]]]>small); return v,f
PARTS=[]  # name, v, f, weights, zone, baked (bool), uv or None
ZONE=dict(suit=0,dark=1,trim=2,steel=3,vest=4,glint=5,coat=6,glove=7,cuffs=8,sole=9)
def part(name,v,f,w,zone,bake=True,uv=None,group='base',tri=None,seam=None):
    z=np.full(len(f),ZONE[zone]) if isinstance(zone,str) else zone
    PARTS.append(dict(name=name,v=np.asarray(v,float),f=np.asarray(f,int),w=w,z=z,bake=bake,uv=uv,group=group,target=tri,seam=seam))
def rigid(n,bone): w=np.zeros((n,len(BONES))); w[:,BONES.index(bone)]=1; return w
def grid(rows,closed=False):
    """Triangles between rows of points."""
    r,c=len(rows),len(rows[0]); v=np.concatenate(rows); f=[]
    for i in range(r-1):
        for k in range(c if closed else c-1): a,b=i*c+k,i*c+(k+1)%c; f+=[[a,b,a+c],[b,b+c,a+c]]
    return v,np.array(f)
def tree(v,f): return BVHTree.FromPolygons([tuple(p) for p in v],[tuple(int(i) for i in t) for t in f])
def hit(tr,o,d,far=1):
    h=tr.ray_cast(Vector(o),Vector(d),far); return None if h[0] is None else np.array(h[0])
def outer(tr,o,d,far=.4):  # the outermost surface seen from an axis
    o=np.array(o,float); d=np.array(d,float); return hit(tr,o+d*far,-d,far)
def clip(v,f,s,extra=None):
    """What is left of a mesh where s > 0, with its triangles cut along s = 0."""
    v=[*map(np.array,v)]; s=list(s); new=[]; mid={}
    def m(a,b):
        k=(min(a,b),max(a,b))
        if k not in mid: t=s[a]/(s[a]-s[b]); mid[k]=len(v); v.append(v[a]*(1-t)+v[b]*t); s.append(0.)
        return mid[k]
    for t in f:
        p=[i for i in t if s[i]>0]
        if len(p)==3: new.append(list(t))
        elif len(p):
            poly=[]
            for i in range(3):
                a,b=t[i],t[(i+1)%3]
                if s[a]>0: poly.append(a)
                if (s[a]>0)!=(s[b]>0): poly.append(m(a,b))
            new+= [[poly[0],poly[i],poly[i+1]] for i in range(1,len(poly)-1)]
    v=np.array(v); f=np.array(new); u,inv=np.unique(f,return_inverse=True); v,f=v[u],inv.reshape(-1,3)
    # weld slivers
    k=np.round(v/1e-5).astype(int); _,fi,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); v,f=v[fi],inv.ravel()[f]; f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])]; return v,f
def normals(v,f,mid=True):
    n=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3): np.add.at(n,f[:,k],c)
    if mid: n[np.abs(v[:,0])<1e-5,0]=0
    return n/np.maximum(1e-12,np.linalg.norm(n,axis=1))[:,None]
def relax(v,f,n,pinned=None,lam=.6):
    z=np.abs(v[:,0])<1e-5; w=v.copy()
    for _ in range(n):
        w=smooth(v,f,w,1,lam); w[z,0]=0
        if pinned is not None: w[pinned]=v[pinned]
    return w
def border(f):
    e=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),axis=1); u,c=np.unique(e,axis=0,return_counts=True); return u[c==1]
S1=sys.argv[1] if len(sys.argv)>1 else ''
def garment(n):
    d=np.load(OUT+n+S1+'.npz',allow_pickle=True); v,v0=d['v'],d['v0']; f=np.array([list(x) for x in d['f']]); f=f[(v0[f][:,:,0]>-8e-4).all(1)]; mid=np.abs(v0[:,0])<8e-4; v=v.copy()
    y=v[:,1]; soft=.5*(v[:,0]+.007+np.sqrt((v[:,0]-.007)**2+.012**2)); k=ss(.83,.79,y) if n=='trousers' else 0; v[:,0]=np.where(mid,0,np.maximum(v[:,0]*(1-k)+soft*k,.0008)); u,i=np.unique(f,return_inverse=True); f=i.reshape(f.shape); return v[u],np.concatenate([f[:,[0,1,2]],f[:,[0,2,3]]])
NECK=lambda z:1.446+.024*np.clip((z-.013)/.09*.5+.5,0,1)
R,Ls=q['R'],q['L']
armt=lambda m:-((m-q['sh'])@R)[:,1]; legt=lambda m:-((m-q['hp'])@Ls)[:,1]
rad2=lambda m:np.hypot(m[:,0],m[:,2]-.012)
tv,tf=garment('tunic'); tv,tf=clip(tv,tf,tv[:,1]-.984); tv,tf=clip(tv,tf,.28+.196-armt(tv)); tv,tf=clip(tv,tf,np.maximum(NECK(tv[:,2])-tv[:,1],tv[:,0]-.079))
k_=ss(-.016,-.001,tv[:,1]-NECK(tv[:,2]))*ss(.128,.100,np.hypot(tv[:,0],tv[:,2]-.013)); tv[:,0]*=1-.07*k_; tv[:,2]=.013+(tv[:,2]-.013)*(1-.07*k_)
a_=armt(tv); k_=.10*ss(.425,.450,a_)*(tv[:,0]>.4)+.035*np.exp(-((a_-.127)/.020)**4)*(tv[:,0]>.25)*ss(-.02,.02,a_); ax_=q['sh']+a_[:,None]*(R@[0,-1.,0]); tv=tv+(ax_-tv)*k_[:,None] # the sleeve gives way to what is sewn over it
tf=outward(tv,tf,lambda m:np.where((armt(m)>.05)[:,None]&(m[:,:1]>.22),q['sh']+(armt(m)[:,None])*(R@[0,-1,0]),np.stack([0*m[:,0],m[:,1],0*m[:,0]],1)))
rv,rf=garment('trousers'); rv,rf=clip(rv,rf,1.016-rv[:,1]); rv,rf=clip(rv,rf,.42+.352*.66-legt(rv))
legaxis=lambda m:q['hp']+np.maximum(legt(m),0)[:,None]*(Ls@[0,-1,0])
# into the boots, with some of it left hanging over the edge
t=(legt(rv)-.42)/.352; ax=legaxis(rv); d=rv-ax; r=np.linalg.norm(d,axis=1); lim=.0545+(1-ss(.40,.485,t))*.06; inn=np.minimum(r,np.where(t>.40,lim,r)); rv=ax+d*(inn/np.maximum(r,1e-9))[:,None]
rf=outward(rv,rf,lambda m:np.where((legt(m)>.12)[:,None],legaxis(m),np.array([[.0,1,0]])*m))
rl=relax(rv,rf,6); loc_=(rv-q['hp'])@Ls; k_=np.maximum(np.exp(-((legt(rv)-.52)/.07)**4),ss(-.05,-.075,loc_[:,0])*ss(.84,.80,rv[:,1]))[:,None]; rv=rv*(1-k_)+rl*k_; rl=relax(rv,rf,18); k_=(ss(.060,.030,rv[:,0])*ss(.88,.84,rv[:,1])*ss(.70,.76,rv[:,1]))[:,None]; rv=rv*(1-k_)+rl*k_
k_=ss(.0,.03,rv[:,2])*ss(.80,.86,rv[:,1])*ss(1.0,.95,rv[:,1])*ss(.135,.10,rv[:,0]); w_=rv.copy() # cloth hangs straight over the seat, it does not follow what is under it
for _ in range(160): w_=relax(w_,rf,1); w_[:,2]=rv[:,2]+np.maximum(0,w_[:,2]-rv[:,2])*k_; w_[:,:2]=rv[:,:2]
rv=w_
tv,tf=whole(tv,tf); rv,rf=whole(rv,rf); Ttree=tree(tv,tf); Rtree=tree(rv,rf); Ctree=tree(np.concatenate([tv,rv]),np.concatenate([tf,rf+len(tv)]))
part('tunic',tv,tf,soft(tv,tf),'suit',tri=2200,group='tunic'); part('trousers',rv,rf,soft(rv,rf,12),'suit',tri=1500)
def gusset(): # each leg gets an inside where the two touch, so that they can part
    from scipy.spatial import Delaunay; w=soft(rv,rf,12); e=np.unique(border(rf)); e=e[(rv[e,0]<.012)&(rv[e,1]<.765)&(rv[e,1]>.58)]; c=np.array([-.028,.692]); d=rv[e][:,2:0:-1]-c; a=np.arctan2(d[:,1],d[:,0]); r=np.linalg.norm(d,axis=1); way=[]
    for k in np.linspace(-np.pi,np.pi,41)[:-1]:
        near_=np.abs((a-k+np.pi)%(2*np.pi)-np.pi)<.12; m=np.where(near_)[0]
        if len(m): way.append(e[m[r[m].argmax()]])
    way=list(dict.fromkeys(way)); P=rv[way].copy()
    G=np.array([[0,y,z] for y in np.arange(.63,.76,.03) for z in np.arange(-.10,.06,.028)]); T=Delaunay(P[:,2:0:-1]); G=G[T.find_simplex(G[:,2:0:-1])>=0]; G=G[np.linalg.norm(G[:,None,1:]-P[None,:,1:],axis=2).min(1)>.012]
    v=np.concatenate([P,G]); t=Delaunay(v[:,2:0:-1]).simplices; d=1/np.linalg.norm(G[:,None]-P[None],axis=2)**2; wg=(d[:,:,None]*w[way][None]).sum(1)/d.sum(1)[:,None]
    n=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])[:,0]; t=np.where((n>0)[:,None],t[:,::-1],t); print('gusset',len(way),len(v),len(t)); part('gusset',v,t,np.concatenate([w[way],wg]),'suit',bake=False)
    nn=normals(rv,rf)[way]*.8+[-.6,0,0]; nn=np.concatenate([nn,np.tile([-1.,0,0],(len(G),1))]); global GN; GN=nn/np.linalg.norm(nn,axis=1)[:,None] # rounds over from the front and the back of the leg
gusset()
# ---------- rings
def limbring(tr,o,dn,ex,ez,ts,offs,n=14,zone='suit',name='ring',group='base',base=None):
    rows=[]
    for t,off in zip(ts,offs):
        row=[]
        for i in range(n):
            a=i/n*2*np.pi; d=ex*np.cos(a)+ez*np.sin(a); h=outer(tr,o+dn*t,d,.13); r=.04 if h is None else np.linalg.norm(h-(o+dn*t)); row.append(r)
        row=np.array(row); 
        for _ in range(2): row=np.maximum(row,(np.roll(row,1)+np.roll(row,-1))/2)
        rows.append(np.array([o+dn*t+(ex*np.cos(i/n*2*np.pi)+ez*np.sin(i/n*2*np.pi))*(row[i]+off) for i in range(n)]))
    if name=='band': m_=np.max([np.linalg.norm((x-o-dn*t),axis=1) for x,t in zip(rows[1:-1],ts[1:-1])],0); rows=[o+dn*t+(ex*np.cos(np.arange(n)/n*2*np.pi)[:,None]+ez*np.sin(np.arange(n)/n*2*np.pi)[:,None])*(m_+c)[:,None] for t,c in zip(ts,(-.006,-.0006,0,-.0006,-.006))]
    v,f=grid(rows,True); f=outward(v,f,lambda m:o+(((m-o)@dn)[:,None])*dn); part(name,v,f,clothweights(v),zone,bake=False,group=group); return v,f
dn,ex,ez=R@[0,-1.,0],R@[1.,0,0],np.array([0,0,1.])
limbring(Ttree,q['sh'],dn,ex,ez,[.112,.1125,.127,.1415,.142],[-.003,.0036,.0042,.0036,-.003],zone='trim',name='band',group='belt')
w=.28; limbring(Ttree,q['sh'],dn,ex,ez,[w+.160,w+.160,w+.163,w+.205,w+.207,w+.200],[-.004,.0075,.0090,.0095,.0080,-.008],zone='suit',name='cuff',group='belt')
def trunkring(ys,offs,n=15,zone='dark',name='belt',a0=0,group='base',tr=Ctree):
    rows=[]; hull=None
    A=np.linspace(-np.pi/2+a0,np.pi/2,n)  # from the front, around his right side, to the back
    for y,off in zip(ys,offs):
        r=np.array([np.linalg.norm(outer(tr,(0,y,.0),(np.cos(a),0,np.sin(a)),.35)-np.array([0,y,0])) for a in A]); 
        for _ in range(2): r=np.maximum(r,(np.r_[r[1],r[:-1]]+np.r_[r[1:],r[-2]])/2)
        rows.append(np.stack([np.cos(A)*(r+off),0*A+y,np.sin(A)*(r+off)],1))
    v,f=grid(rows); 
    if a0==0: v[np.abs(v[:,0])<1e-4,0]=0
    f=outward(v,f,lambda m:np.stack([0*m[:,0],m[:,1],0*m[:,0]],1)); return v,f
mid=np.array([.976,.976,.979,1.021,1.024,1.024]); v,f=trunkring(mid,[-.004,.0055,.0075,.0075,.0055,-.004]); BELT=(v,f); part('belt',v,f,clothweights(v),'dark',bake=False,group='belt')
belt=tree(v,f)
def tuck(v): # what is under the belt stays under it
    for i in np.where(np.abs(v[:,1]-1.0)<.034)[0]:
        r=np.hypot(v[i,0],v[i,2]); 
        if v[i,0]>.28 or r<1e-6: continue
        y=np.clip(v[i,1],.9795,1.0205); h=outer(belt,(0,y,0),(v[i,0]/r,0,v[i,2]/r),.35)
        if h is None: continue
        lim_=np.hypot(h[0],h[2])-.0035; k=1-ss(.022,.034,abs(v[i,1]-1.0)); 
        if r>lim_: v[i,[0,2]]*=1+(lim_/r-1)*k
tuck(tv); tuck(rv)
def slab(name,fn,us,vs,zone,lift,rim=.35,base=-.002,weights=None,group='base'):
    """A plate laid over something: fn(u,v,lift) gives the point."""
    n,m=len(us),len(vs); rows=[]
    for i,a in enumerate(us): rows.append(np.array([fn(a,b,lift) for b in vs]))
    v,f=grid(rows); nv=len(v); up=np.array([fn(us[n//2],vs[m//2],lift+.01)])-np.array([fn(us[n//2],vs[m//2],lift)]); nn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]).sum(0)
    if nn@up[0]<0: f=f[:,::-1]
    # the sides
    loop=[(0,k) for k in range(m)]+[(i,m-1) for i in range(1,n)]+[(n-1,k) for k in range(m-2,-1,-1)]+[(i,0) for i in range(n-2,0,-1)]
    lo=np.array([fn(us[i],vs[k],base) for i,k in loop]); top=[i*m+k for i,k in loop]; L=len(loop); g=[]
    for i in range(L): a,b=top[i],top[(i+1)%L]; c,d=nv+i,nv+(i+1)%L; g+=[[a,b,c],[b,d,c]]
    v2=np.concatenate([v,v[top],lo]); g=np.array(g); g2=g.copy(); 
    # own corners for the sides so that the edge stays an edge
    idx={t:nv+i for i,t in enumerate(top)}; g2=np.array([[ (idx[x] if x<nv else x+L) for x in tt] for tt in g]); c=v.mean(0); g2=g2 if np.sum(np.cross(v2[g2[:,1]]-v2[g2[:,0]],v2[g2[:,2]]-v2[g2[:,0]])*(v2[g2].mean(1)-c))>0 else g2[:,::-1]
    f=np.concatenate([f,g2]); z=np.full(len(f),ZONE[zone]) if isinstance(zone,str) else zone(v2[f].mean(1))
    w=clothweights(v2) if weights is None else weights(v2); part(name,v2,f,w,z,bake=False,group=group); return v2,f
def front(tr):
    def f(x,y,l):
        x=max(x,1e-4); yy=y; h=None
        while h is None: h=hit(tr,(x,yy,-.45),(0,0,1.)); yy-=.004
        return np.array([x,y,h[2]-l+(y-yy-.004)*.5])
    return f
def back(tr): return lambda x,y,l:(lambda h:np.array([x,y,h[2]+l]))(hit(tr,(x,y,.45),(0,0,-1.)))
def above(tr): return lambda x,z,l:(lambda h:np.array([x,h[1]+l,z]))(hit(tr,(x,1.7,z),(0,-1.,0)))
slab('buckle',front(belt),[0,.012,.026,.031],[.978,.982,1.018,1.022],'steel',.0045,group='belt'); slab('plate',front(belt),[0,.010,.020],[.988,1.012],'dark',.0062,base=.004,group='belt')
for x in (.085,.155): 
    a=np.arctan2(-np.sqrt(max(0,.02-x*x*.5)),x)
# loops that hold the belt
bw=.5*(clothweights(np.array([[.1,1.0,-.1]])))
top_=above(Ttree)
boards=lambda v:(lambda w:w)(clothweights(v)*.55+rigid(len(v),'chest')*.45)
slab('board',lambda x,z,l:top_(x,z*(1-.25*ss(.13,.09,x)),l),[.105,.110,.150,.158,.166,.174,.182,.226,.231],[-.042,-.038,0,.038,.042],lambda c:np.where(((np.abs(c[:,0]-.154)<.0045)|(np.abs(c[:,0]-.170)<.0045)|(np.abs(c[:,0]-.178)<0))&(np.abs(c[:,2])<.2),ZONE['dark'],ZONE['trim']),.0075,weights=boards,group='belt')
def button(name,p,n,r,zone='trim',group='base',w=None,half=False):
    n=np.array(n,float); n/=np.linalg.norm(n); a=np.cross(n,[0,1,0]); a/=np.linalg.norm(a); b=np.cross(n,a); S=6; ang=np.linspace(-np.pi/2,np.pi/2,S//2+1) if half else np.arange(S+2)/(S+2)*2*np.pi
    if half and a[0]<0: a=-a
    rows=[np.array([p+n*h+(a*np.cos(t)+b*np.sin(t))*k*r for t in ang]) for h,k in((-.001,1),(.0018,1),(.003,.72),(.0033,.05))]; v,f=grid(rows,not half); 
    if half: v[np.abs(v[:,0])<1e-3,0]=0
    f=outward(v,f,lambda m:np.array([p-n*.004]*len(m))); part(name,v,f,np.repeat(clothweights(np.array([p])),len(v),0) if w is None else w(v),zone,bake=False,group=group)
fr=front(Ttree)
for y in (1.075,1.15,1.225,1.30,1.375): p=fr(.0005,y,.002); p[0]=0; button('button',p,(0,.05,-1),.0062,half=True,group='shirt')
button('pocketbutton',fr(.112,1.279,.004),(.2,0,-1),.0052,group='shirt')
bk=back(Ttree)
slab('strap',lambda y,x,l:bk(x,y,l),[1.018,1.06,1.10,1.15,1.20,1.25,1.30,1.345,1.385,1.41],[.082,.085,.115,.118],'dark',.0045,group='harness')
slab('cross',lambda x,y,l:bk(max(x,.0),y,l),[0,.02,.045,.082],[1.262,1.266,1.294,1.298],'dark',.0050,group='harness')
slab('ringplate',lambda x,y,l:bk(x,y,l),[.078,.083,.117,.122],[1.258,1.263,1.297,1.302],'steel',.0062,group='harness')
# collar: stands up around the neck, open a little in front
def collar():
    A=np.linspace(-np.pi/2,np.pi/2,14); C=np.array([0,0,.013]); rows=[]
    f_=lambda a:(np.sin(a)+1)/2 # 0 in front, 1 behind
    def row(r,y): return np.array([C+[np.cos(a)*r*1.0,y(a),np.sin(a)*r*1.02] for a in A])
    top=lambda a:1.508+.020*f_(a); y0=lambda a:1.446+.024*f_(a)
    r0=np.array([(lambda h:.088 if h is None else np.linalg.norm(h-(C+[0,y0(a)-.007,0])))(outer(Ttree,C+[0,y0(a)-.007,0],(np.cos(a),0,np.sin(a)),.16)) for a in A])
    for _ in range(3): r0=(r0+np.r_[r0[1],r0[:-1]]+np.r_[r0[1:],r0[-2]])/3
    r0=np.maximum(r0,.091)
    b_=.0045*f_(A)**2 # room for the neck when he bows
    for r,y in((r0-.006,lambda a:y0(a)-.020),(r0+.0045,lambda a:y0(a)-.010),(r0*(.45+.3*np.cos(A)**2)+.074*(.55-.3*np.cos(A)**2)+.002,lambda a:y0(a)*.6+top(a)*.4),(.0745+b_,lambda a:top(a)-.006),(.0738+b_,lambda a:top(a)-.0015),(.0718+b_,lambda a:top(a)),(.0700+b_,lambda a:top(a)-.002),(.0715+b_,lambda a:top(a)-.030)): rows.append(np.array([C+[np.cos(a)*rr,y(a),np.sin(a)*rr*1.02] for a,rr in zip(A,np.broadcast_to(r,A.shape))]))
    v,f=grid(rows); v[np.abs(v[:,0])<1e-4,0]=0; f=outward(v,f,lambda m:np.array([[0,0,.013]])+m*[0,1,0]); n=len(A)-1
    # inside rows look inward
    z=np.full(len(f),ZONE['suit']); z[2*n*3:2*n*5]=ZONE['trim']; part('collar',v,f,rigid(len(v),'chest'),z,bake=False)
    # the tab with his rank
    P=lambda a,y,l:C+[np.cos(a)*(.0785+l+(1.520-y)*.22),y,np.sin(a)*(.0785+l+(1.520-y)*.22)*1.02]
    slab('tab',lambda a,y,l:P(a,y,l),[-np.pi/2+.14,-np.pi/2+.19,-np.pi/2+.52,-np.pi/2+.56],[1.481,1.485,1.499,1.503],'trim',.0032,weights=lambda v:rigid(len(v),'chest'))
collar()
# ---------- vest and coat, from the tunic
arm=np.hypot(tv[:,0]-.275,(tv[:,1]-1.355)/1.3)
sv=relax(tv,tf,14); 
def shell(off,extra=0): n=normals(sv,tf); return sv+n*(off+np.asarray(extra))[:,None] if np.ndim(off+np.asarray(extra)) else sv+n*off
vv=shell(.0125); keep=np.minimum.reduce([vv[:,1]-1.032,np.hypot(vv[:,0]-.275,(vv[:,1]-1.355)/1.3)-.112,np.where(vv[:,1]>1.3,np.hypot(vv[:,0],vv[:,2]-.02)-.100,1),np.where(vv[:,2]<.0,(1.325+1.35*vv[:,0]-vv[:,1])*.6,1)]); aw=smooth(vv,tf,clothweights(vv),30)[:,3:9].sum(1); keep=np.minimum(keep,.45-aw)
vv,vf=clip(vv,tf,keep)
def banded(v,f,ys,zs):  # cuts at heights, and gives every band its zone
    vs=[v];fs=[];z=[];base=0; V_=[];F_=[]
    lims=[-9]+ys+[9]
    for lo,hi,zz in zip(lims[:-1],lims[1:],zs):
        a,b=clip(v,f,np.minimum(v[:,1]-lo,hi-v[:,1]))
        V_.append(a);F_.append(b+base);z+= [ZONE[zz]]*len(b);base+=len(a)
    v=np.concatenate(V_);f=np.concatenate(F_); k=np.round(v/1e-5).astype(int); _,fi,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); return v[fi],inv.ravel()[f],np.array(z)
def hem(v,f,z,deep,zone=None): # a strip that turns inward all around, so that it has a thickness
    n=normals(v,f); e=border(f); e=np.array([x for x in e if not(abs(v[x[0],0])<1e-5 and abs(v[x[1],0])<1e-5)]); u=np.unique(e); m={a:len(v)+i for i,a in enumerate(u)}; m2={a:len(v)+len(u)+i for i,a in enumerate(u)}
    v2=np.concatenate([v,v[u],v[u]-n[u]*deep]); g=[]
    fe={tuple(sorted(x)):None for x in e.tolist()}
    for t in f:
        for i in range(3):
            a,b=t[i],t[(i+1)%3]
            if tuple(sorted((a,b))) in fe: g+=[[m[b],m[a],m2[a]],[m[b],m2[a],m2[b]]]
    return v2,np.concatenate([f,g]),np.concatenate([z,np.full(len(g),z[0] if zone is None else ZONE[zone])])
vv,vf,vz=banded(vv,vf,[1.105,1.150,1.245,1.290],['vest','glint','vest','glint','vest'])
vv,vf,vz=vv,vf,vz; part('vest',vv,vf,soft(vv,vf),vz,tri=700,group='vest')
cv=shell(.0095); a=armt(cv); 
keep=np.minimum(cv[:,1]-1.0,np.where((cv[:,2]<.02),(1.175+3.6*cv[:,0]-cv[:,1])*.27,1)); keep=np.minimum(keep,np.maximum(NECK(cv[:,2])+.008-cv[:,1],cv[:,0]-.088)); keep=np.minimum(keep,.28+.206-a)
cv,cf=clip(cv,tf,keep); part('coat',cv,cf,soft(cv,cf),'coat',tri=1650,group='coat')
Coat=tree(cv,cf)
def skirt():
    ys=[1.022,1.016,.985,.94,.88,.81,.73,.66,.60,.565]; n=40; rows=[]
    r0=None
    for y in ys:
        k=max(0,1.012-y)/.45; A=np.linspace(-np.pi/2+.012+.16*k,np.pi/2,n); 
        if r0 is None: far_=lambda a,y_:(lambda h:0 if h is None else np.linalg.norm(h-np.array([0,y_,0])))(outer(Coat,(0,y_,0),(np.cos(a),0,np.sin(a)),.35)); r0=np.max([[far_(a,y_) for a in A] for y_ in(1.008,1.014,1.024)],0); r0=np.convolve(np.r_[r0[2::-1],r0,r0[:-4:-1]],np.ones(5)/5,'same')[3:-3]
        s=(A+np.pi/2)/np.pi; flute=np.sin(s*23+.6)*.55+np.sin(s*37+2.)*.3+np.sin(s*11)*.3; need=.0
        r=r0+(.004 if y<1.018 else -.004)+k*.062+.035*k*k*np.abs(np.cos(A))+flute*(.002+.017*k**1.2)
        rows.append(np.stack([np.cos(A)*r,0*A+y+.010*k*k*np.sin(s*9),np.sin(A)*r*(1+.05*k)],1)); rows[-1][-1,0]=0
    v,f=grid(rows); f=outward(v,f,lambda m:m*[0,1,0]); y=v[:,1]; k=ss(1.02,.62,y); w=np.zeros((len(v),len(BONES))); side=ss(.02,.12,v[:,0]); I=BONES.index
    w[:,I('hip')]=.55*k*side; w[:,I('thigh')]=.12*k*side; w[:,I('hips')]=1-w.sum(1); c=clothweights(np.array([[.1,1.005,0]]))[0]; t=ss(1.0,.95,y)[:,None]; w=c*(1-t)+w*t
    return v,f,w
sv_,sf_,sw_=skirt(); part('skirt',sv_,sf_,sw_,'coat',tri=420,group='coat'); part('lining',sv_,sf_[:,::-1],sw_,'coat',bake=False,tri=120,group='coat')
fc=front(Coat)
def onc(x,y,l):
    x=max(x,1e-4); h=hit(Coat,(x,y,-.45),(0,0,1.)); 
    if h is None: h=np.array(fr(x,y,.0095))
    return np.array([x,y,h[2]-l])
ys=np.linspace(1.175,1.455,8); edge=lambda y:(y-1.175)/3.6; wide=lambda y:.012+.050*ss(1.175,1.36,y)*(1-.0*y)-.022*((y>1.385)&(y<1.405))
slab('lapel',lambda y,u,l:onc(edge(y)-.004+u*(wide(y)),y-(.012*u if y>1.3 else 0),l),list(np.linspace(1.18,1.385,6))+[1.392],[0,.12,.88,1],'coat',.0055,group='coat')
def coatcollar(): # stands behind the neck and folds down over the shoulders, down to the lapels
    A=np.linspace(-np.pi/2+.86,np.pi/2,13); f_=(np.sin(A)+1)/2; c=np.array([0,0,.013]); up=above(Coat); rows=[]; y0=1.452+.020*f_; E=lambda r:np.stack([np.cos(A)*r,0*A,.013+np.sin(A)*r],1)
    def on(r,l,inner=.108): 
        P_=E(r); h=[hit(Coat,(max(p[0],1e-4),1.7,p[2]),(0,-1.,0)) for p in P_]; y_=np.array([0 if a is None else a[1] for a in h]); return np.stack([P_[:,0],np.maximum(y_,y0-.034-.016*np.sin(np.maximum(A,0)))+l,P_[:,2]],1)
    wide=.112+.026*ss(0,.6,A+np.pi/2-.86)
    hi=y0+.030*ss(0,.35,A+np.pi/2-.86)+.004
    rows=[E(.108)+np.stack([0*A,y0-.012,0*A],1),E(.0985)+np.stack([0*A,hi-.003,0*A],1),E(.1005)+np.stack([0*A,hi,0*A],1),E(.105)+np.stack([0*A,hi-.002,0*A],1),on(wide*.55+.055,.012),on(wide,.0068),on(wide+.0015,.004),on(wide,-.001)]
    rows[4][:,1]=np.maximum(rows[4][:,1],(hi+rows[5][:,1])/2)
    v,f=grid(rows); v[np.abs(v[:,0])<1e-4,0]=0; m=v[f].mean(1); n_=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); f=f if n_[-60:-40,1].sum()+n_[60:100,1].sum()>0 else f[:,::-1]
    part('coatcollar',v,f,boards(v),'coat',bake=False,group='coat')
up_=above(Coat)
slab('coatboard',lambda x,z,l:up_(x,z*(1-.25*0*x),l),[.128,.133,.150,.158,.166,.174,.182,.226,.231],[-.042,-.038,0,.038,.042],lambda c:np.where(((np.abs(c[:,0]-.154)<.0045)|(np.abs(c[:,0]-.170)<.0045)|(np.abs(c[:,0]-.178)<0))&(np.abs(c[:,2])<.2),ZONE['dark'],ZONE['trim']),.0060,weights=boards,group='coat')
coatcollar()
for y in(1.055,1.12): p=onc(.0002,y,.001); p[0]=0; button('coatbutton',p,(0,0,-1),.0085,'dark',group='coat',half=True)
tie=[(1.468,.012),(1.45,.0135),(1.43,.0105),(1.40,.012),(1.30,.016),(1.17,.018)]
slab('tie',lambda i,u,l:(lambda y,w_:(lambda p:np.array([p[0],p[1],p[2]]))(fr(max(1e-6,u*w_),min(y,1.452),l+(.004 if i<2 else 0)+(y>1.452)*.0)+[0,max(0,y-1.452),0]))(*tie[i]),list(range(6)),[0,.6,1],'trim',.0085,group='coat')
# ---------- boots, from distances: everything in the frame of the shin, ankle at zero, toes toward -z
def cone(p,a,b,ra,rb):
    a,b=np.array(a,float),np.array(b,float); d=b-a; t=np.clip(((p-a)@d)/(d@d),0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def boot():
    lo,hi,st=np.array([-.075,-.088,-.215]),np.array([.075,.19,.115]),.0032
    g=np.stack(np.meshgrid(*[np.arange(a,b,st) for a,b in zip(lo,hi)],indexing='ij'),-1); x,y,z=g[...,0],g[...,1],g[...,2]
    s=lambda *a:cone(g,*a)
    d=smin(s((0,.21,.012),(0,.07,.008),.064,.050),s((0,.09,.008),(0,-.02,.022),.050,.0435),.03)
    d=smin(d,s((0,-.030,.034),(0,-.030,.030),.045,.045),.02)
    inst=cone(g*[.92,1,1],(0,.035,-.018),(0,-.022,-.105),.046,.037); d=smin(d,inst,.035)
    d=smin(d,cone(g*[.80,1.12,1],(.004,-.042,-.075),(-.002,-.044,-.142),.040,.040),.03)
    d=np.maximum(d,-.055-y) if False else smin(d,d,.0001)
    foot=lambda grow:np.minimum(cone(np.stack([x,0*x,z],-1)*[1,1,1],(0,0,.030),(.002,0,-.05),.043+grow,.041+grow),cone(np.stack([x,0*x,z],-1),(.002,0,-.05),(-.002,0,-.128),.047+grow,.047+grow))
    d=np.maximum(d,-.062-y)                         # the upper stands on the sole
    # ankle wrinkles in the leather
    f=np.exp(-((y-.055)/.035)**2)*.0022*np.sin((y+.35*np.abs(z))*230); d=d+f
    d=np.maximum(d,y-.170)
    heel=(z>-.012); sole=np.maximum(foot(.0045),np.maximum(y+.0605,-(y+.0805))); arch=np.maximum(np.maximum(z+.012*-1+.0,-.055-z),y+.071); sole=np.maximum(sole,-np.maximum(np.maximum(z-.004,-.058-z),y+.0725))
    v,f,_,_=measure.marching_cubes(np.minimum(d,sole),0,spacing=(st,)*3); v+=lo; _=None
    b=np.stack([v[:,0],v[:,1],v[:,2]],1); f=outward(b,f[:,::1],lambda m:np.stack([0*m[:,0],m[:,1]*.8,np.clip(m[:,2],-.12,.03)],1)); b=relax(b+[9,0,0],f,2)-[9,0,0]; return b,f
bv,bf=boot(); print('boot',len(bv),len(bf))
toworld=lambda p:p@Ls.T+q['an']
def bootweights(b): w=np.zeros((len(b),len(BONES))); k=ss(.055,-.012,b[:,1]-.25*np.clip(-b[:,2]-.03,0,.1)); w[:,BONES.index('foot')]=k; w[:,BONES.index('shin')]=1-k; return w
sole=bv[bf].mean(1)[:,1]<-.0605
part('boot',toworld(bv),bf,bootweights(bv),np.where(sole,ZONE['sole'],ZONE['dark']),tri=640)
Boot=tree(toworld(bv),bf); sh=lambda n:Ls@np.array(n,float)
v,f=limbring(Boot,q['an'],sh((0,1,0)),sh((1,0,0)),np.array([0,0,1.]),[.139,.139,.142,.160,.163,.163],[-.002,.0025,.0042,.0042,.0025,-.002],zone='dark',name='bootstrap',n=12)
PARTS[-1]['w']=rigid(len(v),'shin')
# ---------- the hand, in a glove
hsel=[f for f,g in zip(F,G) if g=='body' and (P[f][:,0]>.3).all() and (grpw:=sum(W[n] for n in W if n.startswith(('wrist','metacarpal','finger'))))[f].min()>.35]
ids=np.unique([i for f in hsel for i in f]); m={a:i for i,a in enumerate(ids)}; hv=P[ids]; hf=tris([[m[i] for i in f] for f in hsel]); 
hf=outward(hv,hf,lambda m_:np.repeat(hv.mean(0)[None],len(m_),0)) ; hv=relax(hv,hf,2,lam=.5); hv=hv+normals(hv,hf,False)*.0034; hv0,hf0=hv,hf
def handw(ids):
    w=np.zeros((len(ids),len(BONES))); I=BONES.index
    for n in W:
        if not n.endswith('.R'): continue
        x=W[n][ids]
        if n.startswith('finger1'): 
            k=1 if n[8] in '23' else .55; w[:,I('thumb')]+=x*k; w[:,I('wrist')]+=x*(1-k)
        elif n.startswith('finger'): w[:,I('f1' if n[8]=='1' else 'f2')]+=x
        elif n.startswith(('wrist','metacarpal')): w[:,I('wrist')]+=x
        elif n.startswith('lowerarm'): w[:,I('wrist')]+=x
    return w/w.sum(1,keepdims=True)
vtof={}
for f,ft,g in zip(F,FT,G):
    if g=='body':
        for a,b in zip(f,ft): vtof.setdefault(a,VT[b])
hw=handw(ids); part('glove',hv,hf,hw,'glove',tri=980,uv=None)
Gt=tree(hv,hf); w=.28
v,f=limbring(Gt,q['sh'],dn,ex,ez,[w+.192,w+.2085,w+.211,w+.232,w+.236,w+.234],[-.004,-.0005,.0048,.0045,.0025,-.003],zone='cuffs',name='gauntlet',n=14); PARTS[-1]['w']=rigid(len(v),'wrist')
v,f=limbring(Gt,q['sh'],dn,ex,ez,[w+.180,w+.205],[-.003,-.001],zone='cuffs',name='gauntlet2',n=14); PARTS[-1]['w']=rigid(len(v),'wrist')
# joints of the hand in the frame of an arm that hangs down
def fingers():
    h=lambda b:R.T@(np.array(where(b+'.R'))-q['sh'])
    f1=np.mean([h(f'finger{i}-1') for i in(2,3,4,5)],0); f2=np.mean([h(f'finger{i}-2') for i in(2,3,4,5)],0); th=h('finger1-1')*.5+h('finger1-2')*.5; ax=h('finger2-1')-h('finger5-1'); ax/=np.linalg.norm(ax); al=h('finger1-3')-h('finger1-2'); al/=np.linalg.norm(al)
    return dict(f1=f1.round(4).tolist(),f2=f2.round(4).tolist(),thumb=th.round(4).tolist(),knuckles=ax.round(3).tolist(),thumbway=al.round(3).tolist())
HAND=fingers(); print(HAND)
for p in PARTS: print(p['name'],len(p['v']),len(p['f']),p['target'],p['bake'])
if __name__=='__main__' and os.environ.get('SEE'):
    from view import *
    B=lambda p: np.stack([p[...,0],-p[...,2],p[...,1]],-1)
    reset(); lights((0,0,1),2.0); cols=dict(suit=(.27,.25,.2),dark=(.02,.022,.025),trim=(.58,.33,.02),steel=(.4,.42,.44),vest=(.75,.1,.01),glint=(.8,.8,.7),coat=(.6,.62,.6),glove=(.02,.02,.022),cuffs=(.03,.03,.033),sole=(.01,.01,.01)); ms=[mat(k,cols[k],.7) for k in ZONE]
    shows=[('base','belt','tunic','shirt','harness'),('base','belt','tunic','shirt','harness'),('base','belt','tunic','shirt','vest'),('base','tunic','coat')]
    for i,gs in enumerate(shows):
        for p in PARTS:
            if p['group'] not in gs: continue
            for s in(1,-1):
                v=B(p['v']*[s,1,1]); f=p['f'] if s>0 else p['f'][:,::-1]
                if i==1: v=v*[-1,-1,1]
                o=mesh(p['name'],v+[-i*1.35,0,0],f)
                for m in ms: o.data.materials.append(m)
                o.data.polygons.foreach_set('material_index',p['z'].astype(np.int32)); 
    shot(OUT+'body1.png',(-2.0,0,.80),(-1.6,5.5,1.0),1700,900,52,20)
    shot(OUT+'body2.png',(-.0,0,1.25),(.5,2.2,1.35),900,900,60,20); shot(OUT+'body3.png',(-4.05,0,1.2),(-3.6,2.2,1.3),900,900,60,20)
