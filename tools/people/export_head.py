from where import WORK
from heads import *
from pack import *
from PIL import Image
beard=np.load(WORK+'out/face_maps.npz')['beard']
P=base[src]
# strands of a moustache: half of one, the other half is a mirror
r=np.random.default_rng(31); mV=[];mT=[];mU=[]
def lock(a,b,c,r0,r1,n=5,sides=5):
    a,b,c=map(np.array,(a,b,c)); st=len(mV)
    for i in range(n+1):
        k=i/n; p=(1-k)**2*a+2*k*(1-k)*b+k*k*c; d=2*(1-k)*(b-a)+2*k*(c-b); d/=np.linalg.norm(d); u=np.cross(d,[0,0,1.]); u/=np.linalg.norm(u); w=np.cross(d,u); q=(r0+(r1-r0)*k)*(.62+.6*np.sin(min(1,k*1.5+.12)*np.pi)) if i<n else r1*.25
        for s in range(sides): t=s/sides*2*np.pi; mV.append(p+q*(np.cos(t)*u+np.sin(t)*w)); 
    for i in range(n):
        for s in range(sides): x,y=st+i*sides+s,st+i*sides+(s+1)%sides; mT.extend([[x,x+sides,y],[y,x+sides,y+sides]])
import bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
bv=BVHTree.FromPolygons([tuple(v) for v in P],[tuple(int(i) for i in t) for t in tri if zone[t[0]]==0])
def on(x,y,out): h=bv.ray_cast(Vector((x,y,-.3)),Vector((0,0,1))); return h[0].z-out
# the lip line of the base head
lipy=P[[i for i in range(len(P)) if src[i]==455][0]]; print('upper lip',lipy,'chin',P[zone==0][:,1].min())
y0=lipy[1]+.0035
for i in range(40):
    u=(i+.5*r.random())/40; v=r.random(); x0=.0012+u*.0215; yy=y0+.0105*(1-.5*u)-v*.0095
    x1=x0+.008+.009*u+.003*r.random(); x2=x1+.005+.006*u; dip=-.0085-.005*u-.003*r.random(); lift=.0045*u**2.2
    lock([x0,yy,on(x0,yy,.0016+.0035*(1-v))],[x1,yy+dip*.62,on(min(x1,.034),yy+dip*.6,.0082-.0035*v)],[x2,yy+dip+lift*1.5,on(min(x2,.042),yy+dip,.0026)+max(0,x2-.042)*.55],.0036,.0014)
mV=np.array(mV); mT=np.array(mT); print('moustache',len(mV),len(mT))
# half of the eye balls, seen from in front
eV=[];eU=[];eT=[]; rings=[0,.13,.25,.36,.52,.72,.95,1.2,1.45]; S=20
for i,a in enumerate(rings):
    for s in range(S):
        t=s/S*2*np.pi; eV.append([np.sin(a)*np.cos(t),np.sin(a)*np.sin(t),-np.cos(a)]); m=.062*a/1.2; eU.append([.93+m*np.cos(t)*1.0,.44+m*np.sin(t)])
        if i<len(rings)-1: x,y=i*S+s,i*S+(s+1)%S; eT+=[[x,y,x+S],[y,y+S,x+S]]
eV=np.array(eV);eU=np.array(eU);eT=np.array(eT)
eT=np.array([t for t in eT if np.linalg.norm(np.cross(eV[t[1]]-eV[t[0]],eV[t[2]]-eV[t[0]]))>1e-9])
def full(k,extra={}):
    p,ce,r1=head(k,extra); e=ce[0] if ce[0][0]>0 else ce[1]; r1=r1*.985
    gaze=np.array([-.045,0]) # a little toward each other
    ball=eV.copy(); c,s=np.cos(gaze[0]),np.sin(gaze[0]); ball=np.stack([ball[:,0]*c-ball[:,2]*s*-1*-1,ball[:,1],ball[:,2]*c+ball[:,0]*s],1)
    return p,e+ball*r1
