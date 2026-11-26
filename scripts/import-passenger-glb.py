#!/usr/bin/env python3
"""Static, already-seated glTF 2 GLB -> X-Plane OBJ8. No source scripts execute.
Requires Pillow for texture atlas. Does not pose rigs, decode Draco or alter X-Plane.
"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import struct
from urllib.parse import urlparse

IDENTITY = [[float(r == c) for c in range(4)] for r in range(4)]
COMPONENTS = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def multiply(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]

def matrix(node):
    if 'matrix' in node:
        values=node['matrix']
        if len(values)!=16: raise ValueError('Matriz glTF inválida.')
        return [[float(values[c*4+r]) for c in range(4)] for r in range(4)]
    x,y,z,w=node.get('rotation',[0,0,0,1])
    if abs(x*x+y*y+z*z+w*w-1)>0.01: raise ValueError('Quaternion glTF inválido.')
    scale=node.get('scale',[1,1,1]);translation=node.get('translation',[0,0,0])
    rotation=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
              [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
              [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
    out=[row[:] for row in IDENTITY]
    for r in range(3):
        for c in range(3): out[r][c]=rotation[r][c]*scale[c]
        out[r][3]=translation[r]
    return out

def point(m, p):
    return [sum(m[r][c]*p[c] for c in range(3))+m[r][3] for r in range(3)]

def normal(a,b,c):
    u=[b[i]-a[i] for i in range(3)];v=[c[i]-a[i] for i in range(3)]
    n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    length=math.sqrt(sum(x*x for x in n))
    return [x/length for x in n] if length>1e-12 else [0,1,0]

class GLB:
    def __init__(self,path):
        raw=Path(path).read_bytes()
        if len(raw)>128*1024*1024: raise ValueError('GLB acima do limite de 128 MiB.')
        if len(raw)<20 or struct.unpack_from('<4sII',raw)!=(b'glTF',2,len(raw)): raise ValueError('O arquivo não é GLB 2 válido.')
        self.bin=b'';self.doc=None;offset=12
        while offset<len(raw):
            if offset+8>len(raw): raise ValueError('Cabeçalho de chunk truncado.')
            length,kind=struct.unpack_from('<II',raw,offset);offset+=8
            data=raw[offset:offset+length]
            if len(data)!=length: raise ValueError('Chunk GLB truncado.')
            if kind==0x4e4f534a:
                if self.doc is not None: raise ValueError('Mais de um chunk JSON.')
                self.doc=json.loads(data.decode('utf8').rstrip(' \x00'))
            elif kind==0x004e4942: self.bin=data
            offset+=length
        if not self.doc or str(self.doc.get('asset',{}).get('version'))!='2.0': raise ValueError('glTF 2 exigido.')
        if self.doc.get('skins'): raise ValueError('Modelo com rig/skin: exporte uma malha já sentada com deformações aplicadas.')
        if any(b.get('uri') for b in self.doc.get('buffers',[])): raise ValueError('Somente buffers embutidos no GLB são aceitos.')
        if any(x in self.doc.get('extensionsRequired',[]) for x in ['KHR_draco_mesh_compression','EXT_meshopt_compression']): raise ValueError('Descomprima a geometria antes de converter.')
        self.raw=raw
    def view(self,index):
        v=self.doc['bufferViews'][index]
        if v.get('buffer',0)!=0: raise ValueError('Buffer externo não suportado.')
        start=v.get('byteOffset',0);end=start+v['byteLength']
        if start<0 or end>len(self.bin): raise ValueError('BufferView fora do GLB.')
        return self.bin[start:end],v
    def accessor(self,index):
        a=self.doc['accessors'][index]
        if 'sparse' in a or a.get('normalized'): raise ValueError('Accessor sparse/normalizado não suportado; reexporte em floats.')
        count=a['count'];width=WIDTHS[a['type']];fmt,size=COMPONENTS[a['componentType']]
        if not 0<=count<=2_000_000: raise ValueError('Accessor acima do limite.')
        data,v=self.view(a['bufferView']);start=a.get('byteOffset',0);stride=v.get('byteStride',size*width)
        if start<0 or stride<size*width or (count and start+(count-1)*stride+size*width>len(data)): raise ValueError('Accessor fora do buffer.')
        return [struct.unpack_from('<'+fmt*width,data,start+i*stride) for i in range(count)]
    def primitives(self):
        nodes=self.doc.get('nodes',[]);seen=set()
        def visit(index,parent,depth):
            if depth>100 or index in seen: raise ValueError('Hierarquia glTF repetida/cíclica.')
            seen.add(index);node=nodes[index]
            if 'skin' in node: raise ValueError('Aplique a pose antes de exportar.')
            world=multiply(parent,matrix(node))
            if 'mesh' in node:
                for p in self.doc['meshes'][node['mesh']]['primitives']:
                    if p.get('mode',4)!=4: raise ValueError('A malha deve estar triangulada.')
                    if p.get('targets'): raise ValueError('Aplique os morph targets antes de exportar.')
                    if p.get('extensions'): raise ValueError('Extensões de geometria não suportadas; reexporte GLB simples.')
                    positions=self.accessor(p['attributes']['POSITION'])
                    uv=self.accessor(p['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in p['attributes'] else [(0.5,0.5)]*len(positions)
                    if len(uv)!=len(positions) or any(len(v)!=3 for v in positions): raise ValueError('Atributos de malha incompatíveis.')
                    ids=[v[0] for v in self.accessor(p['indices'])] if 'indices' in p else list(range(len(positions)))
                    if len(ids)%3 or len(ids)>750000 or any(not isinstance(i,int) or i<0 or i>=len(positions) for i in ids): raise ValueError('Índices de triângulo inválidos ou excessivos.')
                    det = world[0][0]*(world[1][1]*world[2][2]-world[1][2]*world[2][1])-world[0][1]*(world[1][0]*world[2][2]-world[1][2]*world[2][0])+world[0][2]*(world[1][0]*world[2][1]-world[1][1]*world[2][0])
                    yield {'positions':[point(world,v) for v in positions],'uv':uv,'indices':ids,'material':p.get('material',-1),'flip':det<0}
            for child in node.get('children',[]): yield from visit(child,world,depth+1)
        scenes=self.doc.get('scenes',[])
        if scenes: roots=scenes[self.doc.get('scene',0)].get('nodes',[])
        else:
            children={c for n in nodes for c in n.get('children',[])}
            roots=[i for i in range(len(nodes)) if i not in children]
        for index in roots: yield from visit(index,IDENTITY,0)

def convert(path,out,hip,scale,facing,source,author):
    from PIL import Image
    glb=GLB(path);parts=list(glb.primitives())
    if not parts: raise ValueError('GLB sem triângulos na cena ativa.')
    if sum(len(p['indices']) for p in parts)>750000: raise ValueError('Limite total: 250 mil triângulos.')
    materials=sorted({p['material'] for p in parts});columns=1
    while columns*columns<len(materials): columns*=2
    if columns>8: raise ValueError('Mais de 64 materiais; reduza a malha.')
    tile=256;side=columns*tile;atlas=Image.new('RGBA',(side,side),(0,0,0,0))
    for slot,material in enumerate(materials):
        m=glb.doc.get('materials',[])[material] if material>=0 else {}
        pbr=m.get('pbrMetallicRoughness',{});factor=pbr.get('baseColorFactor',[1,1,1,1])
        if len(factor)!=4 or any(not math.isfinite(v) or v<0 or v>1 for v in factor): raise ValueError('Cor de material inválida.')
        image=Image.new('RGBA',(1,1),(255,255,255,255))
        texture=pbr.get('baseColorTexture')
        if texture:
            if texture.get('texCoord',0)!=0 or texture.get('extensions'): raise ValueError('Use TEXCOORD_0 e aplique transformações de textura antes de exportar.')
            tex=glb.doc['textures'][texture['index']]
            im=glb.doc['images'][tex['source']]
            if 'bufferView' not in im: raise ValueError('Texturas devem estar embutidas no GLB.')
            image=Image.open(io.BytesIO(glb.view(im['bufferView'])[0])).convert('RGBA')
        image=image.resize((tile-4,tile-4),Image.Resampling.LANCZOS)
        image=Image.merge('RGBA',[image.getchannel(i).point(lambda v,f=factor[i]:round(v*f)) for i in range(4)])
        if m.get('alphaMode','OPAQUE')=='OPAQUE': image.putalpha(255)
        x=(slot%columns)*tile+2;y=(slot//columns)*tile+2;atlas.paste(image,(x,y))
        # A small duplicated border avoids sampling another material at UV edges.
        atlas.paste(image.crop((0,0,1,tile-4)).resize((2,tile-4)),(x-2,y))
        atlas.paste(image.crop((tile-5,0,tile-4,tile-4)).resize((2,tile-4)),(x+tile-4,y))
        atlas.paste(image.crop((0,0,tile-4,1)).resize((tile-4,2)),(x,y-2))
        atlas.paste(image.crop((0,tile-5,tile-4,tile-4)).resize((tile-4,2)),(x,y+tile-4))
    vertices=[]
    sign=-1 if facing=='+Z' else 1
    for p in parts:
        slot=materials.index(p['material']);positions=[]
        for original in p['positions']:
            v=[(original[i]-hip[i])*scale for i in range(3)]
            v=[v[0]*sign,v[1],v[2]*sign]
            if not all(math.isfinite(n) for n in v): raise ValueError('Coordenada não finita.')
            positions.append(v)
        for i in range(0,len(p['indices']),3):
            triangle=p['indices'][i:i+3]
            if p['flip']: triangle=[triangle[0],triangle[2],triangle[1]]
            n=normal(*(positions[index] for index in triangle))
            for index in triangle:
                u,v=p['uv'][index]
                if not math.isfinite(u) or not math.isfinite(v): raise ValueError('UV não finita.')
                if u<-.001 or v<-.001 or u>1.001 or v>1.001: raise ValueError('UV repetida fora de 0..1: faça bake antes de converter.')
                u=min(1,max(0,u));v=min(1,max(0,v))
                atlas_u=((slot%columns)*tile+2+u*(tile-4))/side
                atlas_v=1-((slot//columns)*tile+2+v*(tile-4))/side
                vertices.append((*positions[index],*n,atlas_u,atlas_v))
    bounds=[[min(v[i] for v in vertices),max(v[i] for v in vertices)] for i in range(3)]
    height=bounds[1][1]-bounds[1][0];width=bounds[0][1]-bounds[0][0]
    if not .6<=height<=1.6 or width>1: raise ValueError('Escala não compatível com uma pessoa sentada; confira metros, hip e scale.')
    out=Path(out)
    if out.exists() and any(out.iterdir()): raise ValueError('Destino não vazio: escolha outra pasta para preservar o modelo atual.')
    out.mkdir(parents=True,exist_ok=True)
    atlas.save(out/'passenger-atlas.png')
    lines=['A','800','OBJ','','# Imported static seated character; provenance in source.json','TEXTURE passenger-atlas.png',f'POINT_COUNTS {len(vertices)} 0 0 {len(vertices)}']
    lines+=['VT '+' '.join(f'{n:.7f}' for n in v) for v in vertices]
    for start in range(0,len(vertices),10):
        batch=list(range(start,min(start+10,len(vertices))))
        if len(batch)==10: lines.append('IDX10 '+' '.join(map(str,batch)))
        else: lines.extend('IDX '+str(i) for i in batch)
    lines+=['ATTR_no_cull','ATTR_shiny_rat 0.05',f'TRIS 0 {len(vertices)}','']
    (out/'seated-passenger.obj').write_text('\n'.join(lines))
    metadata={'source':source,'author':author,'license':'CC0-1.0 (declared by importing user, verify source)','inputSha256':hashlib.sha256(glb.raw).hexdigest(),'hip':hip,'scale':scale,'facing':facing,'bounds':bounds,'triangles':len(vertices)//3,'warnings':['Largura acima de 55 cm: confira braços e cabine antes de usar.'] if width>.55 else [],'visualValidation':'pending-in-X-Plane','limitations':'Static pose only. Diffuse atlas, flat normals; PBR, animations and skinning not preserved.'}
    (out/'source.json').write_text(json.dumps(metadata,indent=2)+'\n')
    (out/'LICENSE.txt').write_text('Imported character\nAuthor: '+author+'\nSource: '+source+'\nLicense declaration: CC0-1.0\nhttps://creativecommons.org/publicdomain/zero/1.0/\nVerify the original asset license before redistribution.\n')
    return metadata

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',type=Path);parser.add_argument('--inspect',action='store_true')
    parser.add_argument('--out',type=Path);parser.add_argument('--hip',nargs=3,type=float)
    parser.add_argument('--scale',type=float,default=1);parser.add_argument('--facing',choices=['+Z','-Z'],default='+Z')
    parser.add_argument('--already-seated',action='store_true');parser.add_argument('--license-cc0',action='store_true')
    parser.add_argument('--source-url');parser.add_argument('--author')
    args=parser.parse_args()
    if args.inspect:
        glb=GLB(args.input);parts=list(glb.primitives());vs=[v for p in parts for v in p['positions']]
        if not vs: raise ValueError('Sem geometria.')
        print(json.dumps({'triangles':sum(len(p['indices'])//3 for p in parts),'bounds':[[min(v[i] for v in vs),max(v[i] for v in vs)] for i in range(3)]},indent=2));return
    if not (args.already_seated and args.license_cc0 and args.out and args.hip and args.author and args.source_url and urlparse(args.source_url).scheme=='https'):
        parser.error('Exige --already-seated --license-cc0 --out --hip X Y Z --source-url HTTPS --author.')
    if not math.isfinite(args.scale) or args.scale<=0 or any(not math.isfinite(v) for v in args.hip): parser.error('Hip/scale inválidos.')
    print(json.dumps(convert(args.input,args.out,args.hip,args.scale,args.facing,args.source_url,args.author),indent=2))
if __name__=='__main__':
    try: main()
    except (ValueError,KeyError,IndexError,TypeError,OSError,struct.error) as e: raise SystemExit('Importação recusada: '+str(e))
