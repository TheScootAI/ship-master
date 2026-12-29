from where import WORK
import sys; sys.dont_write_bytecode=True
import pickle
import body
from body import normals, ZONE, BONES, relax, grid, outward, ss, clip
import heads; heads.SC,heads.EYE_Y=.101,.106
from heads import head, src, tri, zone as hz
from pack import *
OUT=WORK+'out/'; D=pickle.load(open(OUT+'body2.pkl','rb')); B_={p['name']:p for p in D['parts'] if p['bake']}; PARTS=[B_[p['name']] if p['bake'] else p for p in body.PARTS] # what is not baked can change without baking
from scipy.spatial import cKDTree
for p in body.PARTS:
    if p['bake']: d_,i_=cKDTree(p['v']).query(B_[p['name']]['lv']); B_[p['name']]['lw']=p['w'][i_]; assert d_.max()<2e-3,(p['name'],d_.max())
PLAIN=(.9905,.9905); V=[];U=[];Nn=[];Wt=[];Z=[];G={}
b=0
for p in PARTS:
    if p['bake']: v,f,n,u,w=p['lv'],p['lc'],p['ln'],p['luv'],p['lw']; z=p['lz']
    else:
        v,f,w=p['v'],p['f'],p['w']; 
        if p['target'] and len(f)>p['target']:
            from lowpoly import lowpoly
            f,_=lowpoly(v,f,f,p['target'])
        # corners by zone
        zf=np.asarray(p['z']).astype(int); zf=np.full(len(f),zf[0]) if len(zf)!=len(f) else zf; key=f*16+zf[:,None]; uq,i=np.unique(key,return_inverse=True); f=i.ravel().reshape(-1,3); v2=v[uq//16]; n=normals(v,p['f'],p['name'] in('belt','collar','lapel','cross'))[uq//16]; n=body.GN[uq//16] if p['name']=='gusset' else n; v=v2; w=w[uq//16]; z=uq%16; u=np.full((len(v),2),PLAIN)
    v=np.array(v); v[np.abs(v[:,0])<2.5e-4,0]=0
    V.append(v);U.append(u);Nn.append(n);Wt.append(w);Z.append(z)
    if p['name']=='tunic': # under a coat only this much of it is left
        m=v[f].mean(1); in_=(m[:,1]>1.12)&(v[f][:,:,0].min(1)<.10)&(m[:,2]<.07); G['bib']=[f[in_]+b]; G['tunic']=[f[~in_]+b]
    else: G.setdefault(p['group'],[]).append(f+b)
    b+=len(v)
    if p['name'] in('vest','coat'): # turned in along every edge, so that it has a thickness; on the edges that are left of it
        t=p['lt']; e=[tuple(x) for x in np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]).tolist()]; have=set(e); e=[x for x in e if (x[1],x[0]) not in have and not(abs(p['v'][x[0],0])<1e-5 and abs(p['v'][x[1],0])<1e-5)]
        u_=sorted({i for x in e for i in x}); m={a:i for i,a in enumerate(u_)}; o_=p['v'][u_]; nn=p['n'][u_]; v=np.concatenate([o_,o_-nn*(.011 if p['name']=='vest' else .009)]); f=np.array([y for a,c in e for y in([m[c],m[a],m[a]+len(u_)],[m[c],m[a]+len(u_),m[c]+len(u_)])]); w=np.concatenate([p['w'][u_]]*2)
        V.append(v);U.append(np.full((len(v),2),PLAIN));Nn.append(normals(v,f));Wt.append(w);Z.append(np.full(len(v),ZONE[p['name']])); G[p['group']].append(f+b); b+=len(v)
# ---------- the cap: head space, over the widest of the seven heads
from mathutils.bvhtree import BVHTree
from mathutils import Vector
trees=[BVHTree.FromPolygons([tuple(x) for x in head(k)[0][src]],[tuple(int(i) for i in t) for t in tri if hz[t[0]]==0]) for k in range(7)]
def ringr(y,A):
    out=[]
    for a in A:
        d=Vector((np.cos(a),0,np.sin(a))); m=0
        for t in trees:
            h=t.ray_cast(Vector((0,y,0))+d*.3,-d,.3)
            if h[0] is not None: m=max(m,.3-h[3])
        out.append(m)
    return np.array(out)
