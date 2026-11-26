#!/usr/bin/env python3
"""Optional OBJ8 geometry inspection, NOT a screenshot or simulator validation. Requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw
import math
root=Path(__file__).resolve().parents[1]
rows=(root/'plugin/assets/seated-passenger.obj').read_text().splitlines()
vs=[list(map(float,l.split()[1:])) for l in rows if l.startswith('VT ')]
ids=[]
for l in rows:
    if l.startswith(('IDX ','IDX10 ')): ids.extend(map(int,l.split()[1:]))
colors=[(199,139,100),(35,111,143),(35,47,65),(39,29,24),(18,24,32),(237,239,223),(87,60,46),(240,158,55)]
image=Image.new('RGB',(1100,700),(13,28,40));draw=ImageDraw.Draw(image)
draw.text((32,24),'BM Air / MODELO PROPRIO OBJ8 - PREVIA FORA DO X-PLANE',fill=(220,235,240))
draw.text((32,49),'Pessoa sentada. Posicao na cabine, janelas e movimento ainda exigem teste no simulador.',fill=(155,180,193))
for origin,angle in [((285,385),-.65),((810,385),1.15)]:
    def project(v):
        x,y,z=v[:3];c,s=math.cos(angle),math.sin(angle)
        return (origin[0]+(x*c+z*s)*330, origin[1]-(y+.24*(z*c-x*s))*330)
    faces=[]
    for i in range(0,len(ids),3):
        face=[vs[ids[i+j]] for j in range(3)]
        depth=sum(v[2]*math.cos(angle)-v[0]*math.sin(angle) for v in face)/3
        faces.append((depth,face))
    for _,face in sorted(faces,key=lambda f:f[0],reverse=True):
        color=colors[min(7,int(face[0][6]*8))]
        n=face[0][3:6];shade=.55+.45*max(0,n[0]*.3+n[1]*.7-n[2]*.6)
        draw.polygon([project(v) for v in face],fill=tuple(int(c*shade) for c in color))
draw.text((32,650),'Geometria e paleta originais / CC0-1.0 / Nenhum recurso do Cessna foi incluido.',fill=(155,180,193))
image.save(root/'plugin/assets/passenger-preview.png')
print('Preview rendered from own OBJ8; no simulator was used.')
