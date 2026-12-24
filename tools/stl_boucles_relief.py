import numpy as np, cv2, json
v=np.load('v.npy'); lab=np.load('lab.npy'); cls=np.load('cls.npy')
e1=v[:,1]-v[:,0];e2=v[:,2]-v[:,0];n=np.cross(e1,e2);nz=n[:,2]/np.maximum(1e-12,np.linalg.norm(n,axis=1))
R=8; X0,Y1=-100.2,100.0; S=1601
road=np.zeros((S,S),np.uint8); water=np.zeros((S,S),np.uint8)
tl=cls[lab]
for k,mk in ((3,road),(2,water)):
  for tri in v[(tl==k)&(nz>0.9)]:
    p=np.array([[(q[0]-X0)*R,(Y1-q[1])*R] for q in tri],np.int32); cv2.fillPoly(mk,[p],255)
np.savez_compressed('masks8.npz',road=road,water=water)
road=cv2.morphologyEx(road,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
free=((road==0)&(water==0)).astype(np.uint8)
nb,cc,stats,cent=cv2.connectedComponentsWithStats(free,connectivity=4)
res=[]
for i in range(1,nb):
  x,y,w,h,a=stats[i]
  if x==0 or y==0 or x+w>=S-1 or y+h>=S-1: continue
  m=(cc[y:y+h,x:x+w]==i).astype(np.uint8)
  cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); c=max(cs,key=len)
  per=cv2.arcLength(c,True)/R  # mm
  hull=cv2.convexHull(c); sol=a/max(1,cv2.contourArea(hull))
  if 45<per<95 and sol>0.75:
    res.append(dict(i=int(i),per=round(per,1),sol=round(sol,2),cx=round(X0+(cent[i][0])/R,1),cy=round(Y1-cent[i][1]/R,1)))
json.dump(res,open('blocks.json','w'))
print(len(res))
for r in sorted(res,key=lambda r:-r['sol'])[:40]: print(r)
np.save('cc.npy',cc)
