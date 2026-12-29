# Puts the Home Screen icon together: the ship over a planet, firing. Needs Pillow and numpy. Not part of the game.
#   npm run dev -- --port 4602, then: node tests/icon.mjs tests/icon.json /tmp/icon 2048 && python3 tests/icon.py /tmp/icon/ship.png public
import numpy as np, sys
from PIL import Image
W=1024
Y,X=np.mgrid[0:W,0:W].astype(np.float32); 
def lin(a): return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def enc(a): a=np.clip(a,0,1); return np.where(a<=.0031308,a*12.92,1.055*a**(1/2.4)-.055)
def hexc(h): return lin(np.array([int(h[i:i+2],16) for i in (0,2,4)])/255.)
fy=np.fft.fftfreq(2*W)[:,None]; fx=np.fft.rfftfreq(2*W)[None]
def blur(a,s):
    k=np.exp(-2*(np.pi*s)**2*(fx**2+fy**2)); p=np.pad(a,((0,W),(0,W))+((0,0),)*(a.ndim-2),mode='constant')
    f=lambda c: np.fft.irfft2(np.fft.rfft2(c)*k,s=(2*W,2*W))[:W,:W]
    return f(p) if a.ndim==2 else np.stack([f(p[...,i]) for i in range(a.shape[2])],-1)
def ss(a,b,v): t=np.clip((v-a)/(b-a),0,1); return t*t*(3-2*t)
def ship(path,cx,cy,size):
    im=Image.open(path).convert('RGBA'); a=np.asarray(im).astype(np.float32)/255; pre=np.dstack([lin(a[...,:3])*a[...,3:],a[...,3]])
    ch=[np.asarray(Image.fromarray(pre[...,i].astype(np.float32)).resize((size,size),Image.LANCZOS)) for i in range(4)]
    out=np.zeros((W,W,4),np.float32); x0=cx-size//2; y0=cy-size//2
    xs=slice(max(0,x0),min(W,x0+size)); ys=slice(max(0,y0),min(W,y0+size))
    out[ys,xs]=np.dstack(ch)[ys.start-y0:ys.stop-y0,xs.start-x0:xs.stop-x0]; return np.clip(out,0,None)
def make(path,out,sky,ground,air,beamc,glowc,S,cx=512,cy=400,top=770,R=1000,glow=1.,beam_from=560,ground_lit=.6,bw=15,shade=1.,halo=330,gseed=3,cloudc='9fc3c4'):
    c=np.zeros((W,W,3),np.float32)
    t=Y/W; c+=hexc(sky[0])*(1-t[...,None])+hexc(sky[1])*t[...,None]
    r=np.hypot((X-512),(Y-cy)*1.1); c+=hexc(glowc)*(glow*np.exp(-(r/halo)**2))[...,None]
    rng=np.random.default_rng(4)
    for _ in range(22):
        x,y=rng.random()*W,rng.random()*top; k=rng.random()**2*1.2+.25; c+=(k*np.exp(-((X-x)**2+(Y-y)**2)/(2*2.6**2)))[...,None]
    d=np.hypot(X-512,Y-(top+R)); inside=ss(1.2,-1.2,d-R); dep=np.clip((R-d),0,None)
    # the ground, squeezed toward the edge like a ball seen from low above
    v=np.sqrt(np.clip(1-(d/R)**2,0,1)); U=(X-512)/W*1.6; V=v*2.6
    def nz(seed,f,octs=5):
        q=np.random.default_rng(seed); o=0; a=1; tt=0
        for k in range(octs):
            G=q.random((64,64)); x=(U*f+50)%64; y=(V*f+7)%64; x0=x.astype(int); y0=y.astype(int); fx_=x-x0; fy_=y-y0; fx_=fx_*fx_*(3-2*fx_); fy_=fy_*fy_*(3-2*fy_); x1=(x0+1)%64; y1_=(y0+1)%64
            o=o+a*((G[y0,x0]*(1-fx_)+G[y0,x1]*fx_)*(1-fy_)+(G[y1_,x0]*(1-fx_)+G[y1_,x1]*fx_)*fy_); tt+=a; a*=.56; f*=2.03
        return o/tt
    n=nz(gseed,3.2); land=ss(.47,.54,n); fine=nz(9,9); cl=ss(.55,.72,nz(21,5))
    hit=np.hypot((X-512)/1.7,(Y-(top+42))); lit=np.exp(-hit/105)
    g=(hexc(ground[0])*(1-land)[...,None]+hexc(ground[1])*land[...,None])*(.25+1.5*fine)[...,None]
    g=(g*(1-.7*cl)[...,None]+hexc(cloudc)*(.7*cl)[...,None])*(ground_lit*np.exp(-dep/420)+.8*np.exp(-dep/80))[...,None]
    g+=hexc(air)*(1.5*np.exp(-dep/22)+.35*np.exp(-dep/90))[...,None]+hexc(beamc)*(1.5*lit*(.5+fine))[...,None]
    rim=np.exp(-np.clip(d-R,0,None)/26)*(1-inside)
    c=c*(1-inside)[...,None]+g*inside[...,None]+hexc(air)*(rim*.8)[...,None]
    s=ship(path,cx,cy,S); A=s[...,3:]
    # beam
    y1=top+42; m=ss(beam_from-95,beam_from+25,Y)*ss(y1+7,y1-4,Y); wid=bw*(1+.25*ss(beam_from,y1,Y))
    core=np.exp(-((X-512)/wid)**4)*m; soft=np.exp(-np.abs(X-512)/(wid*2.1))*m
    b=np.array([1.,.97,.85])*(2.6*core)[...,None]+hexc(beamc)*(1.5*soft)[...,None]
    fl=np.exp(-(((X-512)/(wid*4.2))**2+((Y-y1)/(wid*1.25))**2))*3+np.exp(-np.hypot((X-512)/2.4,Y-y1)/(wid*1.7))*1.6
    b+=hexc(beamc)*fl[...,None]+np.array([1,.9,.6])*(np.exp(-(((X-512)/(wid*2.4))**2+((Y-y1)/(wid*.7))**2))*2)[...,None]
    c=c*(1-A)+s[...,:3]*shade
    c=c+b
    br=np.clip(c-.75,0,4); c=c+.35*blur(br,10)+.28*blur(br,34)+.22*blur(br,80)
    c=c/(1+np.clip(c-.8,0,None)*.55)
    im=Image.fromarray((enc(c)*255+.5).astype(np.uint8)); im.save(out); return im
if __name__ == '__main__':
    src, to = sys.argv[1:3]
    look = dict(sky=('02050a', '06202b'), ground=('08333d', '8a5a2c'), air='5fd0dc', beamc='ffa818', glowc='17707e', halo=300, glow=.8, ground_lit=.75, top=790, bw=17)
    full = make(src, f'{to}/icon-1024.png', S=900, cy=412, beam_from=552, **look)
    for n in (180, 192, 512): full.resize((n, n), Image.LANCZOS).save(f'{to}/icon-{n}.png', optimize=True)
    # Android cuts a circle out of this one, so everything stands closer to the middle.
    make(src, f'{to}/icon-maskable.png', S=740, cy=440, beam_from=555, **{**look, 'top': 770}).resize((512, 512), Image.LANCZOS).save(f'{to}/icon-maskable.png', optimize=True)
