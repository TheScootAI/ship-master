# Paints the half face atlas in 3D: skin tone, redness, hair, stubble, plus pores, creases and hair strands as a normal map.
from where import WORK
from heads import *
import bpy
from mathutils.bvhtree import BVHTree
P=base[src]
half=[t for t in tri if P[t][:,0].mean()>0 or zone[t[0]] in(3,4,5,6)]
pos=np.zeros((N,N,3)); nor=np.zeros((N,N,3)); zmap=-np.ones((N,N),int)
# smooth normals over welded vertices
wn=np.zeros_like(base); 
for t in tri:
    a,b,c=base[src[t]]; n=np.cross(b-a,c-a); 
    for i in src[t]: wn[i]+=n
wn/=np.maximum(1e-12,np.linalg.norm(wn,axis=1))[:,None]
def raster(size):
    pos=np.zeros((size,size,3)); nor=np.zeros((size,size,3)); zm=-np.ones((size,size),int)
    for t in half:
        q=uv[t]*size-.5; lo=np.maximum(np.floor(q.min(0)).astype(int)-1,0); hi=np.minimum(np.ceil(q.max(0)).astype(int)+1,size-1)
        xs,ys=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1)); d=(q[1,0]-q[0,0])*(q[2,1]-q[0,1])-(q[2,0]-q[0,0])*(q[1,1]-q[0,1])
        if abs(d)<1e-9: continue
        b=((xs-q[0,0])*(q[2,1]-q[0,1])-(q[2,0]-q[0,0])*(ys-q[0,1]))/d; c=((q[1,0]-q[0,0])*(ys-q[0,1])-(xs-q[0,0])*(q[1,1]-q[0,1]))/d; a=1-b-c
        m=(a>-.02)&(b>-.02)&(c>-.02)
        w=np.stack([a,b,c],-1)[m]
        pos[ys[m],xs[m]]=w@P[t]; nor[ys[m],xs[m]]=w@wn[src[t]]; zm[ys[m],xs[m]]=zone[t[0]]
    return pos,nor,zm
pos,nor,zm=raster(N)
X,Y,ZZ=np.abs(pos[...,0]),pos[...,1],pos[...,2]
ux,uy=np.meshgrid((np.arange(N)+.5)/N,(np.arange(N)+.5)/N)
fu=(ux-.004)/.835*.3545+.6408; dv=(uy-.004)/.79*.336
face=zm==0; ear=zm==1; neck=zm==2
def noise(scale,seed,oct=1):
    r=np.random.default_rng(seed); tot=np.zeros((N,N)); amp=1
    for o in range(oct):
        g=gaussian_filter(r.standard_normal((N,N)),scale/2**o,mode='wrap'); tot+=g/g.std()*amp; amp*=.55
    return tot/tot.std()
# lips
up=.0150*np.clip(1-(dv/.0305)**2,0,1)**.8-.0020*np.exp(-(dv/.0035)**2); lo=.0170*np.clip(1-(dv/.0285)**2,0,1)**.9
q=fu-.9090; edge=np.where(q<0,q+up,lo-q)  # >0 inside
lips=ss(-.0012,.0016,edge)*face*(dv<.031)
# brows: an arch over each eye
bx=(X-.008)/.052; arch=.1282+.0085*np.sin(np.clip(bx,0,1)*np.pi*.72)-.004*np.clip(bx,0,1)
wide=.0074*(1-.62*np.clip(bx,0,1)**1.6)
brow=ss(1.25,.55,np.abs(Y-arch)/np.maximum(wide,1e-4))*ss(-.06,.08,bx)*ss(1.05,.9,bx)*face*(ZZ<-.04)
# hair: short back and sides
wob=noise(9,3)*.0022+noise(3,4)*.0012
side=ZZ+wob
front=np.where(Y>.13,-.032-.45*np.clip(Y-.13,0,.05),-.026)
top=ss(-.004,.006,Y+wob*1.5-(.172-.10*np.clip((X-.045)/.03,0,1)**2*0))  # over the forehead
sb=ss(-.003,.004,side-front)*ss(-.004,.006,Y+wob-np.where(ZZ<.012,.082,.026+.0*ZZ))
nape=ss(-.004,.012,Y+wob-(.020))
scalp=np.where(ZZ<.02,np.maximum(top,sb),nape); hair=np.clip(scalp,0,1)*face
hair=np.maximum(hair, ss(-.01,.008,Y+wob-.012)*neck*(ZZ>.03))
beard=face*ss(.062,.040,Y+.25*np.clip(ZZ+.03,0,.1)-.10*np.clip(X-.03,0,1))*ss(.012,-.012,ZZ)*(1-lips)
beard=np.maximum(beard,face*ss(.040,.030,Y)*ss(.02,-.01,ZZ)*(1-lips)); mus=face*ss(.0245,.018,X)*ss(.068,.062,Y)*ss(.043,.047,Y)*(ZZ<-.09)*(1-lips); beard=np.clip(np.maximum(beard*ss(-.012,.002,Y),mus),0,1)
beard=gaussian_filter(beard,2.2)*(1-lips)
# occlusion, by casting rays
size=256; p2,n2,z2=raster(size)
bv=BVHTree.FromPolygons([tuple(v) for v in base],[tuple(int(i) for i in src[t]) for t in tri if zone[t[0]]!=6])
r=np.random.default_rng(1); D=r.standard_normal((40,3)); D/=np.linalg.norm(D,axis=1)[:,None]
ao=np.ones((size,size))
from mathutils import Vector
for y,x in zip(*np.where(z2>=0)):
    n=n2[y,x]; n=n/(np.linalg.norm(n)+1e-9); o=Vector(p2[y,x]+n*.0012); hit=tot=0
    for d in D:
        c=d@n
        if c<0: d=d-2*c*n; c=-c
        tot+=c; h=bv.ray_cast(o,Vector(d),.09)
        if h[0] is not None: hit+=c*(1-h[3]/.09)**.5
    ao[y,x]=1-hit/tot