A=np.linspace(-np.pi/2,np.pi/2,15); r0=np.maximum(ringr(.152,A),ringr(.170,A)); r0=(r0+np.r_[r0[1],r0[:-1]]+np.r_[r0[1:],r0[-2]])/3+.0035; print('cap radius',r0.round(3))
fr=(1-np.sin(A))/2 # 1 in front
def ring(y,s,off=0,tilt=0): return np.stack([np.cos(A)*(r0*s+off),y+tilt*fr,np.sin(A)*(r0*s+off)],1)
def add(v,f,z,group,n=None):
    global b
    v=np.asarray(v); v[np.abs(v[:,0])<1e-6,0]=0
    key=f*16+(np.full(len(f),z) if np.isscalar(z) else z)[:,None]; uq,i=np.unique(key,return_inverse=True); n=normals(v,f) if n is None else n
    V.append(v[uq//16]);U.append(np.full((len(uq),2),PLAIN));Nn.append(n[uq//16]);Z.append(uq%16);w=np.zeros((len(uq),len(BONES)));w[:,0]=1;Wt.append(w);G.setdefault(group,[]).append(i.ravel().reshape(-1,3)+b);b+=len(uq)
lo=.144; CAP0=len(V)
rows=[ring(lo+.016,.80,-.004),ring(lo+.004,1,-.004),ring(lo,1,0),ring(lo+.001,1,.0018),ring(lo+.026,1,.0030),ring(lo+.028,1,.0012)]; v,f=grid(rows); f=outward(v,f,lambda m:m*[0,1,0]); add(v,f,ZONE['dark'],'cap')
rows=[ring(lo+.0265,1,.0005),ring(lo+.0275,1,.0036),ring(lo+.0315,1,.0036),ring(lo+.0325,1,.0005)]; v,f=grid(rows); f=outward(v,f,lambda m:m*[0,1,0]); add(v,f,ZONE['trim'],'cap')
top=lambda s,y,t:ring(y,s,0,t); rows=[ring(lo+.030,1,.0008),ring(lo+.040,1.03,.003,.004),ring(lo+.054,1.12,.004,.011),ring(lo+.066,1.205,.004,.018),ring(lo+.0715,1.225,.003,.021),ring(lo+.076,1.215,.001,.0225),ring(lo+.0795,1.13,0,.022),ring(lo+.082,.82,0,.016),ring(lo+.083,.45,0,.010),ring(lo+.083,.001,0,.0065)]
v,f=grid(rows); f=outward(v,f,lambda m:np.array([[0,lo+.03,0]])*np.ones((len(m),1))); add(v,f,ZONE['suit'],'cap')
B=np.linspace(-np.pi/2,-.42,9); rb=np.interp(B,A,r0); rows=[]
def peak(k,l): # k 0 at the band to 1 at the rim
    out=.050*np.maximum(0,np.cos((B+np.pi/2)/(np.pi/2-.42)*np.pi/2))**.55*k; return np.stack([np.cos(B)*(rb+out*1.0),lo+.004-l-.020*k*k-.004*k+0*B-.010*k*np.abs(np.cos(B))*0,np.sin(B)*(rb+out)],1)
up=[peak(k,0) for k in(0,.35,.7,.94,1)]; dn_=[peak(k,.0028) for k in(1,.7,.35,0)]; v,f=grid(up+dn_); f=outward(v,f,lambda m:np.array([[0,.10,-.12]])*np.ones((len(m),1))) ; 
n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); f=f if n[:20,1].sum()>0 else f[:,::-1]; add(v,f,ZONE['sole'],'cap')
# badge: a disc with wings
z0=-(r0[0]+.0055); star=[]
def flatplate(P,z,t,zone,group='cap'):
    P=np.array(P); m=len(P); c=P.mean(0); c=np.array([0,c[1]]) ; fan=[[0,i,i+1] for i in range(1,m)]
    v=np.concatenate([[[c[0],c[1],z-t*1.5]],np.c_[P,np.full(m,z-t)],np.c_[P,np.full(m,z+.004)]]); f=fan+[x for i in range(1,m) for x in([i,i+m,i+1],[i+1,i+m,i+m+1])]; f=np.array(f)
    n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); 
    if n[0,2]>0: f=f[:,::-1]
    v[:,2]+=v[:,0]**2*5.0; add(v,f,zone,group)
y=lo+.052; flatplate([(x_*1.35,y+(y_-y)*1.35) for x_,y_ in [(0,y+.011),(.0045,y+.007),(.013,y+.010),(.024,y+.0125),(.0225,y+.005),(.016,y+.000),(.008,y-.003),(.0045,y-.010),(0,y-.013)]],z0-.0055,.0018,ZONE['trim'])
for i_ in range(len(V)):
    if i_>=CAP0: V[i_]=V[i_]*1.1
V=np.concatenate(V);U=np.concatenate(U);Nn=np.concatenate(Nn);Wt=np.concatenate([np.c_[w,np.zeros((len(w),31-w.shape[1]))] for w in Wt]);Z=np.concatenate(Z)
# one order for all: groups one after another
allT=[];names=[];
order_=[g for g in('base','bib','tunic','belt','shirt','harness','vest','coat','cap') if g in G]; new=-np.ones(len(V),int); old=[]; IDX={}
for g in order_:
    f=np.concatenate(G[g]); t,o=order(f,len(V)); o=np.asarray(o); w_=o[new[o]<0]; new[w_]=len(old)+np.arange(len(w_)); old+=w_.tolist(); IDX[g]=new[o[t]]
old=np.array(old); k=Pack()
k.vec('pos',V[old],.0001); k.vec('uv',U[old],1/4096); k.vec('normal',Nn[old],1/120)
W=Wt[old]; i4=np.argsort(-W,axis=1)[:,:4]; w4=np.take_along_axis(W,i4,1); w4/=w4.sum(1,keepdims=True); w4=np.round(w4*31).astype(int); w4[:,0]+=31-w4.sum(1);
for i in np.where((V[old][:,0]==0)&(W[:,26:31].sum(1)>.02)&(V[old][:,1]>.742))[0]: # exactly even in the middle: the hips, and one bone of each leg
    k_=W[i,12:17].argmax(); n_=min(15,int(round(31*W[i,12:17].sum()))); i4[i]=[0,12+k_,26+k_,0]; w4[i]=[31-2*n_,n_,n_,0]
i4=np.where(w4>0,i4,0)
k.vec('bone',i4,1); k.vec('weight',w4,1); k.bytes('zone',Z[old])
for g in order_: k.index(g,IDX[g]); print(g,len(IDX[g])*2,'tris')
import json; m=json.dumps(D['hand']); k.add('hand',m.encode(),kind='json')
k.save(OUT+'body.bin'); import gzip; print('gz',len(gzip.compress(open(OUT+'body.bin','rb').read())))
