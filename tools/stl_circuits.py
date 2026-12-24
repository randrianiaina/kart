import numpy as np, cv2, json
from skimage.morphology import skeletonize
from scipy.interpolate import splprep, splev
m=np.load('masks.npz'); road=m['road']>0
road=cv2.morphologyEx(road.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))>0
sk=skeletonize(road); ys,xs=np.nonzero(sk)
L={'anosy':[(90,300),(150,288),(230,287),(300,295),(350,315),(366,345),(366,420),(364,500),(345,520),(290,535),(240,552),(215,550),(165,490),(120,430),(85,370),(80,330)],
   'mahamasina':[(390,555),(450,535),(520,522),(565,540),(575,600),(575,680),(560,712),(480,712),(400,705),(372,680),(372,610)]}
out={}
img=cv2.imread('masks.png')
for k,pts in L.items():
  sn=[]
  for (x,y) in pts:
    d=(xs-x)**2+(ys-y)**2; i=d.argmin(); sn.append((xs[i],ys[i])); 
  sn=np.array(sn,float)
  tck,u=splprep([np.r_[sn[:,0],sn[0,0]],np.r_[sn[:,1],sn[0,1]]],s=len(sn)*6,per=1)
  t=np.linspace(0,1,400,endpoint=False); cx,cy=splev(t,tck)
  # fraction of the smoothed loop on the road
  on=np.mean([road[int(round(b)),int(round(a))] for a,b in zip(cx,cy)])
  per=np.sum(np.hypot(np.diff(np.r_[cx,cx[0]]),np.diff(np.r_[cy,cy[0]])))
  print(k,'on road',round(on,3),'perimeter px',int(per))
  for a,b in zip(cx,cy): cv2.circle(img,(int(a),int(b)),2,(0,255,255),-1)
  # 18 control points, in mm (model coordinates)
  t2=np.linspace(0,1,22,endpoint=False); qx,qy=splev(t2,tck)
  out[k]=[[round(-100+a/10,3),round(30-b/10,3)] for a,b in zip(qx,qy)]
cv2.imwrite('loops.png',img[250:760,40:620]); json.dump(out,open('loops.json','w'))