ao=np.array(Image.fromarray((ao*255).astype(np.uint8)).resize((N,N),Image.BICUBIC))/255.; 
# fill outside islands so that mip maps do not bleed
from scipy.ndimage import distance_transform_edt
def fill(a,m):
    i=distance_transform_edt(~m,return_distances=False,return_indices=True); return a[tuple(i)]
ao=fill(ao,np.array(Image.fromarray(((z2>=0)*255).astype(np.uint8)).resize((N,N),Image.NEAREST))>0); ao=gaussian_filter(ao,.8); ao=np.where(ear|((zm<0)&(ux>.83)&(uy<.27)),np.clip(ao*1.0+.38,0,1),ao)
eyeC=ce1[1] if ce1[1][0]>0 else ce1[0]
de=np.hypot(X-eyeC[0],(Y-eyeC[1])*1.2)
mott=noise(14,11,3); fine=noise(1.1,12); pores=noise(.75,13)
red=.10+.05*mott
red+=.34*np.exp(-(((X-.043)/.020)**2+((Y-.064)/.018)**2))*face*(ZZ<0)            # cheeks
red+=.42*np.exp(-((X/.017)**2+((Y-.071)/.013)**2))*face*(ZZ<-.09)                   # nose
red+=.40*ear+.14*np.exp(-(de/.024)**4)*face
red+=.10*np.exp(-((X/.02)**2+((Y+.002)/.012)**2))*face
red=np.clip(red,0,1)*(1-hair); red=np.maximum(red,lips*(.62+.1*mott*.3))
tone=.80+.030*mott+.018*fine-.10*np.exp(-(de/.021)**4)*face-.10*lips+.05*np.exp(-((X/.05)**2+((Y-.165)/.03)**2))*face
tone=tone*(1-.10*(q>-.0012)*(q<.004)*lips)
strand=noise(.6,21); 
hairv=np.clip(np.maximum(hair,brow),0,1)
tone=np.where(hairv>0,tone*(1-hairv)+hairv*(.72+.16*strand*0+.10*noise(2.2,22)),tone)
# -------- height for the normal map, in meters
h=np.zeros((N,N))
skin=(1-hairv)*(face|ear|neck)
h+=skin*(pores*.000020+fine*.000018)*np.where(lips>.5,.4,1)
# lip creases run up and down; crow's feet and forehead lines
h+=lips*np.sin(dv*2*np.pi/.0021+noise(5,31)*1.0)*.00006*ss(.0,.006,edge)
fore=face*np.exp(-((Y-.158)/.013)**4)*ss(.052,.03,X)
h-=fore*.00016*(np.clip(np.sin((Y-.0022*np.cos(X*70))*2*np.pi/.0105+noise(10,33)*.5),0,1)**3)
ang=np.arctan2(Y-eyeC[1],X-eyeC[0]-.012); rad=np.hypot(Y-eyeC[1],X-eyeC[0]-.012); h-=face*ss(.012,.017,rad)*ss(.030,.022,rad)*ss(.9,.5,np.abs(ang))*.00013*(np.clip(np.sin(ang*13+.5),0,1)**2)
def grain(gu,gv,k,l,seed):  # strands along (gu,gv) per texel, by smearing noise
    n=np.random.default_rng(seed).standard_normal((N,N)); out=np.zeros((N,N)); 
    from scipy.ndimage import map_coordinates
    for i in range(-l,l+1): out+=map_coordinates(n,[uy*N-.5+gv*i,ux*N-.5+gu*i],order=1,mode='wrap')
    out=gaussian_filter(out,k); return out/out.std()
