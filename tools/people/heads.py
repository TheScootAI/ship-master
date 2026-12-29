# Heads: MakeHuman base + targets -> seven crew members with one topology, five expressions, one painted half atlas.
from where import WORK
import sys; sys.dont_write_bytecode=True
from mh import *
from characters import CH
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image
rng=np.random.default_rng(7)
V0,VT,F,FT,G=load_base(); VT=VT.copy()
SC=.101; EYE_Y=.106; EYE_Z=.083
N=512
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
eyeidx=[np.unique([i for f,g in zip(F,G) if g==f'helper-{s}-eye' for i in f]) for s in 'lr']
EXPR={
 'open':{'expression/units/caucasian/mouth-open':1.0,'expression/units/caucasian/mouth-eversion':.25},
 'alarm':{f'expression/units/caucasian/{k}':w for k,w in {'eyebrows-left-up':1.1,'eyebrows-right-up':1.1,'eyebrows-left-inner-up':.9,'eyebrows-right-inner-up':.9,'eye-left-opened-up':1.1,'eye-right-opened-up':1.1,'mouth-depression':.45}.items()},
 'cross':{f'expression/units/caucasian/{k}':w for k,w in {'eyebrows-left-down':1.1,'eyebrows-right-down':1.1,'eye-left-slit':.25,'eye-right-slit':.25,'mouth-compression':.35,'nose-compression':.4}.items()},
 'shut':{f'expression/units/caucasian/{k}':w for k,w in {'eye-left-closure':1,'eye-right-closure':1}.items()},
 'smile':{f'expression/units/caucasian/{k}':w for k,w in {'mouth-corner-puller':1.0,'mouth-elevation':.35,'eye-left-slit':.2,'eye-right-slit':.2}.items()},
}
JAW=[1,1,1.05,.95,.9,1.02,1,1.02] # how big each skull is
def head(k,extra={}):
    """All vertices of base in head space (y up, facing -z), after the stylised warp."""
    v=morph(V0,CH[k]|{'*eyes/@-eye-height2-incr':.5,'*eyes/@-eye-height1-incr':.3,'*eyes/@-eye-height3-incr':.3})
    c=np.array([v[i].mean(0) for i in eyeidx]); mid=c.mean(0)
    crown=v[:13380,1].max(); s=SC*(1.27/(crown-mid[1]+.12))**.55*JAW[k]*1.0
    if extra: v=v+sum((lambda q:q)(morph(V0,{n:w})-V0) for n,w in extra.items())
    p=(v-mid)*s; ce=(c-mid)*s
    p=np.stack([-p[:,0],p[:,1]+EYE_Y,-p[:,2]-EYE_Z],1); ce=np.stack([-ce[:,0],ce[:,1]+EYE_Y,-ce[:,2]-EYE_Z],1)
    r=np.ptp(v[eyeidx[0]][:,1])/2*s
    # Eyes a good deal bigger than life, everything around them gives way.
    big=1.27
    for e in ce:
        d=p-e; rr=np.hypot(d[:,0],d[:,1]*1.05); w=np.exp(-(rr/.0265)**4)*ss(.05,.03,np.abs(d[:,2]))
        p=p+d*[big-1,big-1,(big-1)]*w[:,None]; p[:,0]+=np.sign(e[0])*.0022*w
    ce=ce+np.array([[np.sign(e[0])*.0022,0,0] for e in ce])
    # nose and mouth a little bigger too
    n=np.array([0,.071,-.118]); d=p-n; w=np.exp(-((np.linalg.norm(d*[1,.9,1],axis=1))/.026)**4); p=p+d*[.16,.08,.14]*w[:,None]
    # The neck ends in the same collar on everybody.
    y=p[:,1]; back=ss(-.03,.05,p[:,2]); t=ss(-.012+.035*back,-.055+.03*back,y); a=np.arctan2(p[:,0],p[:,2]-.014); rad=.0585+.004*np.cos(a)**2
    tube=np.stack([np.sin(a)*rad*1.0,np.where(y<-.05,-.05-(np.minimum(-.05-y,.03))*1.4,y),np.cos(a)*rad*1.04+.014],1)
    p=p*(1-t[:,None])+tube*t[:,None]
    return p,ce,r*big
base,ce1,r1=head(1)
W=weights()
hy=V0[:,1]
keep=[]
for q,(f,g) in enumerate(zip(F,G)):
    if g=='body':
        P=base[f]
        if P[:,1].min()>-.091 and V0[f][:,1].min()>5.6 and np.abs(V0[f][:,0]).max()<1.45: keep.append(q)
    elif g in('helper-tongue','helper-upper-teeth','helper-lower-teeth','helper-l-eyelashes-2','helper-r-eyelashes-2'): keep.append(q)
print('faces',len(keep))
# --- the atlas: half a face, an ear, half a neck, mouth, eye
def place(uvs,g):
    u,v=uvs[:,0],uvs[:,1]; cu,cv=u.mean(),v.mean()
    if g=='helper-tongue': return 'tongue',np.stack([.90+(u-.636)*1.2,.80+(v-.955)*1.2],1)
    if 'teeth' in g: return 'teeth',np.stack([.865+(u-.708)*1.55*1.0,.905+(np.abs(v-.898))*1.6],1)
    if 'lashes' in g: return 'lash',np.stack([.985+0*u,.985+0*v],1)
    if cu>.6 and cv>.14: return 'face',np.stack([(u-.6408)/.3545*.835+.004,np.abs(v-.4832)/.336*.79+.004],1)
    if cu>.7: return 'gum',np.stack([.86+(u-.757)/.17*.115,.62+np.abs(v-.4+0)*0+(v-.012)/.13*.12],1)
    if cu<.17: 
        uu=np.where(u>.0805,.1616-u,u); return 'ear',np.stack([.86+(uu-.011)/.068*.13,.02+(v-.546)/.09*.2],1)
    return 'neck',np.stack([.01+np.abs(u-.3805)/.175*.5,.82+(v-.815)/.165*.175],1)
key={};uv=[];src=[];tri=[];zone=[]
Z={'face':0,'ear':1,'neck':2,'gum':3,'teeth':4,'tongue':5,'lash':6}
for q in keep:
    f=F[q]; u=VT[FT[q]]; z,p=place(u,G[q]); ids=[]
    for a,b in zip(f,p):
        kk=(a,z,round(b[0],5),round(b[1],5))
        if kk not in key: key[kk]=len(uv); uv.append(b); src.append(a); zone.append(Z[z])
        ids.append(key[kk])
    tri.append([ids[0],ids[1],ids[2]]); 
    if len(ids)>3: tri.append([ids[0],ids[2],ids[3]])
uv=np.array(uv);src=np.array(src);tri=np.array(tri)[:,::1];zone=np.array(zone)
print('verts',len(uv),'tris',len(tri), {k:(zone==i).sum() for k,i in Z.items()})
np.savez(WORK+'out/head_topo.npz',uv=uv,src=src,tri=tri,zone=zone)
