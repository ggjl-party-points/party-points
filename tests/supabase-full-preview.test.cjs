// Isolated DOM harness: exercises real page handlers without a user's browser or cloud credentials.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function harness(options={}){
 const ids=new Map(),all=[];
 function matches(el,selector){
  selector=selector.trim().split(/\s+/).pop();const attr=selector.match(/\[([^\]=]+)(?:=["']?([^\]"']+)["']?)?\]/);
  if(attr&&(!(attr[1] in el.attrs)||(attr[2]!=null&&el.attrs[attr[1]]!==attr[2])))return false;
  const cls=selector.match(/\.([\w-]+)/);if(cls&&!el.classList.contains(cls[1]))return false;
  const tag=selector.match(/^[a-z]+/i);if(tag&&el.tagName!==tag[0].toUpperCase())return false;
  return !selector.includes(':checked')||el.checked;
 }
 function element(tag,attrs={}){
  const e={tagName:tag.toUpperCase(),attrs,style:{},dataset:{},value:attrs.value||((attrs.id==='fCat'||attrs.id==='fLv')?'0':''),textContent:'',checked:'checked'in attrs,disabled:'disabled'in attrs,children:[],handlers:{},captureHandlers:{},showModal(){this.open=true;},close(){this.open=false;},showPopover(){this.popoverOpen=true;},hidePopover(){this.popoverOpen=false;},focus(){},scrollIntoView(){},setSelectionRange(){},appendChild(n){this.children.push(n);},insertBefore(n,ref){const i=this.children.indexOf(ref);this.children.splice(i<0?0:i,0,n);},remove(){},closest(){return null;},getBoundingClientRect(){return{top:0,right:0};},getAttribute(k){return this.attrs[k];},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},addEventListener(type,fn,capture){var list=capture===true?this.captureHandlers:this.handlers;(list[type]||(list[type]=[])).push(fn);},querySelectorAll(s){return this.children.filter(c=>matches(c,s));},querySelector(s){return this.querySelectorAll(s)[0]||null;},click(){let stopped=false;const event={target:this,stopImmediatePropagation(){stopped=true;},stopPropagation(){}};for(const fn of this.captureHandlers.click||[]){if(!stopped)fn(event);}if(!stopped&&this.onclick)this.onclick(event);for(const fn of this.handlers.click||[]){if(!stopped)fn(event);}}};
  e.classList={contains(c){return(attrs.class||'').split(/\s+/).includes(c);},add(c){attrs.class=Array.from(new Set((attrs.class||'').split(/\s+/).concat(c))).join(' ');},remove(c){attrs.class=(attrs.class||'').split(/\s+/).filter(x=>x!==c).join(' ');},toggle(c,on){if(on==null)on=!this.contains(c);on?this.add(c):this.remove(c);}};
  Object.keys(attrs).filter(k=>k.startsWith('data-')).forEach(k=>e.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=attrs[k]);
  Object.defineProperty(e,'innerHTML',{get(){return this.html||'';},set(html){this.html=html;this.children=parse(html);}});
  Object.defineProperty(e,"id",{get(){return attrs.id;},set(v){attrs.id=v;ids.set(v,e);}});if(attrs.id)ids.set(attrs.id,e);all.push(e);return e;
 }
 function parse(html){return Array.from(html.matchAll(/<([a-z][\w-]*)\b([^<>]*)>/gi),m=>{
   const attrs={};for(const a of m[2].matchAll(/([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g))attrs[a[1]]=a[2]??a[3]??'';return element(m[1],attrs);
 });}
 const html=fs.readFileSync(path.join(__dirname,'../supabase-migration/full-preview/index.html'),'utf8');parse(html);
 const document={getElementById(id){return ids.get(id)||null;},querySelectorAll(s){return all.filter(e=>matches(e,s));},querySelector(s){return this.querySelectorAll(s)[0]||null;},addEventListener(){},createElement:tag=>element(tag),body:element('body')};
 const storage=new Map(),session=options.session||new Map(),alerts=[],windowEvents={};let download;
 const ctx={document,console,TextEncoder,TextDecoder,btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),sessionStorage:{getItem(k){return session.get(k)||null;},setItem(k,v){session.set(k,v);},removeItem(k){session.delete(k);}},crypto:require('node:crypto').webcrypto,Blob,URL:{createObjectURL(blob){download=blob;return'blob:test';},revokeObjectURL(){}},localStorage:{getItem(k){return storage.get(k)||null;},setItem(k,v){storage.set(k,v);},removeItem(k){storage.delete(k);}},setTimeout(){return 1;},clearTimeout(){},addEventListener(name,fn){(windowEvents[name]||(windowEvents[name]=[])).push(fn);},confirm(){return true;},alert(m){alerts.push(m);},cloudbase:{init(){return{};}},XLSX:{},innerWidth:1440};ctx.window=ctx;ctx.location={reload(){}};
 ctx.URL=URL;ctx.URLSearchParams=URLSearchParams;ctx.AbortSignal=AbortSignal;ctx.Response=Response;
 ctx.CompressionStream=CompressionStream;ctx.DecompressionStream=DecompressionStream;ctx.fetch=options.fetch;
 ctx.PARTY_POINTS_SUPABASE_CONFIG=options.cfg;
 vm.createContext(ctx);
 ['supabase-migration/candidate/provider-adapter.js','batch-core.js','ai-import-core.js','ai-import-plan.js','development-lists.js','admin-core.js','cloud-sync.js','supabase-migration/full-preview/app.js','ai-import-classification.js','batches.js','manual-dialog.js','scoring-rules-dialog.js','saved-scores-core.js','saved-scores.js','workspace.js','roster-navigation.js','admin-tools.js','ai-import-samples.js','ai-import-drafts.js','supabase-migration/full-preview/ai-import.js','manual-score.js','responsive-ui.js','supabase-migration/full-preview/check.js'].forEach(f=>vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),ctx,{filename:f}));
 return{ctx,document,ids,alerts,storage,session,windowEvents,getDownload:()=>download};
}

