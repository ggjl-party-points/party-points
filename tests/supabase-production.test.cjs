const test=require('node:test'),assert=require('node:assert/strict');
const provider=require('../supabase-migration/candidate/provider-adapter');
const uid='11111111-1111-4111-8111-111111111111';
const outsider='22222222-2222-4222-8222-222222222222';
const cfg={enabled:true,url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_abcdefghijklmnopqrstuvwxyz',serverAuthorization:true,allowRestore:false,allowAI:true};
const row={_id:'admin_account_v2',key:'main_admin_account_v2',salt:'salt',iv:'iv',data:'cipher',revision:1,updatedAt:1};
function mock(userId,visible=true){
 let calls=[],authValid=true;
 const fetch=async(url,opts)=>{
  const u=new URL(url);calls.push({path:u.pathname,select:u.searchParams.get('select')});
  let status=200,res;
  if(u.pathname==='/auth/v1/token')res={user:{id:userId},access_token:'token',refresh_token:'refresh',expires_in:3600};
  else if(opts.headers.Authorization!=='Bearer token'){status=401;res={};}
  else if(u.pathname==='/rest/v1/party_points_state'){
   assert.equal(opts.method,'GET');
   if(u.searchParams.get('select')==='_id'){
    assert.equal(u.searchParams.get('owner_id'),'eq.'+userId);
    assert.equal(u.searchParams.get('key'),'eq.main_admin_account_v2');
    res=visible?[{_id:row._id}]:[];
   }else res=visible?[row]:[];
  }else if(u.pathname==='/auth/v1/user')res={id:authValid?userId:outsider};
  else if(u.pathname==='/functions/v1/party-points-ai-import')res={ok:true,configured:true};
  else if(u.pathname==='/auth/v1/logout')res={};
  else throw Error('unexpected path');
  return new Response(JSON.stringify(res),{status});
 };
 return{fetch,calls,changeIdentity:()=>{authValid=false;}};
}
const credentials={email:'mock@example.invalid',password:'test-only'};
test('production authenticates using RLS, no configured/published admin UUID, only existing records',async()=>{
 const m=mock(uid),a=provider.create({...cfg,fetch:m.fetch});
 assert.throws(()=>provider.create({...cfg,adminUid:uid}));
 assert.throws(()=>provider.create({...cfg,allowRestore:true}));
 await assert.rejects(a.database().collection('app_state').where({key:row.key}).get(),{code:'AUTH_REQUIRED'});
 const auth=a.auth();assert.equal((await auth.signInWithPassword(credentials)).user.uid,uid);
 assert.equal((await auth.getUserInfo()).uid,uid);
 assert.equal(m.calls[1].select,'_id'); // no member payload in authorization probe
 assert.deepEqual((await a.database().collection('app_state').where({key:row.key}).get()).data,[row]);
 await assert.rejects(a.database().collection('app_state').add(row),{code:'RESTORE_DISABLED'});
 assert.equal((await a.callFunction({name:'party-points-ai-import',data:{action:'status'}})).result.configured,true);
 m.changeIdentity();await assert.rejects(auth.getUserInfo(),{code:'AUTH_REQUIRED'});
 await assert.rejects(a.database().collection('app_state').where({key:row.key}).get(),{code:'AUTH_REQUIRED'});
});
test('a valid but unauthorized account is denied before any member read or AI call',async()=>{
 const m=mock(outsider,false),a=provider.create({...cfg,fetch:m.fetch});
 await assert.rejects(a.auth().signInWithPassword(credentials),{code:'AUTH_REQUIRED'});
 await assert.rejects(a.database().collection('app_state').where({key:row.key}).get(),{code:'AUTH_REQUIRED'});
 await assert.rejects(a.callFunction({name:'party-points-ai-import',data:{action:'status'}}),{code:'AUTH_REQUIRED'});
 assert.equal(m.calls.length,2);assert.equal(m.calls[1].select,'_id');
});
