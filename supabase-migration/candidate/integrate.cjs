/* Local-only source transformation. Returns a candidate without touching the input.
 * No project ID, UID, public key, password or backup is provided here.
 * Do not deploy until the separate cutover and data-handling checks pass.
 */
'use strict';
function once(s,pattern,replacement,label){
 const matches=[...s.matchAll(new RegExp(pattern.source,pattern.flags.replace('g','')+'g'))];
 if(matches.length!==1)throw Error('Expected exactly one '+label+' anchor; got '+matches.length);
 return s.replace(pattern,replacement);
}
function adapt(app,html,ai){
 app=once(app,/var CLOUD=\{[\s\S]*?\};(?=\s*var CLOUD_ENABLED)/,String.raw`var _supabaseConfig=window.PARTY_POINTS_SUPABASE_CONFIG||{};
var CLOUD={enabled:_supabaseConfig.enabled===true,env:_supabaseConfig.url||'',collection:'app_state',adminUid:_supabaseConfig.adminUid||''};`,'cloud config');
 app=once(app,/if\(CLOUD\.enabled&&CLOUD\.env&&typeof cloudbase!=='undefined'\)\{[\s\S]*?\n\}/,String.raw`if(CLOUD.enabled&&CLOUD.env&&typeof PartyPointsSupabase!=='undefined'){
  try{_cloudApp=PartyPointsSupabase.create(_supabaseConfig);CLOUD_ENABLED=true;}catch(e){console.error('Supabase 配置无效');}
}`,'cloud initialization');
 // Candidate uses a new namespace. It cannot automatically import the old browser cache.
 app=app.replace(/'pps_v10'/g,"'pps_supabase_v10'").replace(/'pps_v9'/g,"'pps_supabase_v9'").replace(/'pps_ck'/g,"'pps_supabase_ck'").replace(/'pps_admin_tab_session_v1'/g,"'pps_supabase_session_v1'");
 app=once(app,/async function _rememberAdminSession\(key,salt\)\{[\s\S]*?\n\}/,"async function _rememberAdminSession(key,salt){_forgetKey();/* Authentication and encryption key stay in memory; refresh requires login. */}",'remember session');
 app=once(app,/function _rememberKey\(key\)\{[\s\S]*?\n\}/,"function _rememberKey(key){/* Do not persist the decryption key. */}",'legacy key persistence');
 app=once(app,/async function recoverFromBackup\(\)\{\s*if\(_adminLoginBusy\)return;/,"async function recoverFromBackup(){\n  if(_supabaseConfig.allowRestore!==true){setLoginErr('备份恢复尚未授权。');return;}\n  if(_adminLoginBusy)return;",'restore gate');
 app=once(app,/if\(!CLOUD_ENABLED\)\{\s*if\(_btnLogout\)_btnLogout\.style\.display='none';[\s\S]*?\n\}\s*else\{[\s\S]*?_tryAutoLogin\(\);\s*\}/,String.raw`document.getElementById('loginBg').classList.add('on');
  if(!CLOUD_ENABLED){
    document.getElementById('btnLogin').disabled=true;
    document.getElementById('btnRecover').disabled=true;
    setLoginErr('Supabase 未启用，已停止登录和数据恢复。');
  }else{
    if(_supabaseConfig.allowRestore!==true)document.getElementById('btnRecover').disabled=true;
    _forgetKey();
  }`,'startup login gate');
 app=app.replace('尚未配置旧环境管理员用户 ID','尚未配置 Supabase 管理员用户 ID').replace('旧环境未找到积分数据','Supabase 未找到积分数据').replace('旧网址仍使用原记录，期间请勿两边同时录入。','腾讯云原记录保持不变，期间请勿两边同时录入。');
 app=once(app,/var data=JSON\.parse\(plain\);_cloudKey=key;_cloudSalt=rec\.salt;_adoptCloudRecord\(rec\);/,"var data=JSON.parse(plain);if(!data||!data.rules||!Array.isArray(data.members))throw new Error('云端数据格式不正确。');_cloudKey=key;_cloudSalt=rec.salt;_adoptCloudRecord(rec);",'login shape check');
 html=once(html,/<script src="cloudbase\.full\.js"><\/script>/,'<script src="supabase-migration/candidate/provider-adapter.js"></script>\n<script src="supabase-migration/candidate/provider-config.js"></script>','SDK tag');
 html=html.replace('本窗口登录后刷新可自动恢复，最长保留 8 小时；主动退出会清除登录状态。','刷新后需要重新登录；主动退出会清除登录状态。').replace('使用管理员账号和密码登录。刷新同一窗口时系统会尝试恢复会话；会话失效时重新登录即可','使用管理员邮箱和密码登录。刷新后请重新登录').replace('管理员账号</label>','管理员邮箱</label>').replace('type="text" id="loginUsername" class="login-input" value="administrator"','type="email" id="loginUsername" class="login-input" value=""').replace('输入旧环境管理员密码','输入 Supabase 管理员密码');
 html=once(html,/<script src="app\.js\?[^"]+"><\/script>/,'<script src="app.js?v=supabase-candidate"></script>','app script');
 ai=ai.replace(/请先在腾讯云云函数中配置/g,'请先在 Supabase 云函数中配置');
 return {app,html,ai};
}
module.exports={adapt};
