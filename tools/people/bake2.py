# Bakes the folds and the seams into one normal map with occlusion in blue, and packs the low half.
from where import WORK
import sys, os; sys.dont_write_bytecode=True
import pickle, numpy as np, time
from pack import *
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
import bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
OUT=WORK+'out/'; N=1024; t0=time.time()
D=pickle.load(open(OUT+'body.pkl','rb')); PARTS=D['parts']; from man import SIDE; q=SIDE[1]; R,Ls=q['R'],q['L']
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
def raster(uv,tri,vals,n=N,pad=.02):
    out=[np.zeros((n,n,v.shape[1])) for v in vals]; idx=-np.ones((n,n),int)
    Q=uv[tri]*n-.5
    for i,(t,q_) in enumerate(zip(tri,Q)):
        x0,y0=np.maximum(np.floor(q_.min(0)).astype(int),0); x1,y1=np.minimum(np.ceil(q_.max(0)).astype(int),n-1)
        d=(q_[1,0]-q_[0,0])*(q_[2,1]-q_[0,1])-(q_[2,0]-q_[0,0])*(q_[1,1]-q_[0,1])
        if abs(d)<1e-9 or x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); b=((xs-q_[0,0])*(q_[2,1]-q_[0,1])-(q_[2,0]-q_[0,0])*(ys-q_[0,1]))/d; c=((q_[1,0]-q_[0,0])*(ys-q_[0,1])-(xs-q_[0,0])*(q_[1,1]-q_[0,1]))/d; a=1-b-c; m=(a>-pad)&(b>-pad)&(c>-pad)
        if not m.any(): continue
        w=np.stack([a,b,c],-1)[m]; yy,xx=ys[m],xs[m]; idx[yy,xx]=i
        for o,v in zip(out,vals): o[yy,xx]=w@v[t]
    return out,idx
def fill(a,m): i=distance_transform_edt(~m,return_distances=False,return_indices=True); return a[tuple(i)]
def vn(v,f,same,mid):
    c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); n=np.zeros_like(v)
    for k in range(3): np.add.at(n,same[f[:,k]],c)
    n=n[same]
    if mid: n[np.abs(v[:,0])<1e-5,0]=0
    return n/np.maximum(1e-12,np.linalg.norm(n,axis=1))[:,None]
