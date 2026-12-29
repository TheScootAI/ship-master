# Fewer triangles on the vertices that are there: half-edge collapse with quadrics, which keeps uv seams, hems and the middle line.
import numpy as np, heapq
def lowpoly(P,tri,corner,target,weight=None,keep=None):
    """P: welded positions. tri: triangles of welded indices. corner: for every triangle the three uv vertices. Returns kept triangles as (welded, corner)."""
    P=[tuple(map(float,p)) for p in P]; T=[list(map(int,t)) for t in tri]; C=[list(map(int,c)) for c in corner]; n=len(P); vt=[set() for _ in range(n)]
    for i,t in enumerate(T):
        for v in t: vt[v].add(i)
    Q=[[0.0]*10 for _ in range(n)]; w=np.ones(n) if weight is None else weight
    def nrm(a,b,c):
        ux,uy,uz=b[0]-a[0],b[1]-a[1],b[2]-a[2]; vx,vy,vz=c[0]-a[0],c[1]-a[1],c[2]-a[2]; x,y,z=uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx; l=(x*x+y*y+z*z)**.5
        return (x/l,y/l,z/l,l/2) if l>1e-14 else None
    def addq(v,x,y,z,d,s):
        q=Q[v]
        for k,val in enumerate((x*x,x*y,x*z,x*d,y*y,y*z,y*d,z*z,z*d,d*d)): q[k]+=val*s
    for t in T:
        r=nrm(P[t[0]],P[t[1]],P[t[2]])
        if r:
            x,y,z,a=r; d=-(x*P[t[0]][0]+y*P[t[0]][1]+z*P[t[0]][2])
            for v in t: addq(v,x,y,z,d,a*w[v])
    # edges of the uv layout and of the cloth
    ed={}
    for i,t in enumerate(T):
        for k in range(3):
            a,b=t[k],t[(k+1)%3]; ca,cb=C[i][k],C[i][(k+1)%3]; key=(a,b) if a<b else (b,a); ed.setdefault(key,[]).append((ca,cb) if a<b else (cb,ca))
    seam={e for e,l in ed.items() if len(l)!=2 or l[0]!=l[1]}; onseam=set(v for e in seam for v in e)
    for i,t in enumerate(T):
        for k in range(3):
            a,b=t[k],t[(k+1)%3]
            if ((a,b) if a<b else (b,a)) in seam:
                r=nrm(P[t[0]],P[t[1]],P[t[2]])
                if not r: continue
                e=np.subtract(P[b],P[a]); m=np.cross(e,r[:3]); l=np.linalg.norm(m)
                if l<1e-12: continue
                m/=l; d=-float(m@np.array(P[a]))
                for v in(a,b): addq(v,m[0],m[1],m[2],d,float(e@e)*2*w[v])
    def cost(a,b):
        x,y,z=P[b]; q=[s+t for s,t in zip(Q[a],Q[b])]; dx,dy,dz=P[a][0]-x,P[a][1]-y,P[a][2]-z
        return q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9]+3e-7*w[a]*(dx*dx+dy*dy+dz*dz)
    heap=[]
    def push(v):
        if keep is not None and keep[v]: return
        s=set()
        for i in vt[v]: s.update(T[i])
        s.discard(v)
        for u in s:
            if v in onseam and ((v,u) if v<u else (u,v)) not in seam: continue
            heapq.heappush(heap,(cost(v,u),v,u))
    for v in range(n): push(v)
    cnt=len(T); alive=[True]*cnt
    while cnt>target and heap:
        c,a,b=heapq.heappop(heap)
        if not vt[a] or not vt[b]: continue
        both=vt[a]&vt[b]
        if not both: continue
        if a in onseam and ((a,b) if a<b else (b,a)) not in seam: continue
        now=cost(a,b)
        if abs(now-c)>1e-9*abs(c)+1e-16: heapq.heappush(heap,(now,a,b)) if now>c else None; 
        if now>c*(1+1e-9)+1e-16: continue
        mp={}
        for i in both: mp[C[i][T[i].index(a)]]=C[i][T[i].index(b)]
        if any(C[i][T[i].index(a)] not in mp for i in vt[a]): continue
        # link condition, and no triangle may turn over
        na=set();nb=set()
        for i in vt[a]: na.update(T[i])
        for i in vt[b]: nb.update(T[i])
        if len((na&nb)-{a,b})!=len(both): continue
        ok=True
        for i in vt[a]-both:
            t=T[i]; r=nrm(*[P[v] for v in t]); s=nrm(*[P[b if v==a else v] for v in t])
            if s is None or (r and r[0]*s[0]+r[1]*s[1]+r[2]*s[2]<.3): ok=False;break
        if not ok: continue
        for i in both:
            for v in T[i]: vt[v].discard(i)
            alive[i]=False; cnt-=1
        for i in list(vt[a]):
            k=T[i].index(a); C[i][k]=mp[C[i][k]]; T[i][k]=b; vt[b].add(i)
        vt[a]=set(); Q[b]=[s+t for s,t in zip(Q[a],Q[b])]
        if a in onseam:
            ns=set()
            for u in na:
                e=(a,u) if a<u else (u,a)
                if e in seam and u!=b: ns.add((b,u) if b<u else (u,b))
            seam.update(ns)
        for u in nb|na:
            if vt[u]: push(u)
    k=[i for i in range(len(T)) if alive[i]]; return np.array([T[i] for i in k]),np.array([C[i] for i in k])
