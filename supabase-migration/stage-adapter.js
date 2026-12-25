/* Isolated Supabase staging adapter. No production configuration or real data. */
(function(root, factory) {
  const adapter = factory();
  if (typeof module === 'object' && module.exports) module.exports = adapter;
  else root.PartyPointsSupabaseStage = adapter;
})(typeof window === 'undefined' ? globalThis : window, function() {
  'use strict';
  const TABLE = 'party_points_stage_state';
  const KEY = 'main_admin_account_v2';
  const ID = 'admin_account_v2';
  const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const FIELDS = ['_id','key','salt','iv','data','revision','updatedAt','recoveredAt'];
  const MATCH = ['_id','key','iv','revision','updatedAt'];
  function error(message, code) { const e = new Error(message); e.code = code; return e; }
  function assert(ok,message,code='INVALID_REQUEST') { if(!ok) throw error(message,code); }
  function create(config) {
    const base = new URL(config.url);
    assert(base.protocol === 'https:' && /^[a-z0-9]{20}\.supabase\.co$/.test(base.hostname)
      && base.port === '' && base.pathname === '/' && !base.username && !base.password && !base.search && !base.hash,
      'Supabase 项目 URL 不正确');
    assert(/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(config.publishableKey), '必须使用公开客户端密钥');
    assert(UUID.test(config.testUid), '缺少测试账号 ID');
    const fetcher = config.fetch || fetch.bind(globalThis);
    let token = null, refresh = null, expires = 0, refreshing = null, generation = 0;
    function clear() { generation++; token = refresh = null; expires = 0; refreshing = null; }
    async function raw(path, opts = {}) {
      const headers = {apikey:config.publishableKey, Accept:'application/json'};
      if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
      if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
      if (opts.representation) headers.Prefer = 'return=representation';
      let r;
      try {
        r = await fetcher(base.origin + path, {
          method:opts.method || 'GET', headers, credentials:'omit', cache:'no-store', redirect:'error',
          body:opts.body === undefined ? undefined : JSON.stringify(opts.body),
          signal:AbortSignal.timeout(30000)
        });
      } catch (_) { throw error('无法连接 Supabase，请检查网络或项目是否暂停。','NETWORK'); }
      const rawBody = await r.text();
      let body = null;
      try { body = rawBody ? JSON.parse(rawBody) : null; } catch (_) {}
      if (!r.ok) throw error('Supabase 请求失败（HTTP ' + r.status + '）','HTTP_'+r.status);
      return body;
    }
    function accept(s) {
      assert(s && s.user && s.user.id === config.testUid && typeof s.access_token === 'string'
        && typeof s.refresh_token === 'string' && Number.isFinite(Number(s.expires_in)),
        '不是授权的独立测试账号','AUTH_REQUIRED');
      token = s.access_token; refresh = s.refresh_token; expires = Date.now() + Number(s.expires_in)*1000;
      return s.user;
    }
    async function access() {
      assert(token && refresh,'请重新登录测试账号','AUTH_REQUIRED');
      if (Date.now() < expires-30000) return token;
      if (!refreshing) {
        const g = generation;
        refreshing = (async()=>{
          try {
            const s = await raw('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}});
            assert(g === generation,'登录状态已改变','AUTH_REQUIRED');
            accept(s); return token;
          } catch(e) { if(g===generation) clear(); throw e; }
          finally { if(g===generation) refreshing=null; }
        })();
      }
      return refreshing;
    }
    async function request(path, opts={}) { return raw(path,{...opts,token:await access()}); }
    const auth = {
      async signInWithPassword({username,email,password}) {
        clear(); const g = generation;
        const account = email || username;
        assert(typeof account==='string' && account.includes('@') && typeof password==='string' && password.length,
          '请输入测试邮箱和密码','AUTH_REQUIRED');
        const s = await raw('/auth/v1/token?grant_type=password',{method:'POST',body:{email:account,password}});
        assert(g===generation,'登录状态已改变','AUTH_REQUIRED');
        const user = accept(s); return {user:{...user,uid:user.id}};
      },
      async getUserInfo() {
        const u = await request('/auth/v1/user');
        if (!u || u.id!==config.testUid) { clear(); throw error('测试账号身份不匹配','AUTH_REQUIRED'); }
        return {...u,uid:u.id};
      },
      async signOut() {
        const current = token; clear();
        if (current) await raw('/auth/v1/logout?scope=local',{method:'POST',token:current});
      }
    };
    function fields(record, allowed) {
      const output={};
      assert(record && typeof record==='object' && !Array.isArray(record),'记录格式错误');
      for (const k of Object.keys(record)) {
        assert(allowed.includes(k),'不允许修改字段：'+k);
        output[k]=record[k];
      }
      return output;
    }
    function query(match) {
      const filters=fields(match,MATCH), params=new URLSearchParams();
      assert(Object.keys(filters).length,'不允许无条件数据访问');
      for (const [k,v] of Object.entries(filters)) {
        assert(typeof v==='string' || Number.isSafeInteger(v),'无效匹配字段');
        params.set(k,'eq.'+String(v));
      }
      params.set('select',FIELDS.join(','));
      return '/rest/v1/'+TABLE+'?'+params.toString();
    }
    function validRecord(rec) {
      assert(rec._id===ID && rec.key===KEY && typeof rec.salt==='string' && rec.salt.length
        && typeof rec.iv==='string' && rec.iv.length && typeof rec.data==='string' && rec.data.length
        && rec.revision===1 && Number.isSafeInteger(rec.updatedAt),'初始加密记录格式错误');
    }
    const collection = {
      where(match) {
        const m=fields(match,MATCH), path=query(m);
        return {
          async get() {
            const rows=await request(path);
            assert(Array.isArray(rows) && rows.length<=1,'读取返回异常','INVALID_RESPONSE');
            return {data:rows};
          },
          async update(next) {
            assert(m._id===ID && m.key===KEY && typeof m.iv==='string' && m.iv.length
              && Number.isSafeInteger(m.revision) && Number.isSafeInteger(m.updatedAt),
              '缺少版本条件，已拒绝覆盖','CLOUD_CONFLICT');
            const {key,salt,...rest}=fields(next,['key','salt','iv','data','revision','updatedAt']);
            assert(key===KEY && typeof salt==='string' && typeof rest.iv==='string' && rest.iv.length
              && rest.iv!==m.iv && typeof rest.data==='string' && rest.data.length
              && rest.revision===m.revision+1 && Number.isSafeInteger(rest.updatedAt),
              '新版本不正确，已拒绝覆盖','CLOUD_CONFLICT');
            // Salt is part of the existing encrypted record; never change it during normal saves.
            const rows=await request(path,{method:'PATCH',body:rest,representation:true});
            assert(Array.isArray(rows)&&rows.length<=1,'数据库没有确认更新结果','CLOUD_CONFLICT');
            return {updated:rows.length};
          }
        };
      },
      async add(record) {
        const payload=fields(record,FIELDS); validRecord(payload);
        // No upsert / merge. A second initialization must fail on the unique constraint.
        const rows=await request('/rest/v1/'+TABLE,{method:'POST',body:payload,representation:true});
        assert(Array.isArray(rows)&&rows.length===1,'数据库没有确认初始化结果','INVALID_RESPONSE');
        return {id:rows[0]._id};
      }
    };
    return {
      auth:()=>auth,
      database:()=>({collection:name=>{assert(name===TABLE,'拒绝访问非测试数据库');return collection;}}),
      async stageAI(action) {
        assert(['status','mock-test','synthetic-test'].includes(action),'仅允许固定测试请求');
        return request('/functions/v1/party-points-ai-stage',{method:'POST',body:{action}});
      },
      async callFunction() { throw error('AI 后台尚未迁移，测试阶段不会调用模型。','AI_NOT_CONFIGURED'); }
    };
  }
  return {create, TABLE};
});
