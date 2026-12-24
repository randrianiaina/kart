import numpy as np, json, struct, cv2, sys
v=np.load('v.npy'); lab=np.load('lab.npy'); cls=np.load('cls.npy'); d=np.load('comp.npz')
H4=np.load('terrain.npy'); X0,Y1=-100.2,100.0
e1=v[:,1]-v[:,0];e2=v[:,2]-v[:,0];n=np.cross(e1,e2);nz=n[:,2]/np.maximum(1e-12,np.linalg.norm(n,axis=1))
tl=cls[lab]
ex=d['ex']; ccx=(ex[:,0]+ex[:,1])/2; ccy=(ex[:,2]+ex[:,3])/2
def terr(x,y):  # model terrain height (mm), bilinear on the 4 px/mm raster
  fx=(x-X0)*4; fy=(Y1-y)*4; x0=np.clip(np.floor(fx).astype(int),0,799); y0=np.clip(np.floor(fy).astype(int),0,799); tx=fx-x0; ty=fy-y0
  return H4[y0,x0]*(1-tx)*(1-ty)+H4[y0,x0+1]*tx*(1-ty)+H4[y0+1,x0]*(1-tx)*ty+H4[y0+1,x0+1]*tx*ty
L=json.load(open('loops.json'))
m8=np.load('masks8.npz')
CROPS={'ivato':dict(c=(64,38),half=32,S=13),'ambohidratrimo':dict(c=(-48.8,68.9),half=22,S=18)}
Q=0.02
for name,C in CROPS.items():
  CX,CY=C['c']; hf=C['half']; S=C['S']; Vt=S/2; Vb=18
  Xa,Xb,Ya,Yb=CX-hf,CX+hf,CY-hf,CY+hf
  cxs=v[:,:,0].mean(1); cys=v[:,:,1].mean(1); inside=(cxs>Xa)&(cxs<Xb)&(cys>Ya)&(cys<Yb)
  # terrain grid
  G=161; gx=np.linspace(Xa,Xb,G); gy=np.linspace(Yb,Ya,G); GX,GY=np.meshgrid(gx,gy)
  Hm=terr(GX,GY); Hmin=float(Hm.min()); grid=(Hm-Hmin)*Vt
  def gxz(t): return (t[...,0]-CX)*S, -(t[...,1]-CY)*S
  # buildings: per-shell lift so each building stands on the ground
  bsel=inside&(tl==1)&(nz>-0.5); bt=v[bsel]; bl=lab[bsel]
  zt=terr(ccx[bl],ccy[bl]); base_y=(zt-Hmin)*Vt
  B=np.empty_like(bt); B[...,0],B[...,2]=gxz(bt); B[...,1]=base_y[:,None]+(bt[...,2]-zt[:,None])*Vb
  keep=B[...,1].max(1)>base_y+0.3; B=B[keep]; col=((bl[keep].astype(np.int64)*2654435761)%7).astype(np.uint8)
  def flat(k,lift):
    s=inside&(tl==k)&(nz>0.9); t=v[s]; A=np.empty_like(t); A[...,0],A[...,2]=gxz(t); A[...,1]=(t[...,2]-lift-Hmin)*Vt+0.08; return A
  R_=flat(3,0.2); W_=flat(2,0.05)
  # trees in open land
  bm=np.zeros((1601,1601),np.uint8)
  for tri in bt[::1]:
    p=np.array([[(q[0]-X0)*8,(Y1-q[1])*8] for q in tri],np.int32); cv2.fillPoly(bm,[p],255)
  busy=((m8['road']>0)|(m8['water']>0)|(bm>0)).astype(np.uint8); free=cv2.distanceTransform(1-busy,cv2.DIST_L2,5)
  rng=np.random.default_rng(7); T=[]
  for _ in range(200000):
    X=rng.uniform(Xa,Xb); Y=rng.uniform(Ya,Yb); px=int((X-X0)*8); py=int((Y1-Y)*8)
    if free[py,px]>6 and rng.random()<0.3: T.append([(X-CX)*S,-(Y-CY)*S,rng.uniform(6,11)])
    if len(T)>=1400: break
  T_=np.array(T)
  ctrl=[[round((x-CX)*S,1),round(-(y-CY)*S,1)] for x,y in L[name]]
  with open(f'/home/claude/kart/assets/real/{name}.bin','wb') as f:
    f.write(b'TRR2'); f.write(struct.pack('<5I',len(B),len(R_),len(W_),len(T_),G)); f.write(struct.pack('<3f',-hf*S,-hf*S,2*hf*S))
    for a in (B,R_,W_): f.write(np.round(a.reshape(-1,3)/Q).astype(np.int16).tobytes())
    f.write(np.round(T_/Q).astype(np.int16).tobytes()); f.write(col.tobytes())
    if len(col)%2: f.write(b'\0')
    f.write(np.round(grid/Q).astype(np.int16).tobytes())
  print(name,'B',len(B),'R',len(R_),'W',len(W_),'T',len(T_),'relief m',round(float(grid.max()),1),'ctrl',json.dumps(ctrl))
