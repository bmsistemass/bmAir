// Bundle CommonJS pequeno e determinístico: React + saída TypeScript do cliente.
// Sem dependência de executável nativo; funciona offline após npm ci.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url),modules=[],ids=new Map();
const production=(pkg,file)=>path.join(path.dirname(require.resolve(pkg+'/package.json')),'cjs',file);
const aliases={react:production('react','react.production.js'),'react/jsx-runtime':production('react','react-jsx-runtime.production.js'),'react-dom':production('react-dom','react-dom.production.js'),'react-dom/client':production('react-dom','react-dom-client.production.js'),scheduler:production('scheduler','scheduler.production.js')};
function add(file){file=path.resolve(file);if(ids.has(file))return ids.get(file);const id=modules.length;ids.set(file,id);modules.push('');let source=fs.readFileSync(file,'utf8');
 if(/\.tsx?$/.test(file))source=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 source=source.replaceAll('process.env.NODE_ENV','"production"').replace(/require\(["']([^"']+)["']\)/g,(_,name)=>{
  let target=aliases[name];if(!target){if(name.startsWith('.')){target=path.resolve(path.dirname(file),name);if(target.endsWith('.js')&&!fs.existsSync(target))target=target.slice(0,-3)+'.ts';if(!fs.existsSync(target)&&fs.existsSync(target+'x'))target+='x';}else target=createRequire(file).resolve(name)}
  return `__require(${add(target)})`;
 });modules[id]=`function(module,exports,__require){\n${source}\n}`;return id;
}
const entry=add('client/main.tsx');fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/app.js',`(()=>{const modules=[${modules.join(',\n')}],cache={};function __require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](m,m.exports,__require);return m.exports;}__require(${entry});})();`);
for(const name of ['index.html','style.css','cockpit.css'])fs.copyFileSync('client/'+name,'dist/'+name);
console.log(`Cliente gerado: ${modules.length} módulos, ${(fs.statSync('dist/app.js').size/1024).toFixed(0)} KiB.`);
