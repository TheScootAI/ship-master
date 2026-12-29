# The MakeHuman man, moved onto the game's skeleton with his arms out a bit, facing -z. Meters.
from where import WORK
from mh import *
import numpy as np
V,VT,F,FT,G=load_base()
v=morph(V,{'macrodetails/caucasian-male-young':1,'macrodetails/universal-male-young-averagemuscle-averageweight':.55,'macrodetails/universal-male-young-maxmuscle-averageweight':.45,'torso/torso-vshape-incr':.35,'stomach/stomach-tone-incr':.3})
S=skel(); J=S['joints']; j=lambda b,e='head': v[J[S['bones'][b][e]]].mean(0)
W={k:np.zeros(len(V)) for k in weights()}
for k,l in weights().items():
    for i,w in l: W[k][i]=w
ARM,LEG=.70,.10 # how far out, in radians
def rz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1.]])
def frame(y,z):  # columns x,y,z from a long axis and a rough front
    y=y/np.linalg.norm(y); x=np.cross(y,z); x/=np.linalg.norm(x); return np.stack([x,y,np.cross(x,y)],1)
turn=np.diag([-1.,1,-1])
def mirror(b): return b[:-2]+('.R' if b.endswith('.L') else '.L')
POSE={}   # joints of the game's skeleton in this pose, right side being +x in the game (which faces -z)
def build(side):
    s=side; R=rz(s*ARM); L=rz(s*LEG)
    sh=np.array([s*.245,1.4,0]); el=sh+R@[0,-.28,0]; wr=el+R@[0,-.212,0]; hp=np.array([s*.095,.86,0]); kn=hp+L@[0,-.42,0]; an=kn+L@[0,-.352,0]
    return dict(sh=sh,el=el,wr=wr,hp=hp,kn=kn,an=an,R=R,L=L)
SIDE={1:build(1),-1:build(-1)}
out=np.zeros_like(v); tot=np.zeros(len(v))
def put(names,M,t0,t1):  # p -> M (p - t0) + t1
    global out,tot
    w=sum(W[n] for n in names); out+=w[:,None]*((v-t0)@M.T+t1); tot+=w
k=.1135
# trunk: straight scale, with the hips and shoulders where they have to be
hipy=j('upperleg01.L')[1]; shy=j('upperarm01.L')[1]
midz=.10
def trunk(names,sx,sz): put(names,turn@np.diag([sx,(1.4-.86)/(shy-hipy)/1.0,sz]),np.array([0,hipy,midz]),np.array([0,.86,0]))
trunk([n for n in W if n.startswith(('spine','root','breast','pelvis'))],.112,.108)
trunk([n for n in W if n.startswith(('neck','head','jaw','eye','levator','oculi','orbic','oris','risor','special','tongue'))],.108,.108)
for l,s in (('.L',-1),('.R',1)):  # his left is at +x there and -x here
    q=SIDE[s]; sg=1 if l=='.L' else -1
    a,b,c,d,e=j('upperarm01'+l),j('lowerarm01'+l),j('wrist'+l),j('finger3-1'+l),None
    # shoulder girdle: stretched sideways to the wide joint
    put(['clavicle'+l,'shoulder01'+l],turn@np.diag([.245/1.0/abs(a[0])*1.0,(1.4-.86)/(shy-hipy),.112]),np.array([0,shy,a[2]]),np.array([0,1.4,0]))
    front=np.array([0,0,1.]);
    A=frame(b-a,front); B=frame(q['R']@[0,-1.,0],np.array([0,0,-1.]))
    put(['upperarm01'+l,'upperarm02'+l],B@np.diag([.112,.28/np.linalg.norm(b-a),.112])@A.T,a,q['sh'])
    A=frame(c-b,front-(c-b)*((c-b)@front)/((c-b)@(c-b)))
    put(['lowerarm01'+l,'lowerarm02'+l],B@np.diag([.108,.212/np.linalg.norm(c-b),.108])@A.T,b,q['el'])
    # the hand hangs in line with the arm, with its palm to the body
    i,p=j('finger2-1'+l),j('finger5-1'+l); mid=(i+p)/2; along=mid-c; across=i-p; A=frame(along,across); B=frame(q['R']@[0,-1.,0],np.array([0,0,-1.]))
    hs=.118
    put([n for n in W if n.endswith(l) and n.startswith(('wrist','metacarpal','finger'))],B@np.diag([hs]*3)@A.T,c,q['wr'])
    a,b,c=j('upperleg01'+l),j('lowerleg01'+l),j('foot'+l)
    A=frame(b-a,front); B=frame(q['L']@[0,-1.,0],np.array([0,0,-1.])); put(['upperleg01'+l,'upperleg02'+l],B@np.diag([.108,.42/np.linalg.norm(b-a),.112])@A.T,a,q['hp'])
    A=frame(c-b,front); put(['lowerleg01'+l,'lowerleg02'+l],B@np.diag([.108,.352/np.linalg.norm(c-b),.110])@A.T,b,q['kn'])
    toe=j('toe2-1'+l); f=toe-c; f[1]=0; f/=np.linalg.norm(f); A=np.stack([np.cross([0,1.,0],f),[0,1.,0],f],1); B=np.stack([-q['L'][:,0],q['L'][:,1],-q['L'][:,2]],1)
    put(['foot'+l]+[n for n in W if n.startswith('toe') and n.endswith(l)],B@np.diag([.108,.085,.104])@A.T,c,q['an'])
P=out/np.maximum(tot,1e-9)[:,None]
def where(b,e='head'): return P[J[S['bones'][b][e]]].mean(0)
if __name__=='__main__':
    from view import *
    print('floor',P[:13380][:,1].min(),'depth',P[:13380][:,2].min(),P[:13380][:,2].max())
    for b in ['finger2-1.R','finger5-1.R','finger3-2.R','finger3-3.R','finger1-2.R','wrist.R']: print(b,where(b).round(3))
    reset(); lights((0,0,1),2.2); m=mat('s',(.4,.4,.38),.7)
    fs=[f for f,g in zip(F,G) if g=='body']
    for dx,t in((-.7,0),(.7,np.pi),(1.9,np.pi/2)):
        c,s=np.cos(t),np.sin(t); q=P; q=np.stack([q[:,0]*c+q[:,2]*s+dx,q[:,2]*c-q[:,0]*s,q[:,1]],1); mesh('b',q,[f[::-1] for f in fs] if 0 else fs,mat=m)
    shot(WORK+'out/man.png',(.5,0,.9),(.5,-6,1.0),1300,900,60,16)
