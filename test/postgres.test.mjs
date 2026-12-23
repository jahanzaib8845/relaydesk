import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import worker from '../worker.mjs';
import { postgresAdapter } from '../netlify/postgres-adapter.mjs';

test('Postgres adapter with real embedded PostgreSQL engine: migration, authentication, article CRM, analytics, CSV, rate limit', async () => {
  const db = new PGlite();
  await db.exec(await readFile(new URL('../netlify/database/migrations/20261224000000_initial.sql', import.meta.url),'utf8'));
  const pool = {query:(q,p)=>db.query(q,p),connect:async()=>({query:(q,p)=>db.query(q,p),release(){}})};
  const secret = 'local-postgres-test-password-12345';
  const env={DB:postgresAdapter(pool),ADMIN_PASSWORD:secret,CLIENT_IP:'127.0.0.9'};
  let cookie;
  const base='https://relaydesk.test';
  async function call(path,method='GET',payload,authorized=true,headers={}){
    const request=new Request(base+path,{method,headers:{...(authorized&&cookie?{Cookie:cookie}:{}),...(payload?{'Content-Type':'application/json'}:{}),...headers},body:payload?JSON.stringify(payload):undefined});
    const r=await worker.fetch(request,env);
    return {status:r.status,headers:r.headers,body:(r.headers.get('content-type')||'').includes('json')?await r.json():await r.text()};
  }
  try {
    assert.equal((await call('/api/health')).status,200);
    assert.ok((await call('/sitemap.xml')).body.includes(base+'/landing'));
    assert.equal((await call('/api/articles')).status,401);
    assert.equal((await call('/api/login','POST',{password:'wrong'})).status,401);
    const login=await call('/api/login','POST',{password:secret});
    assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];assert.match(login.headers.get('set-cookie'),/Secure/);
    let r=await call('/api/articles','POST',{title:'Delivery',body:'Delivery in 2 days.',tags:'shipping, delivery'});assert.equal(r.status,201);assert.equal(typeof r.body.id,'number');const id=r.body.id;
    assert.equal((await call('/api/ask','POST',{question:'delivery'})).body.answer,'Delivery in 2 days.');
    assert.equal((await call('/api/ask','POST',{question:'telescope'})).body.matched,false);
    assert.equal((await call('/api/articles/'+id,'PUT',{title:'Delivery',body:'Three days.',tags:'delivery'})).status,200);
    assert.equal((await call('/api/ask','POST',{question:'delivery'})).body.answer,'Three days.');
    r=await call('/api/contact','POST',{name:'Sample customer',email:'sample@example.com',message:'=1+1'},false);assert.equal(r.status,201);const lead=r.body.id;
    assert.equal((await call('/api/leads/'+lead,'PUT',{status:'Resolved'})).status,200);
    assert.match((await call('/api/leads.csv')).body,/'=1\+1/);
    const dashboard=(await call('/api/dashboard')).body;assert.equal(dashboard.questions,3);assert.equal(dashboard.matched,2);assert.equal(dashboard.leads,1);assert.equal(dashboard.newLeads,0);assert.equal(dashboard.articles,1);
    assert.equal((await call('/api/articles/'+id,'DELETE',undefined,true,{Origin:'https://evil.test'})).status,403);
    assert.equal((await call('/api/articles/'+id,'DELETE')).status,200);
    assert.equal((await call('/api/articles/'+id,'DELETE')).status,404);
    assert.equal((await call('/api/logout','POST',{})).status,200);
    assert.equal((await call('/api/session')).status,401);
    for(let i=0;i<7;i++) await call('/api/login','POST',{password:'wrong'});
    assert.equal((await call('/api/login','POST',{password:secret})).status,429);
  } finally { await db.close(); }
});