const uid='11111111-1111-4111-8111-111111111111';
const cfg={enabled:true,url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz',adminUid:uid,allowRestore:true,allowAI:true};
let row=null;
const fetch=async(url,opts)=>{
 const u=new URL(url),body=opts.body?JSON.parse(opts.body):null;let status=200,result={};
 if(u.pathname==='/auth/v1/token')result={user:{id:uid},access_token:'test-token',refresh_token:'test-refresh',expires_in:3600};
 else if(opts.headers.Authorization!=='Bearer test-token'){status=401;result={};}
 else if(u.pathname==='/auth/v1/user')result={id:uid};
 else if(u.pathname==='/rest/v1/party_points_state'){
 const match=row&&[...u.searchParams].filter(([k])=>k!=='select').every(([k,v])=>v==='eq.'+row[k]);
 if(opts.method==='GET')result=match?[{...row}]:[];
 if(opts.method==='POST'){if(row){status=409;result={};}else{row={...body};result=[{...row}];}}
 if(opts.method==='PATCH'){if(match){row={...row,...body};result=[{...row}];}else result=[];}
 }else if(u.pathname==='/functions/v1/party-points-ai-import')result={ok:true,configured:true,version:1,promptRevision:'context-v3'};
 else if(u.pathname!=='/auth/v1/logout')throw Error('unexpected path '+u.pathname);
 return new Response(JSON.stringify(result),{status});
};
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,20));}throw Error('timeout waiting for mocked cloud operation');}
function loginFields(h){h.ids.get('loginUsername').value='mock@example.invalid';h.ids.get('loginAccountPwd').value='fake-test-password';}
test('full Supabase preview: connection, initial encrypted restore, fresh login, CAS conflict and list navigation',async()=>{
 const h=harness({cfg,fetch});
 assert(h.ctx.CLOUD_ENABLED);assert(h.ids.get('loginBg').classList.contains('on'));loginFields(h);
 h.ids.get('previewCheck').click();await until(()=>h.ids.get('previewCheckResult').textContent.includes('验证通过'));assert.equal(row,null);
 
 loginFields(h);await h.ctx.tryLogin();assert.match(h.ids.get('loginErr').textContent,/尚未发现/);
 const b=JSON.parse(JSON.stringify(h.ctx.APP));b.members=[{'姓名':'模拟成员甲','班级':'测试班','学号':'MOCK01','获奖材料':'2026年获校一等奖学金'},{'姓名':'模拟成员乙','班级':'测试班','学号':'MOCK02'}];
 h.ids.get('recoveryFile').files=[{text:async()=>JSON.stringify(b)}];await h.ctx.recoverFromBackup();
 if(h.ids.get('loginBg').classList.contains('on'))throw Error(h.ids.get('loginErr').textContent);
 assert.equal(row.revision,1);assert.equal(h.ctx.APP.members.length,2);assert(!row.data.includes('模拟成员'));
 
 h.ctx.APP.members[0]['班级']='模拟修改班';h.ctx.svNow();await until(()=>row.revision===2&&!h.ctx._cloudBusy);
 assert.equal(h.storage.get('pps_supabase_preview_v10'),undefined);
 
 const h2=harness({cfg,fetch});loginFields(h2);await h2.ctx.tryLogin();if(h2.ids.get('loginBg').classList.contains('on'))throw Error(h2.ids.get('loginErr').textContent);
 assert.equal(h2.ctx.APP.members[0]['班级'],'模拟修改班');
 
 h.ctx.APP.members[0]['班级']='本机改动';h2.ctx.APP.members[0]['班级']='另一设备改动';h2.ctx.svNow();await until(()=>row.revision===3&&!h2.ctx._cloudBusy);h.ctx.svNow();await until(()=>h.ctx._cloudConflict);assert.equal(row.revision,3);
 
 h2.ctx.AdminWorkspace.navigate('screening');assert.equal(h2.ctx.AdminWorkspace.currentPage(),'screening');
 
});

test('preview config is opt-in, strips fragments, retains only public settings and rejects invalid input',()=>{
 const file=fs.readFileSync(path.join(__dirname,'../supabase-migration/full-preview/config.js'),'utf8'),store=new Map();
 function run(hash){
  const c={location:{hash,pathname:'/party-points/supabase-migration/full-preview/index.html',search:''},URLSearchParams,sessionStorage:{setItem(k,v){store.set(k,v)},getItem(k){return store.get(k)||null},removeItem(k){store.delete(k)}},history:{replaceState(state,title,url){c.cleaned=url;}}};
  c.window=c;vm.createContext(c);vm.runInContext(file,c);return c;
 }
 assert.equal(run('').PARTY_POINTS_SUPABASE_CONFIG.enabled,false);
 const h=run('#ref=abcdefghijklmnopqrst&key=sb_publishable_abcdefghijklmnopqrstuvwxyz&uid=11111111-1111-4111-8111-111111111111&restore=1');
 assert.equal(h.PARTY_POINTS_SUPABASE_CONFIG.enabled,true);assert(h.PARTY_POINTS_SUPABASE_CONFIG.allowRestore);assert(!h.cleaned.includes('#'));
 assert.equal(run('').PARTY_POINTS_SUPABASE_CONFIG.enabled,true);
 assert.equal(run('#ref=malicious&key=sb_secret_not_allowed&uid=invalid').PARTY_POINTS_SUPABASE_CONFIG.enabled,false);assert.equal(run('').PARTY_POINTS_SUPABASE_CONFIG.enabled,false);
});
