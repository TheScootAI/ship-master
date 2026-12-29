from where import WORK
import json, os, numpy as np
D=WORK+'mhrepo/makehuman/data/'
def load_base():
    V=[];VT=[];F=[];FT=[];G=[];g=None
    for l in open(D+'3dobjs/base.obj'):
        s=l.split()
        if not s: continue
        if s[0]=='v': V.append([float(x) for x in s[1:4]])
        elif s[0]=='vt': VT.append([float(x) for x in s[1:3]])
        elif s[0]=='g': g=s[1]
        elif s[0]=='f':
            p=[q.split('/') for q in s[1:]]
            F.append([int(q[0])-1 for q in p]);FT.append([int(q[1])-1 for q in p]);G.append(g)
    return np.array(V),np.array(VT),F,FT,G
def target(name):
    I=[];X=[]
    for l in open(D+'targets/'+name+'.target'):
        if l[0]=='#': continue
        s=l.split()
        if len(s)>=4: I.append(int(s[0]));X.append([float(x) for x in s[1:4]])
    return np.array(I,int),np.array(X).reshape(-1,3)
def morph(V,d):
    V=V.copy()
    for k,w in d.items():
        names=[k]
        if k.startswith('*'): names=[k[1:].replace('@','l'),k[1:].replace('@','r')]
        for n in names:
            i,x=target(n)
            if len(i): V[i]+=x*w
    return V
def weights():
    return json.load(open(D+'rigs/default_weights.mhw'))['weights']
def skel(): return json.load(open(D+'rigs/default.mhskel'))
