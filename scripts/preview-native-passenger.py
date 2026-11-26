#!/usr/bin/env python3
"""Render installed C172 art locally for inspection; never bundle the aircraft assets.
Requires Pillow. This is a CPU OBJ8 preview, not an X-Plane screenshot.
"""
import argparse
from array import array
import json
import math
import runpy
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]


def render(sim_root, output, object_path=None, origin=None, label=None, single=False):
    object_path = object_path or sim_root / 'Aircraft/Laminar Research/Cessna 172 SP/objects/pilot/pilot.obj'
    source = object_path.parent
    lines = [' '.join(line.split()) for line in object_path.read_text().splitlines()]
    vertices, indices = runpy.run_path(str(ROOT / 'scripts/obj8-rest-pose.py'))['rest_geometry'](lines)
    texture_name = next(line.split(maxsplit=1)[1] for line in lines if line.startswith('TEXTURE '))
    texture_path = source / Path(texture_name).with_suffix('.dds')
    if not texture_path.exists():
        texture_path = source / texture_name
    texture = Image.open(texture_path).convert('RGBA')
    texels = texture.load()
    image = Image.new('RGB', (500 if single else 1000, 740), (21, 29, 39))
    draw = ImageDraw.Draw(image)
    draw.text((32, 22), 'BM Air / '+(label or 'PERSONAGEM NATIVO'), fill=(235, 239, 244))
    draw.text((32, 46), 'Previa fora do X-Plane / pose neutra', fill=(169, 183, 200))
    pixels = image.load()
    depths = array('f', [float('inf')]) * (image.width * image.height)
    pivot = dict(zip(['x', 'y', 'z'], origin)) if origin else json.loads((ROOT / 'plugin/profiles/c172-sp-1244.json').read_text())['nativePassengerModel']['originMeters']
    views = [((250, 460), -.65)] if single else [((270, 460), -.65), ((735, 460), 1.05)]
    for origin, angle in views:
        c, s = math.cos(angle), math.sin(angle)
        projected = []
        for v in vertices:
            x, y, z = (v[i] - pivot[k] for i, k in enumerate(['x', 'y', 'z']))
            projected.append((origin[0] + (x*c+z*s)*360, origin[1] - (y+.16*(z*c-x*s))*360, z*c-x*s))
        for start in range(0, len(indices), 3):
            ids = indices[start:start+3]
            p, q, r = [projected[i] for i in ids]
            a, b, v = [vertices[i] for i in ids]
            denom = (q[1]-r[1])*(p[0]-r[0])+(r[0]-q[0])*(p[1]-r[1])
            if abs(denom) < 1e-7:
                continue
            left = max(0, math.floor(min(p[0], q[0], r[0])))
            right = min(image.width-1, math.ceil(max(p[0], q[0], r[0])))
            top = max(80, math.floor(min(p[1], q[1], r[1])))
            bottom = min(679, math.ceil(max(p[1], q[1], r[1])))
            for y in range(top, bottom+1):
                for x in range(left, right+1):
                    w0 = ((q[1]-r[1])*(x+.5-r[0])+(r[0]-q[0])*(y+.5-r[1]))/denom
                    w1 = ((r[1]-p[1])*(x+.5-r[0])+(p[0]-r[0])*(y+.5-r[1]))/denom
                    w2 = 1-w0-w1
                    if min(w0, w1, w2) < -1e-5:
                        continue
                    z = w0*p[2]+w1*q[2]+w2*r[2]
                    offset = y*image.width+x
                    if z >= depths[offset]:
                        continue
                    u, t = (sum(w*vertex[k] for w, vertex in [(w0, a), (w1, b), (w2, v)]) for k in [6, 7])
                    color = texels[round((u % 1)*(texture.width-1)), round((1-t % 1)*(texture.height-1))]
                    if color[3] < 128:
                        continue
                    nx, ny, nz = (sum(w*vertex[k] for w, vertex in [(w0, a), (w1, b), (w2, v)]) for k in [3, 4, 5])
                    shade = .55+.45*max(0, min(1, -.2*nx+.6*ny-.77*nz))
                    pixels[x, y] = tuple(round(value*shade) for value in color[:3])
                    depths[offset] = z
    draw.text((32, 691), 'Encaixe precisa de conferencia no simulador.', fill=(169, 183, 200))
    draw.text((32, 713), 'Modelo lido da sua instalacao do X-Plane.', fill=(169, 183, 200))
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)
    print(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--xplane-root', type=Path)
    parser.add_argument('--out', type=Path, default=Path('/tmp/bm-native-passenger-preview.png'))
    parser.add_argument('--object', type=Path)
    parser.add_argument('--origin', type=float, nargs=3)
    parser.add_argument('--catalog', action='store_true')
    args = parser.parse_args()
    sim_root = args.xplane_root or Path(json.loads((ROOT / 'docs/inspection.json').read_text())['installation'])
    if args.catalog:
        profile = json.loads((ROOT / 'plugin/profiles/c172-sp-1244.json').read_text())
        images = []
        labels = ['JAQUETA ESCURA', 'ROUPA VERDE', 'JAQUETA COM EMBLEMAS']
        for spec, label in zip(profile['nativePassengerAppearances'], labels):
            path = args.out.with_name(args.out.stem+'-'+spec['id']+'.png')
            render(sim_root, path, sim_root/spec['path'], [spec['originMeters'][k] for k in ['x', 'y', 'z']], label, True)
            with Image.open(path) as im:
                images.append(im.copy())
        combined = Image.new('RGB', (sum(im.width for im in images), 740))
        x = 0
        for im in images:
            combined.paste(im, (x, 0)); x += im.width
        combined.save(args.out)
        print(args.out)
    else:
        render(sim_root, args.out, args.object, args.origin)