Nm=np.zeros((N,N,2)); mask=np.zeros((N,N),bool); POS=np.zeros((N,N,3)); NOR=np.zeros((N,N,3)); WHO=-np.ones((N,N),int)
baked=[p for p in PARTS if p['bake']]
for bi,p in enumerate(baked):
    v=p['v'];   # high, by corner
    n=p['corner'].max()+1; first=np.zeros(n,int); first[p['corner'].ravel()]=p['f'].ravel()
    (hp,hn),hi=raster(p['uvs'],p['corner'],[v[first],p['n'][first]])
    # low: its own vertices are (corner) with positions of welded ones
    nl=p['lc'].max()+1; w=np.zeros(nl,int); w[p['lc'].ravel()]=p['lt'].ravel(); lv=v[w]; same=np.zeros(nl,int); u,ix,inv=np.unique(w,return_index=True,return_inverse=True); same=ix[inv.ravel()]
    ln=vn(lv,p['lc'],same,p['name'] not in('boot','glove')); p['lv'],p['ln'],p['lw']=lv,ln,p['w'][w]
    (gn,),li=raster(p['luv'],p['lc'],[ln]); m=(hi>=0)&(li>=0); 
    # height that is sewn on
    x,y,z=hp[...,0],hp[...,1],hp[...,2]; h=np.zeros((N,N)); front=hn[...,2]<-.2; back=hn[...,2]>.2; groove=lambda d,w_=.0016,deep=.0011:-deep*np.exp(-(d/w_)**2); step=lambda d,k=.0010:ss(-k,k,d)
    stitch=lambda d,s:-.00035*np.exp(-(d/.0009)**2)*(np.sin(s*2*np.pi/.0045)>-.2)
    jit=gaussian_filter(np.random.default_rng(3+bi).standard_normal((N,N)),1.2); jit/=jit.std()
    loc=(hp-q['sh'])@R; t=-loc[...,1]; leg=(hp-q['hp'])@Ls; lt_=-leg[...,1]; isl=np.zeros(len(p['f']),int) if 'isl' not in p else p['isl']; island=np.where(hi>=0,isl[np.maximum(hi,0)],-1)
    if p['name'] in('tunic','coat'):
        cnt=[ (island==i).sum() for i in range(isl.max()+1)]; sleeve=np.array([np.median(x[island==i]) if c else 0 for i,c in enumerate(cnt)])>.27; body=(hi>=0)&~sleeve[np.maximum(island,0)]; slv=(hi>=0)&~body
        edge=distance_transform_edt(body)*.001; h+=np.where(body&(x>.12)&(y>1.18),-.0012*np.exp(-(edge/.0025)**2),0)
        h+=body*back*groove(y-1.345-.02*np.cos(x*9))*(p['name']=='tunic'); h+=body*groove(z-.012,.0015,.0009)*(y<1.24)*(np.abs(hn[...,2])<.75)
    if p['name']=='tunic':
        fr=front&body; f1=fr&(y<1.455)
        h+=f1*(.0022*(1-step(x-.0205,.0008))+stitch(x-.0165,y))
        # chest pocket with a flap that comes to a point
        cx,w_=.112,.037; inx=np.minimum(w_-np.abs(x-cx),9); pocket=np.minimum(np.minimum(inx,y-1.195),1.318-y); point=1.272+.010*np.abs(x-cx)/w_; flap=np.minimum(np.minimum(inx+.002,y-point),1.318-y)
        h+=fr*(.0014*step(pocket)+stitch(pocket-.0035,x+y)*(pocket>0)+.0018*step(flap)+stitch(flap-.0035,x+y)*(flap>0)-.0008*np.exp(-((x-cx)/.0012)**2)*(pocket>0)*(flap<0))
    if p['name']=='coat':
        fr=front&body; po=np.minimum(.04-np.abs(x-.105),np.minimum(y-1.27,1.345-y)); h+=(x>.07)*fr*(.0016*step(po)+stitch(po-.003,x+y)*(po>0))
    if p['name']=='trousers':
        crease=ss(.10,.20,lt_)*ss(.70,.55,lt_); c_=leg[...,0]-.008; h+=.0032*crease*np.maximum(0,1-np.abs(c_)/.010)*(np.abs(hn[...,2])>.5)
        ang=leg[...,2]-.006; h+=groove(ang)*(leg[...,0]>.02)*(np.abs(hn[...,2])<.8)
        sl=(x-.118)-(y-.96)*-.42; h+=front*(y>.84)*(y<.965)*(groove(sl,.0016,.0018)+stitch(sl+.004,y))
        h+=front*(x<.03)*(y>.86)*stitch(np.hypot(np.maximum(0,.90-y)*1.0,x)-.022*ss(.86,.885,y),y); h+=back*(np.maximum(0,.0012*step(np.minimum(np.minimum(.035-np.abs(x-.075),.94-y),y-.925)*1)))
        h+=back*groove(y-.955+.02*np.exp(-(x/.05)**2))
    if p['name'] in('tunic','trousers','coat','skirt'): h+=jit*.00004
    if p['name']=='boot':
        b=(hp-q['an'])@Ls; bx,by,bz=b[...,0],b[...,1],b[...,2]; up=by>-.0585
        cap=bz+.118+.10*bx**2/.05; h+=up*(groove(cap,.0012,.0010)+stitch(cap-.004,bx)+stitch(cap+.004,bx)); h+=up*(groove(by+.050,.0015,.0012)); h+=up*groove(bx,.0012,.0009)*(bz>.02)
        # laces
        la=(bz<-.02-.0*by)&(np.abs(bx)<.024)&(by>-.012)&(by<.12); s=by*1.0-bz*.35; ph=(s/.0145)%1; h+=la*(.0022*np.exp(-((ph-.5)/.17)**2)*ss(.024,.019,np.abs(bx))); h+=(bz<-.01)*(by>-.02)*(by<.13)*.0012*step(.012*0+np.abs(bx)-.0)*0
        h+=jit*.00006*up
    if p['name']=='glove':
        h+=jit*.00006; g=(hp-q['sh'])@R; 
        for k in(-.022,0,.022): h+=np.where((-g[...,1]>.52)&(-g[...,1]<.60),.0009*np.exp(-((g[...,2]-k)/.0022)**2)*(hn@(R@np.array([1.,0,0]))>.3),0)
    if p['name']=='vest':
        h+=front*(groove(x-.0,.0018,.0014)+stitch(x-.008,y)); e=distance_transform_edt(hi>=0)*.0015; h+=np.where(hi>=0,.0010*ss(.0,.0015,e-.009)*-1+stitch(e-.0075,x+y),0)
        bands=[1.105,1.150,1.245,1.290]; h+=sum(stitch(np.abs(y-b_)-.003,x+z) for b_ in bands); h+=jit*.00005
    P_=fill(hp,hi>=0); H=fill(h[...,None],hi>=0)[...,0]; Pu=np.stack([np.gradient(P_[...,k],axis=1) for k in range(3)],-1); Pv=np.stack([np.gradient(P_[...,k],axis=0) for k in range(3)],-1)
    hu,hv=np.gradient(H,axis=1),np.gradient(H,axis=0); det=np.sum(hn*np.cross(Pu,Pv),-1); lim=2e-8
    g=(hu[...,None]*np.cross(Pv,hn)+hv[...,None]*np.cross(hn,Pu))/np.where(np.abs(det)<lim,np.sign(det+1e-30)*lim,det)[...,None]; gl=np.linalg.norm(g,axis=-1,keepdims=True); g*=np.minimum(1,1.6/np.maximum(gl,1e-9)); n2=hn-g; n2/=np.maximum(1e-9,np.linalg.norm(n2,axis=-1,keepdims=True))
    # into the frame that three builds from derivatives: T and B from positions and uv, at right angles to the low normal
    T=p['lc']; e1,e2=lv[T[:,1]]-lv[T[:,0]],lv[T[:,2]]-lv[T[:,0]]; s1,s2=p['luv'][T[:,1]]-p['luv'][T[:,0]],p['luv'][T[:,2]]-p['luv'][T[:,0]]
    k=np.maximum(li,0); n_=gn/np.maximum(1e-9,np.linalg.norm(gn,axis=-1,keepdims=True)); q1p=np.cross(e2[k],n_); q0p=np.cross(n_,e1[k]); st0,st1=s1[k],s2[k]
    Tt=q1p*st0[...,:1]+q0p*st1[...,:1]; Bb=q1p*st0[...,1:]+q0p*st1[...,1:]; dd=np.maximum(np.sum(Tt*Tt,-1),np.sum(Bb*Bb,-1)); 
    # q1perp and q0perp carry the handedness of the uv
    fn=np.cross(e1,e2)[k]; sg=np.sign(np.sum(fn*n_,-1,keepdims=True)); Tt*=sg; Bb*=sg
    sc=1/np.sqrt(np.maximum(dd,1e-30))[...,None]; M=np.stack([Tt*sc,Bb*sc,n_],-1)
    good=m&(dd>1e-20); A=M[good]; A=A+np.eye(3)*1e-9; r=np.linalg.solve(A,n2[good][...,None])[...,0]; r/=np.maximum(1e-9,np.linalg.norm(r,axis=1))[:,None]; r[r[:,2]<.15]*=0
    Nm[good]=r[:,:2]; mask|=good; POS[m]=hp[m]; NOR[m]=hn[m]; WHO[m]=bi
    err=r[:,2]; print(p['name'],'texels',good.sum(),'mean nz',err.mean().round(3),round(time.time()-t0),flush=True)
