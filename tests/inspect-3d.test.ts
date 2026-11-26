import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check3D } from '../scripts/check-3d.js';
import { inspect3D } from '../server/inspect-3d.js';
import { Store } from '../server/store.js';
import { PassengerPlugin } from '../server/passenger-plugin.js';
function fixture() { const root=mkdtempSync(join(tmpdir(),'bm-inspect-'));writeFileSync(join(root,'X-Plane-x86_64'),'fixture only');return root; }
test('diagnóstico distingue falta de plugin de embarque/ativação no aplicativo',()=>{
 const root=fixture();try{const r=inspect3D(root);assert.equal(r.code,'plugin_missing');assert.match(r.message,/não instalado/);assert.equal(r.loadedInLog,false);assert.equal(inspect3D(join(root,'unknown')).code,'installation_unknown');}finally{rmSync(root,{recursive:true})}
});
test('diagnóstico recusa fontes como binário e detecta pacote sem textura',()=>{
 const root=fixture();try{
  const dir=join(root,'Resources/plugins/BMAirPassengers');mkdirSync(join(dir,'lin_x64'),{recursive:true});const binary=join(dir,'lin_x64/BMAirPassengers.xpl');writeFileSync(binary,'source, not ELF');
  assert.equal(inspect3D(root).code,'binary_invalid');
  // Only an ELF-header fixture; this is not an executable plugin or ABI proof.
  const h=Buffer.alloc(20);Buffer.from([127,69,76,70,2,1]).copy(h);h.writeUInt16LE(3,16);h.writeUInt16LE(62,18);writeFileSync(binary,h);
  assert.equal(inspect3D(root).code,'assets_missing');
  mkdirSync(join(dir,'assets'));writeFileSync(join(dir,'assets/seated-passenger.obj'),'A\n800\nOBJ\nTEXTURE person.png\n');
  assert.equal(inspect3D(root).code,'assets_missing');writeFileSync(join(dir,'assets/person.png'),readFileSync('plugin/assets/passenger-palette.png'));
  assert.equal(inspect3D(root).code,'installed');assert.equal(inspect3D(root).loadedInLog,false);
  writeFileSync(join(root,'Log.txt'),'Loaded: /fixture/BMAirPassengers/lin_x64/BMAirPassengers.xpl\n[BM Air] estado=loading\n');
  assert.equal(inspect3D(root).loadedInLog,true);assert.equal(inspect3D(root).log.length,2);
 }finally{rmSync(root,{recursive:true})}
});
test('canal encerrado ignora pacote atrasado sem acessar banco já fechado',()=>{
 const store=new Store(':memory:'),plugin=new PassengerPlugin(store,false);plugin.close();store.close();
 assert.equal(plugin.handle(Buffer.from('HELLO 1 invalid'),'127.0.0.1'),null);
});
test('recusa em XPluginStart falha no diagnóstico; última tentativa prevalece',()=>{
 const root=fixture();try{
  const dir=join(root,'Resources/plugins/BMAirPassengers');mkdirSync(join(dir,'lin_x64'),{recursive:true});mkdirSync(join(dir,'assets'));
  const header=Buffer.alloc(20);Buffer.from([127,69,76,70,2,1]).copy(header);header.writeUInt16LE(3,16);header.writeUInt16LE(62,18);
  writeFileSync(join(dir,'lin_x64/BMAirPassengers.xpl'),header);
  writeFileSync(join(dir,'assets/seated-passenger.obj'),'A\n800\nOBJ\nTEXTURE person.png\n');
  writeFileSync(join(dir,'assets/person.png'),readFileSync('plugin/assets/passenger-palette.png'));
  const loaded=`Loaded: ${dir}/lin_x64/BMAirPassengers.xpl (local.bmair.passengers.v1).\n`;
  const failed=`[BM Air] iniciando; XPlane=12441 SDK=440\n[BM Air] ERRO: requer XPlane 12.4.4 e SDK runtime 4.4\nFailed: ${dir}/lin_x64/BMAirPassengers.xpl. (The plugin refused to start by returning 0 from XPluginStart.)\n`;
  writeFileSync(join(root,'Log.txt'),failed);
  let result=inspect3D(root);assert.equal(result.code,'load_error');assert.equal(result.loadedInLog,false);assert.match(result.message,/requer XPlane 12\.4\.4/);assert.equal(result.loaderErrors.length,1);
  assert.equal(check3D(root).code,'load_error');
  writeFileSync(join(root,'Log.txt'),loaded+failed);assert.equal(inspect3D(root).code,'load_error');assert.equal(inspect3D(root).loadedInLog,false);
  writeFileSync(join(root,'Log.txt'),failed+loaded);assert.equal(inspect3D(root).code,'installed');assert.equal(inspect3D(root).loadedInLog,true);
  writeFileSync(join(root,'Log.txt'),'Failed: /plugins/Unrelated/lin.xpl (refused to start)\n');assert.equal(inspect3D(root).code,'installed');
  writeFileSync(join(root,'Log.txt'),`Failed: ${dir}/lin_x64/BMAirPassengers.xpl. (refused to start)\n`);assert.equal(inspect3D(root).code,'load_error');
 }finally{rmSync(root,{recursive:true})}
});
test('diagnóstico mostra dlerror sem nome do plugin e associa biblioteca ao ELF instalado',()=>{
 const root=fixture();try{
  const dir=join(root,'Resources/plugins/BMAirPassengers');mkdirSync(join(dir,'lin_x64'),{recursive:true});mkdirSync(join(dir,'assets'));
  // A real ELF fixture for DT_NEEDED inspection only; never loaded or executed.
  writeFileSync(join(dir,'lin_x64/BMAirPassengers.xpl'),readFileSync('/bin/true'));
  writeFileSync(join(dir,'assets/seated-passenger.obj'),'A\n800\nOBJ\nTEXTURE person.png\n');
  writeFileSync(join(dir,'assets/person.png'),readFileSync('plugin/assets/passenger-palette.png'));
  const dependency=inspect3D(root).dependencies.find(d=>d==='libc.so.6');assert.ok(dependency);
  const error=`dlerror:${dependency}: cannot open shared object file: No such file or directory`;
  writeFileSync(join(root,'Log.txt'),`Loaded: /plugins/Other/lin.xpl\n${error}\n`);
  let result=inspect3D(root);assert.equal(result.code,'load_error');assert.deepEqual(result.loaderErrors,[error]);assert.ok(result.log.includes(error));assert.match(result.message,/dependência ausente/);
  writeFileSync(join(root,'Log.txt'),'dlerror:unrelated.so.99: cannot open shared object file: No such file or directory\n');
  result=inspect3D(root);assert.equal(result.code,'installed');assert.equal(result.loaderErrors.length,1);
  writeFileSync(join(root,'Log.txt'),`${error}\nLoaded: /plugins/BMAirPassengers/lin_x64/BMAirPassengers.xpl\n`);
  assert.equal(inspect3D(root).code,'installed');assert.equal(inspect3D(root).loadedInLog,true);
 }finally{rmSync(root,{recursive:true})}
});
test('recurso ativado informa plugin ausente sem fingir confirmação visual',()=>{
 const root=fixture(),before=process.env.BM_XPLANE_ROOT,store=new Store(':memory:');
 try{
  process.env.BM_XPLANE_ROOT=root;store.setVisualConfig({enabled:true,limit:1});
  const plugin=new PassengerPlugin(store,true),view=plugin.view(null);
  assert.equal(view.status,'error');assert.match(view.message,/Plugin 3D não instalado/);assert.deepEqual(view.renderedSeats,[]);
  plugin.close();
 }finally{store.close();if(before===undefined)delete process.env.BM_XPLANE_ROOT;else process.env.BM_XPLANE_ROOT=before;rmSync(root,{recursive:true})}
});
