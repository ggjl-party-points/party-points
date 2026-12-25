const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{gzipSync,gunzipSync}=require('node:zlib');
const provider=require('../supabase-migration/candidate/provider-adapter');
const CloudSync=require('../cloud-sync');
const {adapt}=require('../supabase-migration/candidate/integrate.cjs');
const uid='11111111-1111-4111-8111-111111111111',cfg={enabled:true,url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz',adminUid:uid,allowRestore:true,allowAI:true};
const ID='admin_account_v2',KEY='main_admin_account_v2';
function mock(){
 let record=null,userId=uid,requests=[];
 const fetch=async(url,opts)=>{
 const u=new URL(url),payload=opts.body?JSON.parse(opts.body):null;
 requests.push({path:u.pathname,method:opts.method,payload});
 let status=200,result=null;
 if(u.pathname==='/auth/v1/token')result={user:{id:userId},access_token:'test-token',refresh_token:'test-refresh',expires_in:3600};
 else if(opts.headers.Authorization!=='Bearer test-token'){status=401;result={};}
 else if(u.pathname==='/auth/v1/user')result={id:userId};
 else if(u.pathname==='/rest/v1/party_points_state'){
 const matches=record&&[...u.searchParams].filter(([k])=>k!=='select').every(([k,v])=>v==='eq.'+record[k]);
 if(opts.method==='GET')result=matches?[{...record}]:[];
 if(opts.method==='POST'){if(record){status=409;result={};}else{record={...payload};result=[{...record}];}}
 if(opts.method==='PATCH'){if(matches){record={...record,...payload};result=[{...record}];}else result=[];}
 }else if(u.pathname==='/functions/v1/party-points-ai-import'){result={ok:true,configured:true,promptRevision:'context-v3'};}else if(u.pathname!=='/auth/v1/logout')throw Error('unexpected path');
 return new Response(JSON.stringify(result),{status});
 };
 return {fetch,requests,record:()=>record,wrongUser:()=>userId='wrong'};
}
const login=async c=>{await c.auth().signInWithPassword({username:'example@example.invalid',password:'mock-only'});await c.auth().getUserInfo();return c.database().collection('app_state')};
async function cryptoRecord(val){
 const salt=webcrypto.getRandomValues(new Uint8Array(16));
 const k=await webcrypto.subtle.importKey('raw',new TextEncoder().encode('mock-only'),'PBKDF2',false,['deriveKey']);
 const key=await webcrypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:100000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const b64=b=>Buffer.from(b).toString('base64');const pack=async obj=>{
 const iv=webcrypto.getRandomValues(new Uint8Array(12));
 const plain=JSON.stringify(obj),encoded=Buffer.byteLength(plain)>=700000?'pps:gzip:1:'+gzipSync(plain).toString('base64'):plain;
 return {iv:b64(iv),data:b64(await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(encoded)))};};
 const unpack=async rec=>{const str=new TextDecoder().decode(await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(rec.iv,'base64')},key,Buffer.from(rec.data,'base64')));return JSON.parse(str.startsWith('pps:gzip:1:')?gunzipSync(Buffer.from(str.slice(11),'base64')).toString():str)};
 return {record:{_id:ID,key:KEY,salt:b64(salt),...await pack(val),revision:1,updatedAt:1},pack,unpack};
}
test('candidate activation, auth, stage isolation, restore and AI gates',async()=>{
 const m=mock();assert.throws(()=>provider.create({...cfg,enabled:false}),{code:'NOT_CONFIGURED'});
 assert.throws(()=>provider.create({...cfg,publishableKey:'sb_secret_not_for_browser'}));
 const a=provider.create({...cfg,allowRestore:false,allowAI:false,fetch:m.fetch});
 assert.throws(()=>a.database().collection('party_points_stage_state'));
 const col=a.database().collection('app_state');await assert.rejects(col.where({key:KEY}).get(),{code:'AUTH_REQUIRED'});
 await login(a);
 await assert.rejects(col.add({}),{code:'RESTORE_DISABLED'});
 await assert.rejects(a.callFunction({name:'party-points-ai-import',data:{action:'analyze'}}),{code:'AI_NOT_CONFIGURED'});
 assert.equal((await a.callFunction({name:'party-points-ai-import',data:{action:'status'}})).result.configured,true);
 assert.deepEqual((await col.where({key:'main'}).get()).data,[]);
 assert.equal(m.requests.filter(r=>r.path.includes('/rest/')).length,0);
 m.wrongUser();await assert.rejects(a.auth().signInWithPassword({email:'example@example.invalid',password:'mock'}),{code:'AUTH_REQUIRED'});
});
test('compressed synthetic backup restore, read after new login, version-safe update and duplicate prevention',async()=>{
 const m=mock(),a=provider.create({...cfg,fetch:m.fetch}),b=provider.create({...cfg,fetch:m.fetch});
 const ca=await login(a),cb=await login(b);
 const sample={rules:{cap:50},members:[{name:'VIRTUAL ONLY',score:50,notes:'synthetic, '.repeat(90000)}],auditLog:[],batches:[],developmentLists:[]};
 const encrypted=await cryptoRecord(sample);assert(encrypted.record.data.length<950000);
 await ca.add(encrypted.record);await assert.rejects(ca.add(encrypted.record),{code:'HTTP_409'});
 const before=(await cb.where({key:KEY}).get()).data[0];assert.deepEqual(await encrypted.unpack(before),sample);
 const ga=CloudSync.create(),gb=CloudSync.create();ga.adopt(before);gb.adopt(before);
 const next={...sample,members:[{...sample.members[0],score:51}]};
 await ga.write(ca,{key:KEY,salt:before.salt,...await encrypted.pack(next),updatedAt:2});
 await assert.rejects(gb.write(cb,{key:KEY,salt:before.salt,...await encrypted.pack(sample),updatedAt:3}),{code:'CLOUD_CONFLICT'});
 assert.deepEqual(await encrypted.unpack((await cb.where({key:KEY}).get()).data[0]),next);
 assert.equal(m.record().revision,2);assert(!JSON.stringify(m.requests).includes('VIRTUAL ONLY'));
});
test('full application integration transforms only cloud wiring and preserves original scoring',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),original=read('app.js'),html=read('index.html');
 const c=adapt(original,html,read('ai-import.js'));
 assert(c.app.includes('PartyPointsSupabase.create(_supabaseConfig)'));
 assert(!c.app.includes('cloudbase.init('));
 assert(c.app.includes("STORE='pps_supabase_v10'"));
 assert(c.app.includes('备份恢复尚未授权'));
 assert(c.app.includes("setLoginErr('Supabase 未启用"));
 assert(!c.html.includes('cloudbase.full.js'));
 assert(c.html.includes('provider-config.js'));
 assert.equal(original.match(/var DEF=\{.*?\};/s)[0],c.app.match(/var DEF=\{.*?\};/s)[0]);
 new vm.Script(c.app);new vm.Script(c.ai);
 assert.throws(()=>adapt('bad',html,''));
});
test('candidate server fails closed without approval; validates UID and mock response with approval',async()=>{
 const code=fs.readFileSync(path.join(__dirname,'../supabase-migration/candidate/ai-import.ts'),'utf8');
 const origin='https://example.invalid';
 let calls=0,userId=uid;
 function make(enabled){
 let server;const env={PARTY_POINTS_ALLOWED_ORIGIN:origin,PARTY_POINTS_ADMIN_UID:uid,PARTY_POINTS_ALLOW_REAL_AI:enabled?'true':'false',SUPABASE_URL:cfg.url,DEEPSEEK_API_KEY:'mock-only'};
 const context={Deno:{env:{get:k=>env[k]},serve:fn=>server=fn},TextEncoder,Request,Response,Headers,AbortSignal,Date,JSON,Set,Map,Math,Number,Array,String,fetch:async(url,opts)=>{
 if(url.includes('/auth/v1/user'))return new Response(JSON.stringify({id:userId}));
 calls++;const parsed=JSON.parse(opts.body);
 const fixture={results:[{id:'test-01',parts:[{quote:'虚构学院迎新活动',target:'pt-5',type:'activity',option:'0',needsReview:true,confidence:1,reason:'模拟',missing:[]}]}]};
 assert(!JSON.stringify(parsed).includes('mock-only'));
 return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(fixture)}}]}));
 }};
 vm.createContext(context);vm.runInContext(code,context);
 return (data,o=origin)=>server(new Request(origin,{method:'POST',headers:{Origin:o,Authorization:'Bearer mock',apikey:'mock'},body:JSON.stringify(data)}));
 }
 const sample={action:'analyze',version:1,items:[{id:'test-01',source:'activity',text:'虚构学院迎新活动'}],catalog:[{target:'pt-5',type:'activity',name:'同辈互助',options:[{key:'0',label:'活动',level:'每次'}]}]};
 let request=make(false);assert.equal((await(await request({action:'status'})).json()).configured,false);
 assert.equal((await(await request(sample)).json()).code,'NOT_CONFIGURED');assert.equal(calls,0);
 request=make(true);assert.equal((await request(sample,'https://wrong.invalid')).status,403);
 userId='wrong';assert.equal((await request(sample)).status,403);userId=uid;
 assert.equal((await request({...sample,studentName:'blocked'})).status,400);assert.equal(calls,0);
 const result=await(await request(sample)).json();assert.equal(result.ok,true);assert.equal(result.results[0].parts[0].target,'pt-5');assert.equal(calls,1);
});
test('candidate builder copies only referenced project assets to a separate disabled directory',()=>{
 const os=require('node:os'),{build}=require('../supabase-migration/candidate/prepare.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pp-candidate-test-'));
 const source=path.join(root,'source'),output=path.join(root,'preview'),repo=path.resolve(__dirname,'..');
 try{
  fs.mkdirSync(source);
  const files=['app.js','ai-import.js','index.html'];
  const html=fs.readFileSync(path.join(repo,'index.html'),'utf8');
  for(const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)){
   const f=m[1].split('?')[0];if(f!=='cloudbase.full.js'&&!files.includes(f))files.push(f);
  }
  for(const f of files)fs.copyFileSync(path.join(repo,f),path.join(source,f));
  // Stub visual assets only for the filesystem allowlist unit test.
  fs.mkdirSync(path.join(source,'assets'));
  for(const f of ['style.css','responsive.css','assets/college-emblem.jpg'])fs.writeFileSync(path.join(source,f),'fixture');
  fs.writeFileSync(path.join(source,'private-backup.json'),'fixture that must never be copied');
  assert.equal(build(source,output).enabled,false);
  assert.equal(fs.existsSync(path.join(output,'private-backup.json')),false);
  assert.match(fs.readFileSync(path.join(output,'supabase-migration/candidate/provider-config.js'),'utf8'),/enabled: false/);
  assert.doesNotMatch(fs.readFileSync(path.join(output,'index.html'),'utf8'),/cloudbase\.full\.js/);
  assert.throws(()=>build(source,output));
  assert.throws(()=>build(source,path.join(source,'nested')));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
