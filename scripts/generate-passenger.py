#!/usr/bin/env python3
"""Original seated low-poly person, X-Plane OBJ8 (not Wavefront), CC0-1.0."""
from pathlib import Path
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'plugin/assets'
OUT.mkdir(parents=True, exist_ok=True)
colors = [(199, 139, 100), (35, 111, 143), (35, 47, 65), (39, 29, 24), (18, 24, 32), (237, 239, 223), (87, 60, 46), (240, 158, 55)]
vertices = []
indices = []

def triangle(a, b, c, color):
    u = [b[i]-a[i] for i in range(3)]
    v = [c[i]-a[i] for i in range(3)]
    normal = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
    length = math.sqrt(sum(x*x for x in normal))
    if length < 1e-10:
        return
    normal = [n/length for n in normal]
    for point in (a, b, c):
        indices.append(len(vertices))
        vertices.append((*point, *normal, (color+.5)/len(colors), .5))

def box(center, size, color):
    x,y,z = center
    a,b,c = [v/2 for v in size]
    p=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
       (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
    for face in [(0,3,2,1),(4,5,6,7),(0,4,7,3),(1,2,6,5),(0,1,5,4),(3,7,6,2)]:
        triangle(p[face[0]],p[face[1]],p[face[2]],color)
        triangle(p[face[0]],p[face[2]],p[face[3]],color)

def ellipsoid(center, radii, color, rings=6, sides=10):
    def p(i,j):
        theta=math.pi*i/rings
        phi=2*math.pi*j/sides
        return (center[0]+radii[0]*math.sin(theta)*math.cos(phi),
                center[1]+radii[1]*math.cos(theta),
                center[2]+radii[2]*math.sin(theta)*math.sin(phi))
    for i in range(rings):
        for j in range(sides):
            triangle(p(i,j),p(i,j+1),p(i+1,j+1),color)
            triangle(p(i,j),p(i+1,j+1),p(i+1,j),color)

# Hip at origin, facing -Z, upright torso; bent legs and resting arms.
box((0,.015,.015),(.31,.15,.23),2)
box((0,.275,.015),(.34,.38,.21),1)
box((0,.485,.01),(.09,.09,.09),0)
ellipsoid((0,.615,.005),(.105,.135,.10),0)
ellipsoid((0,.69,.025),(.108,.065,.093),3)
box((0,.612,-.098),(.042,.045,.037),0) # nose
for x in [-.043,.043]:
    box((x,.647,-.09),(.018,.016,.018),4)
for side in [-1,1]:
    x=side*.095
    box((x,-.01,-.16),(.135,.14,.34),2)   # thighs to knees
    box((x,-.185,-.31),(.115,.28,.12),2)  # lower legs
    box((x,-.345,-.37),(.125,.075,.25),4) # shoes, on cabin floor
    box((side*.21,.30,.01),(.095,.28,.10),1)
    box((side*.21,.155,-.095),(.075,.085,.23),0)
    ellipsoid((side*.21,.14,-.21),(.048,.035,.06),0,4,8)

lines=['A','800','OBJ','','# BM Air original CC0 seated passenger; meters, facing -Z',
       'TEXTURE passenger-palette.png',f'POINT_COUNTS {len(vertices)} 0 0 {len(indices)}']
lines += ['VT '+' '.join(f'{v:.7f}' for v in row) for row in vertices]
for i in range(0,len(indices),10):
    batch=indices[i:i+10]
    if len(batch)==10: lines.append('IDX10 '+' '.join(map(str,batch)))
    else: lines.extend('IDX '+str(index) for index in batch)
lines += ['ATTR_no_cull','ATTR_shiny_rat 0.05',f'TRIS 0 {len(indices)}','']
(OUT/'seated-passenger.obj').write_text('\n'.join(lines))
# Own 8-color PNG palette. No outside image or character resource.
def chunk(kind,payload):
    return struct.pack('!I',len(payload))+kind+payload+struct.pack('!I',zlib.crc32(kind+payload)&0xffffffff)
pixels=bytes([0])+bytes(v for color in colors for v in color)
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!IIBBBBB',8,1,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(pixels))+chunk(b'IEND',b'')
(OUT/'passenger-palette.png').write_bytes(png)
print(f'OBJ8: {len(vertices)} vertices, {len(indices)//3} triangles. Own seated person, CC0.')
