# Little binary format: a JSON list of blocks, then the blocks. Numbers are zigzag varints of differences.
import numpy as np, json, struct
def varint(a):
    a=np.asarray(a,np.int64).ravel(); z=(a<<1)^(a>>63); out=bytearray()
    for v in z.tolist():
        while v>127: out.append((v&127)|128); v>>=7
        out.append(v)
    return bytes(out)
class Pack:
    def __init__(s): s.man=[]; s.data=b''
    def add(s,name,b,**k): s.man.append(dict(name=name,at=len(s.data),n=len(b),**k)); s.data+=b
    def vec(s,name,a,step):  # rows of vertices, each a difference from the one before, column by column
        q=np.round(np.asarray(a)/step).astype(np.int64); d=np.diff(q,axis=0,prepend=np.zeros((1,q.shape[1]),np.int64)); s.add(name,varint(d.T),kind='vec',rows=q.shape[0],cols=q.shape[1],step=step)
    def sparse(s,name,a,step):  # mostly zero: runs of zeros and runs of values
        q=np.round(np.asarray(a)/step).astype(np.int64); nz=np.any(q!=0,axis=1); out=[];i=0;n=len(q)
        while i<n:
            j=i
            while j<n and not nz[j]: j+=1
            k=j
            while k<n and nz[k]: k+=1
            out+=[j-i,k-j]
            if k>j: 
                b=q[j:k]; d=np.diff(b,axis=0,prepend=np.zeros((1,q.shape[1]),np.int64)); out+=d.ravel().tolist()
            i=k
        s.add(name,varint(out),kind='sparse',rows=n,cols=q.shape[1],step=step)
    def index(s,name,t):  # differences from the highest so far
        t=np.asarray(t).ravel(); out=[]; hi=0
        for v in t.tolist(): out.append(hi-v); hi=max(hi,v+1)
        s.add(name,varint(out),kind='index',count=len(t))
    def bytes(s,name,a): a=np.asarray(a,np.uint8); s.add(name,a.tobytes(),kind='bytes',rows=a.shape[0],cols=1 if a.ndim==1 else a.shape[1])
    def save(s,path):
        m=json.dumps(s.man,separators=(',',':')).encode(); 
        open(path,'wb').write(struct.pack('<I',len(m))+m+s.data); print(path,len(s.data)+len(m)+4); [print('  ',q['name'],q['n']) for q in s.man]
def order(tri,nv):
    """Triangles in an order that is good for the GPU and packs well: greedy by shared vertices. Returns triangles, and old index of every new vertex."""
    tri=np.asarray(tri); adj=[[] for _ in range(nv)]
    for i,t in enumerate(tri):
        for v in t: adj[v].append(i)
    done=np.zeros(len(tri),bool); out=[]; stack=[]; score={}
    nxt=0; recent=[]
    while len(out)<len(tri):
        best=-1;bs=-1
        for v in recent[-10:][::-1]:
            for i in adj[v]:
                if not done[i]:
                    s=sum(w in recent[-10:] for w in tri[i])*4-sum(not done[j] for w in tri[i] for j in adj[w])*.08
                    if s>bs: bs=s;best=i
        if best<0:
            while done[nxt]: nxt+=1
            best=nxt
        done[best]=True; out.append(tri[best])
        for v in tri[best]:
            if v in recent: recent.remove(v)
            recent.append(v)
        recent=recent[-16:]
    out=np.array(out); new=-np.ones(nv,int); old=[]
    for t in out:
        for v in t:
            if new[v]<0: new[v]=len(old); old.append(v)
    # rotate each triangle so that its newest vertex is last
    t=new[out]; k=np.argmax(t,axis=1); t=np.stack([np.take_along_axis(t,((k+1)%3)[:,None],1)[:,0],np.take_along_axis(t,((k+2)%3)[:,None],1)[:,0],np.take_along_axis(t,k[:,None],1)[:,0]],1)
    return t,np.array(old)
def lod(V,tri,lock,target,extra=None):
    """Half-edge collapse with quadrics onto the vertices that are there already."""
    import heapq
    V=np.asarray(V,float); tri=[list(map(int,t)) for t in tri]; alive=[True]*len(tri); vt=[set() for _ in V]; Q=np.zeros((len(V),4,4))
    def plane(t):
        a,b,c=V[t[0]],V[t[1]],V[t[2]]; n=np.cross(b-a,c-a); l=np.linalg.norm(n)
        if l<1e-14: return None,0
        n=n/l; return np.r_[n,-n@a],l/2
    for i,t in enumerate(tri):
        p,ar=plane(t)
        for v in t:
            vt[v].add(i)
            if p is not None: Q[v]+=np.outer(p,p)*ar
    def cost(a,b): h=np.r_[V[b],1]; q=Q[a]+Q[b]; return h@q@h+1e-9*np.sum((V[a]-V[b])**2)+(0 if extra is None else extra[a]*np.sum((V[a]-V[b])**2))
    heap=[]; 
    def push(v):
        if lock[v]: return
        for i in vt[v]:
            for w in tri[i]:
                if w!=v: heapq.heappush(heap,(cost(v,w),v,w,len(vt[v]),len(vt[w])))
    for v in range(len(V)): push(v)
    n=len(tri)
    while n>target and heap:
        c,a,b,x,y=heapq.heappop(heap)
        if lock[a] or not vt[a] or not vt[b] or not (vt[a]&vt[b]): continue
        if abs(cost(a,b)-c)>1e-12+c*1e-6: continue
        ok=True
        for i in vt[a]-vt[b]:
            t=tri[i]; p,ar=plane(t); s=[b if v==a else v for v in t]; p2,ar2=plane(s)
            if p2 is None or p is None or p2[:3]@p[:3]<.35: ok=False;break
        if not ok: continue
        for i in list(vt[a]):
            t=tri[i]
            if b in t:
                for v in t: vt[v].discard(i)
                n-=1; alive[i]=False
            else: tri[i]=[b if v==a else v for v in t]; vt[b].add(i)
        vt[a]=set(); Q[b]+=Q[a]
        near={w for i in vt[b] for w in tri[i]}
        for w in near: push(w)
    return np.array([t for t,a in zip(tri,alive) if a])
