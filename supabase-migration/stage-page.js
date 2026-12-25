'use strict';
const el=id=>document.getElementById(id),entries=[['auth','身份验证'],['read','读取或初始化云端加密记录'],['write','加密条件更新'],['decrypt','重新读取并解密'],['conflict','阻止旧版本覆盖']];
for(const [key,label] of entries){const row=document.createElement('div');row.className='row';const left=document.createElement('div'),title=document.createElement('div'),detail=document.createElement('div'),state=document.createElement('span');title.textContent=label;detail.id=key+'Detail';detail.className='desc';left.append(title,detail);state.id=key+'State';state.className='state';state.textContent='未验证';row.append(left,state);el('rows').append(row);}
function report(key,state,detail=''){el(key+'State').textContent=state;el(key+'State').className='state'+(state==='通过'?' pass':'');el(key+'Detail').textContent=detail;}
let adapter,loggedIn=false,busy=false,configured=false;
try{
 const p=new URLSearchParams(location.hash.slice(1));
 adapter=PartyPointsSupabaseStage.create({url:'https://'+p.get('ref')+'.supabase.co',publishableKey:p.get('key')||'',testUid:p.get('uid')||''});
}catch(e){el('status').textContent='测试链接缺少配置，请打开完整验证链接。';el('run').disabled=true;}
function controls(){el('run').disabled=busy||!adapter;el('logout').disabled=busy||!loggedIn;el('checkAI').disabled=el('mockAI').disabled=busy||!loggedIn;el('realAI').disabled=busy||!loggedIn||!configured;}
el('login').addEventListener('submit',async e=>{
 e.preventDefault();if(!adapter||busy)return;busy=true;loggedIn=false;configured=false;controls();
 entries.forEach(([key])=>report(key,'未验证'));el('status').textContent='正在验证云端同步…';el('aiResult').textContent='';
 let password=el('password').value;el('password').value='';
 try{const r=await PartyPointsStageFlow.verify(adapter,CloudSync,el('email').value,password,report);
 loggedIn=true;el('status').textContent='全部加密同步步骤通过。云端模拟积分：'+r.score+'，版本：'+r.revision+'。'+(r.wasExisting?'已读取到上次保存的记录。':'首次建立模拟记录。');}
 catch(e){try{await adapter.auth().signOut();}catch(_){}el('status').textContent='验证未完成：'+(e.message||'未知错误');}
 finally{password='';busy=false;controls();}
});
el('logout').addEventListener('click',async()=>{busy=true;controls();try{await adapter.auth().signOut();}catch(_){}finally{loggedIn=false;configured=false;busy=false;el('status').textContent='已退出测试账号。云端模拟记录仍保留。';el('aiResult').textContent='';controls();}});
async function ai(action){if(!loggedIn||busy)return;busy=true;controls();el('aiResult').textContent='正在检查…';
 try{const r=await adapter.stageAI(action);if(!r||!r.ok)throw Error(r&&r.message||'后台未返回成功结果');
 if(action==='status'){configured=!!r.configured;el('aiResult').textContent='后台连接通过。'+(configured?'DeepSeek 已配置。':'DeepSeek 尚未配置密钥。')+' 版本：'+r.promptRevision;}
 else{el('aiResult').textContent=(action==='mock-test'?'模拟传输（不调用模型）':'真实模型')+'：'+(r.matches?'分类符合预期':'分类需检查')+'；原文完整性校验通过。\n'+JSON.stringify(r.results,null,2);}
 }catch(e){if(action==='status')configured=false;el('aiResult').textContent='未通过：'+e.message;}
 finally{busy=false;controls();}
}
el('checkAI').addEventListener('click',()=>ai('status'));el('mockAI').addEventListener('click',()=>ai('mock-test'));
el('realAI').addEventListener('click',()=>{if(confirm('将调用一次 DeepSeek 真实接口，可能扣除少量 API 余额。继续吗？'))ai('synthetic-test');});