# occlusion
allv=[];allf=[];b=0
for p in PARTS:
    if p['group'] in('base','belt','tunic','harness','shirt'):
        v,f=(p['lv'],p['lc']) if p['bake'] else (p['v'],p['f'])
        for s in(1,-1): allv.append(v*[s,1,1]); allf.append((f if s>0 else f[:,::-1])+b); b+=len(v)
av=np.concatenate(allv); af=np.concatenate(allf); bv=BVHTree.FromPolygons([tuple(a) for a in av],af.tolist())
r=np.random.default_rng(1); DR=r.standard_normal((28,3)); DR/=np.linalg.norm(DR,axis=1)[:,None]; ao=np.ones((N//2,N//2)); p2,n2,w2,m2=POS[::2,::2],NOR[::2,::2],WHO[::2,::2],mask[::2,::2]; names=[p['name'] for p in baked]
for y,x in zip(*np.where(m2)):
    n=n2[y,x]; o=Vector(p2[y,x]+n*(.004 if names[w2[y,x]] not in('coat','vest','skirt') else .006)); hit=tot=0.
    for d in DR:
        c=float(d@n)
        if c<0: d=d-2*c*n; c=-c
        tot+=c; h=bv.ray_cast(o,Vector(d),.16)
        if h[0] is not None: hit+=c*(1-h[3]/.16)
    ao[y,x]=1-hit/tot if tot>0 else 1.
ao=fill(ao[...,None],m2)[...,0]; ao=gaussian_filter(ao,1.0); ao=np.array(Image.fromarray((ao*255).astype(np.uint8)).resize((N,N),Image.BICUBIC))/255.
cav=gaussian_filter(np.where(mask,1,0),1); print('ao',ao[mask].mean(),round(time.time()-t0))
Nf=fill(Nm,mask); far_=distance_transform_edt(~mask)>10; Nf[far_]=0; ao[far_]=1; Nf[-24:,:]=0; Nf[:,-24:]=0; ao[-24:,:]=1; ao[:,-24:]=1
img=np.dstack([Nf*.5+.5,ao]); Image.fromarray((np.clip(img,0,1)*255+.5).astype(np.uint8)).save(OUT+'cloth.png')
pickle.dump(dict(parts=PARTS,hand=D['hand']),open(OUT+'body2.pkl','wb'))
