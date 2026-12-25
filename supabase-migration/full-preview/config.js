/* Only public connection settings, supplied privately by the administrator.
 * No actual project reference, account identifier or key is embedded.
 * Never store passwords, encryption keys, or authentication tokens here. */
(function(){
  'use strict';
  var key='party-points-supabase-preview-settings-v1';
  function parse(v){
    if(!v||!(/^[a-z0-9]{20}$/).test(v.ref||'')||
       !(/^sb_publishable_[A-Za-z0-9_-]{20,}$/).test(v.key||'')||
       !(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i).test(v.uid||''))return null;
    return {ref:v.ref,key:v.key,uid:v.uid,restore:v.restore===true||v.restore==='1'};
  }
  var p=new URLSearchParams(location.hash.slice(1)),settings=null;
  if(p.has('ref')||p.has('key')||p.has('uid')){
    settings=parse({ref:p.get('ref'),key:p.get('key'),uid:p.get('uid'),restore:p.get('restore')});
    // A fragment is never transmitted to the web server; remove it after parsing.
    try{if(settings)sessionStorage.setItem(key,JSON.stringify(settings));else sessionStorage.removeItem(key);}catch(_){}
    history.replaceState(null,'',location.pathname+location.search);
  }else{
    try{settings=parse(JSON.parse(sessionStorage.getItem(key)||'null'));}catch(_){}
  }
  window.PARTY_POINTS_SUPABASE_CONFIG=Object.freeze(settings?{
    enabled:true,url:'https://'+settings.ref+'.supabase.co',publishableKey:settings.key,
    adminUid:settings.uid,allowRestore:settings.restore,allowAI:true
  }:{enabled:false,url:'',publishableKey:'',adminUid:'',allowRestore:false,allowAI:false});
})();
