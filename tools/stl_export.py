import numpy as np, json, struct
v=np.load('/tmp/stlv.npy').astype(np.float64); lab=np.load('lab.npy'); d=np.load('comp.npz')
zmin=np.round(d['zmin'],2); cls=zmin[lab]
ext=np.maximum(d['xmax']-d['xmin'],d['ymax']-d['ymin'])
X0,X1,Y0,Y1=-100,-30,-50,10; CX,CY=-65,-20; S=10; V=1.6; Q=0.02
cxs=v[:,:,0].mean(1); cys=v[:,:,1].mean(1)
inside=(cxs>X0)&(cxs<X1)&(cys>Y0)&(cys<Y1)
e1=v[:,1]-v[:,0];e2=v[:,2]-v[:,0];n=np.cross(e1,e2);nz=n[:,2]/np.maximum(1e-12,np.linalg.norm(n,axis=1))
def game(t, vert):
  g=np.empty_like(t)
  g[...,0]=(t[...,0]-CX)*S; g[...,2]=-(t[...,1]-CY)*S; g[...,1]=np.maximum(0,(t[...,2]-5.0))*S*vert
  return g
bsel=inside&((cls==3.8)|(cls>=4.9))&(nz>-0.5)
bt=v[bsel]; keep=bt[:,:,2].max(1)>5.02  # drop faces that stay under the ground
bt=bt[keep]; bl=((lab[bsel][keep].astype(np.int64)*2654435761) % 7).astype(np.uint8)
B=game(bt,V)
# winding flips because z is mirrored: swap two vertices so normals point outwards
pass
rsel=inside&(cls==4.4)&(nz>0.9); R_=game(v[rsel],0)
wsel=inside&(cls==4.2)&(nz>0.9); W_=game(v[wsel],0)
# trees: small shells of class 4.5
tm=(zmin==4.5)&(ext<1.6)
tx=(d['xmin'][tm]+d['xmax'][tm])/2; ty=(d['ymin'][tm]+d['ymax'][tm])/2
ti=(tx>X0)&(tx<X1)&(ty>Y0)&(ty<Y1)
T_=np.stack([(tx[ti]-CX)*S,-(ty[ti]-CY)*S,ext[tm][ti]*S],1)
# extra trees in the open green spaces (parks, gardens), away from roads, water and buildings
import cv2
mk=np.load('masks.npz'); busy=((mk['road']>0)|(mk['water']>0)|(mk['bld']>0)).astype(np.uint8)
free=cv2.distanceTransform(1-busy,cv2.DIST_L2,5)
rng=np.random.default_rng(5); extra=[]
for _ in range(60000):
  X=rng.uniform(X0,X1); Y=rng.uniform(Y0,Y1); px=int((X+100)*10); py=int((30-Y)*10)
  if 0<=px<900 and 0<=py<900 and free[py,px]>14 and rng.random()<0.25: extra.append([(X-CX)*S,-(Y-CY)*S,rng.uniform(6,11)])
  if len(extra)>=900: break
T_=np.concatenate([T_,np.array(extra)]) if extra else T_
def q(a): return np.round(a/Q).astype(np.int16).tobytes()
with open('/home/claude/kart/assets/real/anosy.bin','wb') as f:
  f.write(struct.pack('<4I',len(B),len(R_),len(W_),len(T_)))
  for a in (B,R_,W_): f.write(q(a.reshape(-1,3)))
  f.write(q(T_))
  f.write(bl.tobytes())
L=json.load(open('loops.json'))
print('buildings',len(B),'roads',len(R_),'water',len(W_),'trees',len(T_))
for k,p in []: print(k, json.dumps([[round((x-CX)*S,1),round(-(y-CY)*S,1)] for x,y in p]))