# down the head: direction of falling y on the surface, in texel space
sy=gaussian_filter(fill(pos[...,1],zm>=0),2); sz=gaussian_filter(fill(pos[...,2],zm>=0),2); sx=gaussian_filter(fill(np.abs(pos[...,0]),zm>=0),2)
f=-sy+.55*sz; gu=np.gradient(f,axis=1); gv=np.gradient(f,axis=0); m=np.hypot(gu,gv)+1e-9
hs=grain(gu/m,gv/m,.45,7,41)
f=sx-.35*sy*np.where(sx>.035,1,-.6); gu=np.gradient(f,axis=1); gv=np.gradient(f,axis=0); m=np.hypot(gu,gv)+1e-9
bs=grain(gu/m,gv/m,.45,5,42)
h+=hair*(.0006*0+hs*.00016)+brow*(bs*.00018); h+=beard*(1-hairv)*noise(.7,44)*.000035
tone=np.clip(tone+hair*hs*.055+brow*bs*.06,0,1)
fp=[gaussian_filter(fill(pos[...,i],zm>=0),1) for i in range(3)]
Tu=np.sqrt(sum(np.gradient(a,axis=1)**2 for a in fp)); Tv=np.sqrt(sum(np.gradient(a,axis=0)**2 for a in fp))
lim=.00012; nx=-np.gradient(h,axis=1)/np.maximum(Tu,lim); ny=-np.gradient(h,axis=0)/np.maximum(Tv,lim)
sc=1/np.sqrt(1+nx**2+ny**2); nx*=sc; ny*=sc
# the raw corner: gums, teeth, tongue, lash and eye are plain colors
raw=np.zeros((N,N,3)); 
def box(u0,v0,u1,v1): return (ux>=u0)&(ux<u1)&(uy>=v0)&(uy<v1)
g=np.exp(-(((uy-.68)/.05)**2)); raw[box(.855,.60,1,.76)]=[.30,.055,.045]; raw[box(.86,.76,.95,.86)]=[.62,.20,.17]
raw[box(.80,.88,.95,.99)]=[.90,.86,.76]; raw[box(.95,.95,1,1)]=[.025,.018,.015]
# the eye, looking at you: from the middle out it is pupil, iris, ring, white
ev,eu=(uy-.44),(ux-.93); er=np.hypot(eu,ev)/.062; ea=np.arctan2(ev,eu)
E0=er<1.25; fib=np.interp((ea+np.pi)/(2*np.pi)*180,np.arange(181),np.r_[np.random.default_rng(3).random(180),0.5]); fib=gaussian_filter(fib,.6)
wh=np.stack([.93-.10*er**4,.90-.16*er**4,.86-.18*er**4],-1); iris=np.stack([(.62+.5*(fib-.5)+.35*ss(.2,.42,er))]*3,-1)
R=.50; eye=np.where((er<R)[...,None],iris,wh); eye=eye*(1-.86*ss(R-.09,R-.01,er)*ss(R+.05,R,er))[...,None]; eye=eye*(1-ss(.23,.19,er))[...,None]+.015
raw[E0]=np.clip(eye,0,1)[E0]
rawm=raw.sum(-1)>0
A=np.stack([tone,red,hairv],-1); A[rawm]=0
A=np.where((zm>=0)[...,None]&~rawm[...,None],A,fill(A,(zm>=0)&(zm<3))) ; A[rawm]=raw[rawm]
Nn=np.stack([nx*.5+.5,ny*.5+.5,ao],-1); Nn[(zm<0)|(zm>2)]=[.5,.5,1]; Nn[...,2]=np.where(zm>=0,ao,fill(ao,zm>=0)); Nn[E0]=[.5,.5,1]
Image.fromarray((np.clip(A,0,1)*255+.5).astype(np.uint8)).save(WORK+'out/face_paint.png')
Image.fromarray((np.clip(Nn,0,1)*255+.5).astype(np.uint8)).save(WORK+'out/face_normal.png')
Image.fromarray((np.clip(beard,0,1)*255).astype(np.uint8)).save(WORK+'out/beard.png')
np.savez(WORK+'out/face_maps.npz',beard=beard,hair=hair,brow=brow,zm=zm)
