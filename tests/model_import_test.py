import importlib.util
import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
from PIL import Image
spec=importlib.util.spec_from_file_location('bmair_glb',Path(__file__).resolve().parents[1]/'scripts/import-passenger-glb.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

def fixture(path,patch=None):
    positions=struct.pack('<9f',0,0,0,.3,0,0,0,1,0)
    uv=struct.pack('<6f',0,0,1,0,0,1);ids=struct.pack('<3H',0,1,2)
    image=Image.new('RGBA',(2,2),(255,0,0,255));bio=io.BytesIO();image.save(bio,format='PNG');texture=bio.getvalue()
    data=positions+uv+ids+texture
    doc={'asset':{'version':'2.0'},'buffers':[{'byteLength':len(data)}],
      'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':36},{'buffer':0,'byteOffset':36,'byteLength':24},{'buffer':0,'byteOffset':60,'byteLength':6},{'buffer':0,'byteOffset':66,'byteLength':len(texture)}],
      'accessors':[{'bufferView':0,'componentType':5126,'count':3,'type':'VEC3'},{'bufferView':1,'componentType':5126,'count':3,'type':'VEC2'},{'bufferView':2,'componentType':5123,'count':3,'type':'SCALAR'}],
      'images':[{'bufferView':3,'mimeType':'image/png'}],'textures':[{'source':0}],
      'materials':[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'baseColorFactor':[.5,1,1,1]}}],
      'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],
      'nodes':[{'mesh':0,'translation':[1,0,0]}],'scenes':[{'nodes':[0]}],'scene':0}
    if patch:patch(doc)
    raw=json.dumps(doc).encode();raw+=b' '*((-len(raw))%4);data+=b'\x00'*((-len(data))%4)
    payload=struct.pack('<II',len(raw),0x4e4f534a)+raw+struct.pack('<II',len(data),0x004e4942)+data
    path.write_bytes(struct.pack('<4sII',b'glTF',2,len(payload)+12)+payload)

class ImportTests(unittest.TestCase):
    def test_conversion_transforms_texture_and_preserves_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'fixture.glb';fixture(path);original=path.read_bytes();out=Path(tmp)/'out'
            result=module.convert(path,out,[1,.4,0],1,'+Z','https://example.test/fixture','own test fixture')
            self.assertEqual(path.read_bytes(),original);self.assertEqual(result['triangles'],1)
            self.assertAlmostEqual(result['bounds'][0][0],-.3,places=5)
            self.assertAlmostEqual(result['bounds'][1][0],-.4,places=5)
            self.assertTrue((out/'seated-passenger.obj').read_text().startswith('A\n800\nOBJ\n'))
            self.assertEqual(Image.open(out/'passenger-atlas.png').getpixel((10,10)),(128,0,0,255))
            self.assertIn('CC0-1.0',(out/'LICENSE.txt').read_text())
            with self.assertRaisesRegex(ValueError,'não vazio'):module.convert(path,out,[1,.4,0],1,'+Z','https://example.test','fixture')
    def test_rigs_and_external_buffers_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'fixture.glb'
            fixture(path,lambda d:d.update({'skins':[{}]}))
            with self.assertRaisesRegex(ValueError,'rig/skin'):module.GLB(path)
            fixture(path,lambda d:d['buffers'][0].update({'uri':'other.bin'}))
            with self.assertRaisesRegex(ValueError,'embutidos'):module.GLB(path)
    def test_truncated_and_bad_indices_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'fixture.glb';fixture(path);path.write_bytes(path.read_bytes()[:-10])
            with self.assertRaisesRegex(ValueError,'GLB 2'):module.GLB(path)
            fixture(path,lambda d:d['accessors'][2].update({'count':10000}))
            with self.assertRaisesRegex(ValueError,'fora do buffer'):list(module.GLB(path).primitives())
if __name__=='__main__':unittest.main(verbosity=2)
