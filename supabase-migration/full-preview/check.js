/* Temporary full-site acceptance check; never writes a database record. */
(function(){
  'use strict';
  var button=document.getElementById('previewCheck'),
      output=document.getElementById('previewCheckResult');
  if(!button||!output)return;
  var cfg=window.PARTY_POINTS_SUPABASE_CONFIG;
  if(!cfg||!cfg.enabled){button.disabled=true;output.textContent='请使用维护人员提供的新版入口。';return;}
  button.addEventListener('click',async function(){
    var email=document.getElementById('loginUsername').value.trim(),
        pwd=document.getElementById('loginAccountPwd').value;
    if(!email||!pwd){output.textContent='请先填写管理员邮箱和密码。';return;}
    button.disabled=true;output.textContent='正在验证账号与云端连接（不会写入记录）…';
    var adapter;
    try{
      adapter=PartyPointsSupabase.create(cfg);
      await adapter.auth().signInWithPassword({username:email,password:pwd});
      pwd='';
      await adapter.auth().getUserInfo();
      var response=await adapter.database().collection('app_state').where({key:'main_admin_account_v2'}).get();
      var count=response.data.length;
      var ai=(await adapter.callFunction({name:'party-points-ai-import',data:{action:'status'}})).result;
      if(!ai.ok||!ai.configured)throw Error('数据库连接通过，但 AI 后台未就绪。');
      output.textContent='验证通过：管理员登录、数据库读取、AI 后台连接均正常。'+(count?'云端已有记录，请直接登录，不要重复恢复。':'正式数据库为空，可以进行首次恢复。');
    }catch(e){output.textContent='验证未通过：'+(e.message||'未知错误')+'。未写入任何记录。';}
    finally{pwd='';if(adapter)try{await adapter.auth().signOut();}catch(_){}button.disabled=false;}
  });
})();
