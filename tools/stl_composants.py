import numpy as np, scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
v=np.load('/tmp/stlv.npy').astype(np.float64)
T=len(v)
P=np.round(v.reshape(-1,3)*1000).astype(np.int64)
key=P[:,0]*4_000_000_000+P[:,1]*20000+P[:,2]
u,inv=np.unique(key,return_inverse=True)
inv=inv.reshape(T,3)
rows=np.repeat(np.arange(T),3); cols=inv.reshape(-1)
M=sp.csr_matrix((np.ones(len(rows)),(rows,cols)),shape=(T,len(u)))
A=M@M.T
n,lab=connected_components(A,directed=False)
print('components',n)
np.save('lab.npy',lab)
z=v[:,:,2]; x=v[:,:,0]; y=v[:,:,1]
import collections
zmin=np.full(n,1e9);zmax=np.full(n,-1e9);xmin=np.full(n,1e9);xmax=np.full(n,-1e9);ymin=np.full(n,1e9);ymax=np.full(n,-1e9)
np.minimum.at(zmin,lab,z.min(1));np.maximum.at(zmax,lab,z.max(1))
np.minimum.at(xmin,lab,x.min(1));np.maximum.at(xmax,lab,x.max(1));np.minimum.at(ymin,lab,y.min(1));np.maximum.at(ymax,lab,y.max(1))
cnt=np.bincount(lab,minlength=n)
np.savez('comp.npz',zmin=zmin,zmax=zmax,xmin=xmin,xmax=xmax,ymin=ymin,ymax=ymax,cnt=cnt)
ext=np.maximum(xmax-xmin,ymax-ymin)
for name,mask in [('base',zmin<0.5),('flat<5.8',(zmin>=0.5)&(zmax<5.8)),('tall',(zmin>=0.5)&(zmax>=5.8))]:
  print(name,mask.sum(),'tris',cnt[mask].sum())
m=(zmin>=0.5)
print('zmin pct',np.percentile(zmin[m],[1,25,50,75,99]))
print('zmax pct',np.percentile(zmax[m],[1,25,50,75,99]))
print('ext pct',np.percentile(ext[m],[1,25,50,75,99]))
print('big comps', sorted(zip(cnt,zmin.round(2),zmax.round(2),ext.round(1)))[-8:])
