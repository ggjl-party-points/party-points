const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const adapter=require('../supabase-migration/stage-adapter.js');
const CloudSync=require('../cloud-sync.js');
const UID='11111111-1111-4111-8111-111111111111';
const config={url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz',testUid:UID};
function mock() {
  let stored=null, auth=true, other=false;
  const history=[];
  const fetch=async (url,opts)=>{
    const u=new URL(url), body=opts.body && JSON.parse(opts.body);
    history.push({url:u.pathname,method:opts.method,body});
    let code=200,data=null;
    const user={id:other?'22222222-2222-4222-8222-222222222222':UID};
    if(u.pathname==='/auth/v1/token'){ data={user,access_token:'mock-token',refresh_token:'mock-refresh',expires_in:3600}; }
    else if(opts.headers.Authorization!=='Bearer mock-token' || !auth){code=401;data={message:'denied'};}
    else if(u.pathname==='/auth/v1/user')data=user;
    else if(u.pathname==='/auth/v1/logout'){data=null;}
    else if(u.pathname==='/rest/v1/'+adapter.TABLE){
      const matches=Object.entries(Object.fromEntries(u.searchParams)).filter(([k])=>k!=='select').every(([k,v])=>stored && 'eq.'+String(stored[k])===v);
      if(opts.method==='GET')data=stored&&matches?[{...stored}]:[];
      else if(opts.method==='POST'){if(stored){code=409;data={message:'duplicate'};}else{stored={...body};data=[{...stored}];}}
      else if(opts.method==='PATCH'){if(matches){Object.assign(stored,body);data=[{...stored}];}else data=[];}
    }
    return {ok:code<400,status:code,text:async()=>JSON.stringify(data)};
  };
  return {fetch,history,get record(){return stored},deny(){auth=false},wrongUser(){other=true}};
}
async function enc(key,payload){
 const iv=webcrypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await webcrypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(payload)));
 return {iv:Buffer.from(iv).toString('base64'),data:Buffer.from(ciphertext).toString('base64')};
}
async function dec(key,record){
 const plain=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(record.iv,'base64')},key,Buffer.from(record.data,'base64'));
 return JSON.parse(new TextDecoder().decode(plain));
}
async function login(client){
 await client.auth().signInWithPassword({username:'party-points-test@example.com',password:'only-a-mocked-password'});
 assert.equal((await client.auth().getUserInfo()).uid,UID);
 return client.database().collection(adapter.TABLE);
}
test('scope rejects incorrect project, secret keys, non-stage database, unauthenticated access and AI',async()=>{
 const m=mock();
 assert.throws(()=>adapter.create({...config,url:'https://evil.example.com/'}));
 assert.throws(()=>adapter.create({...config,publishableKey:'sb_secret_fakefakefakefakefakefakefake'}));
 const c=adapter.create({...config,fetch:m.fetch});
 assert.throws(()=>c.database().collection('app_state'));
 await assert.rejects(c.database().collection(adapter.TABLE).where({key:'main_admin_account_v2'}).get(),{code:'AUTH_REQUIRED'});
 await assert.rejects(c.callFunction(),{code:'AI_NOT_CONFIGURED'});
 m.wrongUser();await assert.rejects(c.auth().signInWithPassword({email:'party-points-test@example.com',password:'mock'}),{code:'AUTH_REQUIRED'});
 assert.equal(m.history.filter(r=>r.url.includes('/rest/')).length,0);
});
test('encrypted synthetic state roundtrip, duplicate prevention and CAS conflict',async()=>{
 const m=mock(),a=adapter.create({...config,fetch:m.fetch}),b=adapter.create({...config,fetch:m.fetch});
 const ca=await login(a),cb=await login(b);
 const key=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const mockPayload={rules:{synthetic:true},members:[{name:'SIMULATED ONLY',score:50}]};
 const start={_id:'admin_account_v2',key:'main_admin_account_v2',salt:'synthetic-test-salt',...await enc(key,mockPayload),revision:1,updatedAt:1000,recoveredAt:1000};
 await ca.add(start);
 await assert.rejects(ca.add(start),{code:'HTTP_409'});
 assert.deepEqual(await dec(key,(await cb.where({key:start.key}).get()).data[0]),mockPayload);
 const ga=CloudSync.create(),gb=CloudSync.create();
 ga.adopt((await ca.where({key:start.key}).get()).data[0]);
 gb.adopt((await cb.where({key:start.key}).get()).data[0]);
 const next={rules:{synthetic:true},members:[{name:'SIMULATED ONLY',score:51}]};
 await ga.write(ca,{key:start.key,salt:start.salt,...await enc(key,next),updatedAt:1001});
 await assert.rejects(gb.write(cb,{key:start.key,salt:start.salt,...await enc(key,mockPayload),updatedAt:1002}),{code:'CLOUD_CONFLICT'});
 assert.deepEqual(await dec(key,(await cb.where({key:start.key}).get()).data[0]),next);
 assert.equal(m.record.revision,2);
 for(const r of m.history.filter(x=>x.url.startsWith('/rest/')))assert.ok(!JSON.stringify(r).includes('SIMULATED ONLY'));
 await assert.rejects(ca.where({key:start.key}).update({}),{code:'CLOUD_CONFLICT'});
 await a.auth().signOut();await assert.rejects(ca.where({key:start.key}).get(),{code:'AUTH_REQUIRED'});
});