p1,e1=full(1)
from scipy.spatial import cKDTree
right=np.array([t for t in tri if P[t][:,0].mean()>0]); 
near=cKDTree(P[zone==0]).query(mV,k=6)[1]; nz=np.where(zone==0)[0]
def moust(p): return mV+(p[src][nz[near]]-P[nz[near]]).mean(1)
def lipfollow(d): return d[src][nz[near]].mean(1)*.8
nh=len(P); ne=len(eV); nm=len(mV)
allT=np.concatenate([right,eT+nh,mT+nh+ne]); part=np.concatenate([np.zeros(len(right),int),np.zeros(len(eT),int),np.ones(len(mT),int)])
lash=np.where(zone==6)[0]; lid=nz[cKDTree(P[zone==0]).query(P[lash])[1]]
def lids(q): q=q.copy(); q[lash]=q[lash]*.5+q[lid]*.5; return q # the lashes are too long for these eyes
def allV(k,extra={}):
    p,e=full(k,extra); return np.concatenate([lids(p[src]),e,moust(full(k)[0]) + (lipfollow(p-full(k)[0]) if extra else 0)])
B=allV(1); U=np.concatenate([uv,eU,np.full((nm,2),[.2,.45])])
kind=np.concatenate([np.select([zone==6,zone>=3],[1,1],0),np.full(ne,2),np.full(nm,3)])
bx=np.clip(uv*N,0,N-1).astype(int); st=np.concatenate([np.where(zone==0,beard[bx[:,1],bx[:,0]],0),np.zeros(ne+nm)])
t0,_=allT[part==0],0
# the head first, then the moustache, then the light version for people far away
ta,old=order(np.concatenate([allT[part==0]]),len(B)); tm,oldm=order(allT[part==1],len(B))
new=-np.ones(len(B),int); new[old]=np.arange(len(old)); new[oldm]=len(old)+np.arange(len(oldm)); order_all=np.concatenate([old,oldm])
tm=tm+len(old)
Vb=B[order_all]; Ub=U[order_all]; kb=kind[order_all]; sb=st[order_all]; z_all=np.concatenate([zone,np.full(ne,7),np.full(nm,8)])[order_all]
print('half verts',len(Vb),'tris',len(ta),len(tm))
# light one: no mouth inside, no lashes
keep=[t for t in ta if z_all[t[0]] in(0,1,2,7)]; keep=np.array(keep)
from collections import Counter
ed=Counter(tuple(sorted((t[i],t[(i+1)%3]))) for t in keep for i in range(3)); lock_=np.zeros(len(Vb),bool)
for (a,b),n in ed.items():
    if n==1: lock_[a]=lock_[b]=True
lock_|=np.abs(Vb[:,0])<1e-6
eyeb=z_all==7; bw=np.load(WORK+'out/face_maps.npz')
far=lod(Vb,keep,lock_,1400,extra=np.where((Vb[:,2]<-.06)&(np.abs(Vb[:,1]-.1)<.03),1e-2,np.where(Vb[:,2]<-.03,2e-3,2e-4))); print('far',len(far),'locked',lock_[np.unique(keep)].sum())
k=Pack(); BIG=1.1 # than life, which reads better from far away
k.vec('pos',Vb*BIG,.00005); k.vec('uv',Ub,1/4096); k.bytes('kind',kb+4*np.round(sb*63).astype(int)); k.index('near',ta); k.index('tash',tm); 
# far index needs no order
k.index('far',far)
for i in [0,2,3,4,5,6,7]: k.sparse(f'who{i}',(allV(i)[order_all]-Vb)*BIG,.0002)
for n,e in EXPR.items(): d=allV(1,e)[order_all]-Vb; d[np.linalg.norm(d,axis=1)<.0003]=0; k.sparse(n,d*BIG,.0002)
k.save(WORK+'out/head.bin')
import gzip; print('gz',len(gzip.compress(open(WORK+'out/head.bin','rb').read())))
