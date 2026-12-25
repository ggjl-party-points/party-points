/* Build a disabled candidate into a new directory; never change or publish the checkout. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {adapt}=require('./integrate.cjs');
function build(source,output){
  const root=fs.realpathSync(source);
  const dest=path.resolve(output);
  if(dest===root||dest.startsWith(root+path.sep)||fs.existsSync(dest))throw Error('Use a new directory outside the source checkout.');
  const read=name=>fs.readFileSync(path.join(root,name),'utf8');
  const transformed=adapt(read('app.js'),read('index.html'),read('ai-import.js'));
  const prefix='supabase-migration/candidate/';
  const paths=new Set(['index.html','app.js','ai-import.js',prefix+'provider-adapter.js',prefix+'provider-config.js']);
  for(const match of transformed.html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)){
    const f=match[1].split('?')[0];
    if(!/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.js$/.test(f)&&f!==prefix+'provider-adapter.js'&&f!==prefix+'provider-config.js')throw Error('Unexpected script reference.');
    paths.add(f);
  }
  for(const match of transformed.html.matchAll(/<(?:link|img)\b[^>]*\b(?:src|href)="([^"]+)"/g)){
    const f=match[1].split('?')[0];
    if(f.startsWith('data:')||f.startsWith('#'))continue;
    if(!/^[a-z0-9-]+\.css$/.test(f)&&f!=='assets/college-emblem.jpg')throw Error('Unexpected asset reference.');
    paths.add(f);
  }
  const replacement={'index.html':transformed.html,'app.js':transformed.app,'ai-import.js':transformed.ai};
  const input=new Map();
  for(const f of paths){
    if(Object.hasOwn(replacement,f)){input.set(f,replacement[f]);continue;}
    const file=f===prefix+'provider-config.js'?path.join(__dirname,'provider-config.example.js'):f===prefix+'provider-adapter.js'?path.join(__dirname,'provider-adapter.js'):path.join(root,f);
    input.set(f,fs.readFileSync(file));
  }
  fs.mkdirSync(dest,{recursive:false,mode:0o700});
  for(const [f,data] of input){
    const target=path.join(dest,f);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,data,{flag:'wx'});
  }
  return {files:input.size,enabled:false};
}
module.exports={build};
if(require.main===module){
  if(process.argv.length!==4){console.error('Usage: node prepare.cjs <source-checkout> <new-output-directory>');process.exit(1);}
  try{console.log(build(process.argv[2],process.argv[3]));}catch(e){console.error(e.message);process.exit(1);}
}
