/* Synthetic encrypted sync verification; no production storage or imports. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PartyPointsStageFlow=api;})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const ID='admin_account_v2',KEY='main_admin_account_v2',MARKER='party-points-synthetic-v1';
  const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  async function derive(password,salt){
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt:unb64(salt),iterations:100000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  function sample(score=50){return {kind:MARKER,rules:{demo:1},members:[{name:'模拟成员（非真实资料）',score}]};}
  function checked(v){
    const m=v&&v.members;
    if(!v||v.kind!==MARKER||!Array.isArray(m)||m.length!==1||m[0].name!=='模拟成员（非真实资料）'||![50,51].includes(m[0].score)||JSON.stringify(v)!==JSON.stringify(sample(m[0].score)))throw Error('不是本测试的固定模拟数据，已停止；不会覆盖记录。');
    return v;
  }
  async function encrypt(key,value){
    checked(value);const iv=random(12),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(value)));
    return {iv:b64(iv),data:b64(data)};
  }
  async function decrypt(key,rec){
    return checked(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(rec.iv)},key,unb64(rec.data)))));
  }
  async function verify(adapter,CloudSync,email,password,report=()=>{}){
    await adapter.auth().signInWithPassword({email,password});
    await adapter.auth().getUserInfo();report('auth','通过','测试身份已核实');
    const col=adapter.database().collection('party_points_stage_state');
    const read=async()=>{const r=await col.where({_id:ID,key:KEY}).get();return r.data[0]||null;};
    let rec=await read();
    const wasExisting=!!rec;
    const salt=rec?rec.salt:b64(random(16));
    const key=await derive(password,salt);password='';
    if(!rec){
      const fields=await encrypt(key,sample());
      await col.add({_id:ID,key:KEY,salt,...fields,revision:1,updatedAt:Date.now()});
      rec=await read();
    }
    if(!rec)throw Error('云端未确认初始记录。');
    const value=await decrypt(key,rec);
    report('read','通过',wasExisting?'已从云端读取此前的模拟记录':'已经建立并重新读取加密模拟记录');
    const sync=CloudSync.create(),stale=CloudSync.create();
    sync.adopt(rec);stale.adopt(rec);
    const updated=sample(value.members[0].score===50?51:50);
    const next={key:KEY,salt,...await encrypt(key,updated),updatedAt:Math.max(Date.now(),rec.updatedAt+1)};
    const saved=await sync.write(col,next);
    report('write','通过','条件更新版本 '+saved.revision);
    const fresh=await read(),decoded=await decrypt(key,fresh);
    if(fresh.revision!==saved.revision||JSON.stringify(decoded)!==JSON.stringify(updated))throw Error('重新读取校验失败；未继续保存。');
    report('decrypt','通过','重读并解密正确：模拟积分 '+decoded.members[0].score+'，版本 '+fresh.revision);
    let rejected=false;
    try{await stale.write(col,{key:KEY,salt,...await encrypt(key,value),updatedAt:fresh.updatedAt+1});}
    catch(e){if(e.code==='CLOUD_CONFLICT')rejected=true;else throw e;}
    if(!rejected)throw Error('旧版本写入未被拒绝。');
    const finalRecord=await read(),finalValue=await decrypt(key,finalRecord);
    if(finalRecord.revision!==fresh.revision||JSON.stringify(finalValue)!==JSON.stringify(updated))throw Error('旧版本冲突后记录验证失败。');
    report('conflict','通过','旧版本写入被拒绝，最新记录保持不变');
    return {revision:finalRecord.revision,score:finalValue.members[0].score,wasExisting};
  }
  return {verify,sample};
});
