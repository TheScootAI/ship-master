from where import WORK
import sys; sys.dont_write_bytecode=True
from mh import *; from view import *
V,VT,F,FT,G=load_base()
def L(d):  # both sides
    return d
CH={
 0:{'macrodetails/african-male-young':.55,'macrodetails/asian-male-young':.45,'macrodetails/universal-male-young-averagemuscle-averageweight':1,'chin/chin-width-incr':.5,'chin/chin-bones-incr':.4,'nose/nose-scale-horiz-incr':.3,'nose/nose-volume-incr':.3,'*cheek/@-cheek-bones-incr':.5,'head/head-square':.4},
 1:{'macrodetails/caucasian-male-young':.62,'macrodetails/caucasian-male-old':.38,'macrodetails/universal-male-young-averagemuscle-averageweight':1,'nose/nose-scale-depth-incr':.5,'nose/nose-volume-incr':.7,'nose/nose-point-width-incr':.6,'chin/chin-width-incr':.7,'chin/chin-prominent-incr':.5,'*cheek/@-cheek-bones-incr':.4,'*ears/@-ear-scale-incr':.4,'head/head-square':.4},
 2:{'macrodetails/african-male-young':1,'macrodetails/universal-male-young-maxmuscle-averageweight':1,'chin/chin-width-incr':.8,'chin/chin-bones-incr':.8,'head/head-square':.6,'nose/nose-flaring-incr':.4,'*cheek/@-cheek-bones-incr':.6},
 3:{'macrodetails/caucasian-male-young':1,'macrodetails/universal-male-young-minmuscle-minweight':1,'nose/nose-scale-depth-incr':.5,'nose/nose-hump-incr':.5,'*ears/@-ear-scale-incr':.9,'*ears/@-ear-wing-incr':.5,'chin/chin-triangle':.3,'head/head-scale-vert-incr':.3,'*cheek/@-cheek-bones-incr':.6,'*cheek/@-cheek-inner-decr':.4,'neck/neck-scale-horiz-decr':.3},
 4:{'macrodetails/caucasian-male-old':1.1,'macrodetails/universal-male-old-minmuscle-minweight':.8,'nose/nose-scale-depth-incr':.8,'nose/nose-hump-incr':.7,'nose/nose-point-down':.4,'*ears/@-ear-scale-incr':1,'*cheek/@-cheek-inner-decr':.6,'*cheek/@-cheek-bones-incr':.8,'*eyes/@-eye-bag-incr':.4},
 5:{'macrodetails/caucasian-male-old':.9,'macrodetails/universal-male-old-averagemuscle-maxweight':1,'nose/nose-volume-incr':1,'nose/nose-point-width-incr':.8,'nose/nose-scale-horiz-incr':.4,'*ears/@-ear-scale-incr':.6,'*cheek/@-cheek-volume-incr':.8,'head/head-round':.5,'neck/neck-double-incr':.6},
 7:{'macrodetails/caucasian-male-young':.5,'macrodetails/caucasian-male-old':.55,'macrodetails/universal-male-old-averagemuscle-averageweight':.5,'macrodetails/universal-male-old-averagemuscle-maxweight':.35,'nose/nose-volume-incr':1.2,'nose/nose-point-width-incr':1,'nose/nose-scale-horiz-incr':.6,'nose/nose-scale-depth-incr':.4,'*cheek/@-cheek-volume-incr':.5,'*cheek/@-cheek-bones-incr':.5,'chin/chin-width-incr':.6,'chin/chin-prominent-incr':.4,'*eyes/@-eye-corner2-down':.6,'*eyes/@-eye-bag-incr':.5,'*ears/@-ear-scale-incr':.4,'head/head-square':.3},
 6:{'macrodetails/african-male-old':.55,'macrodetails/asian-male-old':.5,'macrodetails/universal-male-old-averagemuscle-averageweight':1,'nose/nose-volume-incr':.5,'chin/chin-width-incr':.4,'*cheek/@-cheek-bones-incr':.6,'*ears/@-ear-scale-incr':.4},
}
if __name__=='__main__':
    reset(); lights((0,0,1.6),1.2)
    cols=[(.28,.12,.06),(.58,.3,.18),(.1,.045,.025),(.72,.42,.29),(.58,.3,.2),(.6,.32,.22),(.27,.12,.065)]
    ey=mat('e',(.9,.9,.9),.1)
    for k,d in CH.items():
        v=morph(V,d); 
        e=[v[np.unique([i for f,g in zip(F,G) if g==f'helper-{s}-eye' for i in f])] for s in 'lr']
        c=[q.mean(0) for q in e]; r=np.ptp(e[0][:,1])/2
        print(k,'eye',c[0].round(3),'r',r.round(3),'crown',v[:13380,1].max().round(3))
        P=(v-[0,c[0][1],c[0][2]])*.107; P=np.stack([P[:,0]+(k%4)*.3,-P[:,2],P[:,1]-(k//4)*.36],1)
        mesh('b',P,[f for f,g in zip(F,G) if g=='body' and min(v[f][:,1])>c[0][1]-1.75],mat=mat(f's{k}',cols[k],.5,.2)); mesh('e',P,[f for f,g in zip(F,G) if g in('helper-l-eye','helper-r-eye')],mat=ey)
    shot(WORK+'out/t4.png',(.45,0,-.18),(.75,-2.6,-.1),1500,900,65)
