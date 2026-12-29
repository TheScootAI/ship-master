# Frank's bare hand: open and closed, hanging from its wrist, palm toward +z, thumb toward -x.
from where import WORK
from man import *
from pack import *
q=SIDE[1]; R=q['R']; body=[f for f,g in zip(F,G) if g=='body']
wr=sum(W[n] for n in W if n.endswith('.R') and n.startswith(('wrist','metacarpal','finger'))); fore=W['lowerarm02.R']
sel=[f for f in body if (P[f][:,0]>.3).all() and (((P[f]-q['wr'])@R)[:,1]<.035).all()]
ids=np.unique([i for f in sel for i in f]); m={a:i for i,a in enumerate(ids)}
turn_=lambda p:np.stack([p[...,2],p[...,1],-p[...,0]],-1); loc=lambda p:turn_((p-q['wr'])@R)
v=loc(P[ids]); f=np.array([[m[p[0]],m[p[i]],m[p[i+1]]] for p in sel for i in range(1,len(p)-1)])
n=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); c=v.mean(0)
if np.sum(n*(v[f].mean(1)-c))<0: f=f[:,::-1]
def normals(v):
    n=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3): np.add.at(n,f[:,k],c)
    return n/np.linalg.norm(n,axis=1)[:,None]
def rot(a,t): a=a/np.linalg.norm(a); K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]]); return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def bend(curl,thumb,splay=0):
    out=np.zeros_like(v); tot=np.zeros(len(v))
    for i in range(1,6):
        J=[loc(np.array(where(f'finger{i}-{k}.R'))) for k in(1,2,3)]+[loc(np.array(where(f'finger{i}-3.R','tail')))]
        A=np.eye(3); t=np.zeros(3); d=J[1]-J[0]
        ax=np.cross(d,[0,0,1.]) if i>1 else np.cross(J[3]-J[1],[.25,-.25,1.])   # toward the palm
        for k in range(3):
            a=(curl*[.98,1.45,.9][k]*(1+.05*(i-3))) if i>1 else thumb*[.25,.55,.75][k]
            B=rot(ax,a)
            if i==1 and k==0: B=rot(np.array([0,1.,0]),thumb*.55)@B
            if i>1 and k==0: B=rot(np.array([0,0,1.]),splay*(i-3.5))@B
            # about joint k, in what the joints before it made of it
            t=t+A@(J[k]-B@J[k]); A=A@B; w=W[f'finger{i}-{k+1}.R'][ids]; out+=w[:,None]*(v@A.T+t); tot+=w
    r=np.clip(1-tot,0,1); return (out+r[:,None]*v)/(tot+r)[:,None]
def fit(p):  # sleeves cover the end; the size of a grown man's hand
    return p*1.02
op,sh=fit(bend(.22,.12,.015)),fit(bend(1.0,.95))
nv=normals(v); tone=np.zeros(len(v))
for i in range(1,6):
    a,b=loc(np.array(where(f'finger{i}-3.R'))),loc(np.array(where(f'finger{i}-3.R','tail'))); t=((v-a)@(b-a))/((b-a)@(b-a)); w=W[f'finger{i}-3.R'][ids]
    up=np.array([0,0,-1.]) if i>1 else np.cross(b-a,np.cross([.25,-.25,1.],b-a))*-1; up=up/np.linalg.norm(up); near=np.linalg.norm(v-a-np.clip(t,0,1)[:,None]*(b-a),axis=1)
    nail=(w>.6)&(t>.42)&(t<1.05)&(nv@up>.72); tone=np.maximum(tone,np.where(nail,1,0)); print(i,nail.sum(),'nail verts',(w>.6).sum())
    for k in(2,3): j=loc(np.array(where(f'finger{i}-{k}.R'))); tone=np.where(tone<1,np.maximum(tone,.45*np.exp(-(np.linalg.norm(v-j,axis=1)/.010)**2)),tone)
    tone=np.where(tone<1,np.maximum(tone,.5*np.clip(t-.6,0,.4)*(w>.5)*2),tone)
t,o=order(f,len(v)); k=Pack(); k.vec('open',op[o],.0001); k.vec('shut',(sh-op)[o],.0001); k.bytes('tone',np.round(tone[o]*255).astype(int)); k.index('index',t); k.save(WORK+'out/hand.bin')
if __name__=='__main__':
    from view import *
    B=lambda p: np.stack([p[...,0],-p[...,2],p[...,1]],-1); reset(); lights((0,0,-.1),.5); mt=mat('s',(.55,.3,.2),.5,.15)
    for j,(p,t_) in enumerate(((op,0),(op,np.pi),(sh,0),(sh,np.pi),(sh,1.57),(sh,-1.57))): c_,s_=np.cos(t_),np.sin(t_); x=np.stack([p[:,0]*c_+p[:,2]*s_,p[:,1],p[:,2]*c_-p[:,0]*s_],1); mesh('h',B(x)+[j*.16,0,0],f,mat=mt)
    shot(WORK+'out/hand.png',(.4,0,-.09),(.4,-1.2,-.09),1500,420,52,16)
