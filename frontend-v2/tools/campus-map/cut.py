# out/ の絵から、アプリに入れる画像と、建物ごとの位置の表を作る： python cut.py <frontend-v2/src/field>
import json,sys,os
from PIL import Image
import numpy as np
F=sys.argv[1]; V=json.load(open('view.json')); K=json.load(open('out/keys.json')); D=F+'/campusMapImages'; os.makedirs(D,exist_ok=True)
base=Image.open('out/base.png').convert('RGB'); lit=np.array(Image.open('out/lit.png').convert('RGB')); s=V['px']
base.save(D+'/base.webp',quality=80,method=6)
ids=np.array(Image.open('out/id.png').convert('RGB'))[:,:,0]; o={}
for i,k in enumerate(K):
    m=(ids==(i+1)*10).astype(np.float32); h,w=m.shape; a=m.reshape(h//2,2,w//2,2).mean((1,3))
    y,x=np.where(a>0); b=[max(x.min()-1,0),max(y.min()-1,0),min(x.max()+2,w//2),min(y.max()+2,h//2)]
    im=np.dstack([lit,(a*255).astype(np.uint8)])[b[1]:b[3],b[0]:b[2]]
    Image.fromarray(im).save(f'{D}/{k}.webp',quality=80,method=6); o[k]=[round(v/s,2) for v in(b[0],b[1],b[2]-b[0],b[3]-b[1])]
print(json.dumps(o)); json.dump(o,open('out/boxes.json','w'))
print({f:os.path.getsize(D+'/'+f)//1024 for f in sorted(os.listdir(D))},sum(os.path.getsize(D+'/'+f) for f in os.listdir(D))//1024,'KB')
