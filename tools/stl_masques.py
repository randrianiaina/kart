import numpy as np, cv2
v=np.load('/tmp/stlv.npy'); lab=np.load('lab.npy'); d=np.load('comp.npz'); zmin=np.round(d['zmin'],2)
cls=zmin[lab]
e1=v[:,1]-v[:,0];e2=v[:,2]-v[:,0];n=np.cross(e1,e2);nz=n[:,2]/np.maximum(1e-12,np.linalg.norm(n,axis=1))
up=nz>0.9
X0,X1,Y0,Y1=-100,-10,-60,30; R=10
W=(X1-X0)*R; H=(Y1-Y0)*R
def mask(sel):
  m=np.zeros((H,W),np.uint8)
  for t in v[sel&up]:
    pts=np.array([[(p[0]-X0)*R,(Y1-p[1])*R] for p in t],np.int32)
    cv2.fillPoly(m,[pts],255)
  return m
inside=(v[:,:,0].max(1)>X0)&(v[:,:,0].min(1)<X1)&(v[:,:,1].max(1)>Y0)&(v[:,:,1].min(1)<Y1)
road=mask(inside&(cls==4.4)); water=mask(inside&(cls==4.2)); bld=mask(inside&((cls==3.8)|(cls>=4.9))); tree=mask(inside&(cls==4.5))
np.savez_compressed('masks.npz',road=road,water=water,bld=bld,tree=tree)
img=np.zeros((H,W,3),np.uint8); img[:]=(40,90,40)
img[water>0]=(160,110,50); img[road>0]=(150,150,150); img[bld>0]=(60,80,170); img[tree>0]=(30,160,30)
cv2.imwrite('masks.png',img); print(W,H)
