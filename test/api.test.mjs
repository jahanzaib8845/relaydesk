import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
let child,base,cookie,id,leadId;
const password='test-password-8793';
async function call(p,method='GET',data,auth=true){const r=await fetch(base+p,{method,headers:{...(auth&&cookie?{Cookie:cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,headers:r.headers,body:(r.headers.get('content-type')||'').includes('json')?await r.json():await r.text()};}
before(async()=>{child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',DB_PATH:':memory:',ADMIN_PASSWORD:password,SEED_DEMO:'1'}});await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server startup timeout')),5000);child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:(\d+)/);if(m){base='http://127.0.0.1:'+m[1];clearTimeout(timer);resolve();}});child.on('exit',code=>reject(Error('Server exited: '+code)));});});
after(()=>child?.kill());
test('health and protected admin routes',async()=>{assert.equal((await call('/api/health')).status,200);assert.equal((await call('/api/articles')).status,401);assert.equal((await call('/api/login','POST',{password:'wrong'})).status,401);});
test('admin login, dashboard and seeded knowledge',async()=>{const r=await call('/api/login','POST',{password});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(r.headers.get('set-cookie').includes('HttpOnly'));assert.equal((await call('/api/dashboard')).body.articles,4);});
test('article create, read, validation and edit',async()=>{assert.equal((await call('/api/articles','POST',{title:'',body:'x'})).status,400);const r=await call('/api/articles','POST',{title:'Shipping details',body:'Shipping takes two business days.',tags:'shipping, delivery'});assert.equal(r.status,201);id=r.body.id;assert.ok((await call('/api/articles')).body.some(x=>x.id===id));assert.equal((await call('/api/articles/'+id,'PUT',{title:'Shipping details',body:'Ships in three business days.',tags:'shipping'})).status,200);});
test('public widget retrieves grounded answer and safe no-match response',async()=>{let r=await call('/api/ask','POST',{question:'What about shipping?'},false);assert.equal(r.body.answer,'Ships in three business days.');assert.equal(r.body.source,'Shipping details');r=await call('/api/ask','POST',{question:'astronomy telescope'},false);assert.equal(r.body.matched,false);assert.equal((await call('/api/ask','POST',{question:' '},false)).status,400);});
test('lead submission validates input, persists and updates status',async()=>{assert.equal((await call('/api/contact','POST',{name:'A',email:'bad',message:'Hello'},false)).status,400);const r=await call('/api/contact','POST',{name:'Example Customer',email:'customer@example.com',message:'=1+1'},false);assert.equal(r.status,201);leadId=r.body.id;assert.equal((await call('/api/leads', 'GET',null,false)).status,401);assert.equal((await call('/api/leads/'+leadId,'PUT',{status:'Invalid'})).status,400);assert.equal((await call('/api/leads/'+leadId,'PUT',{status:'Resolved'})).status,200);assert.equal((await call('/api/leads')).body[0].status,'Resolved');});
test('CSV export neutralizes formulas; dashboard tracks inquiries',async()=>{assert.ok((await call('/api/leads.csv')).body.includes("'=1+1"));const d=(await call('/api/dashboard')).body;assert.equal(d.leads,1);assert.equal(d.questions,2);assert.equal(d.matched,1);});
test('cross-origin admin mutation rejected, article deletion and logout',async()=>{assert.equal((await fetch(base+'/api/articles/'+id,{method:'DELETE',headers:{Cookie:cookie,Origin:'https://evil.example'}})).status,403);assert.equal((await call('/api/articles/'+id,'DELETE')).status,200);assert.equal((await call('/api/articles/'+id,'DELETE')).status,404);assert.equal((await call('/api/logout','POST',{})).status,200);assert.equal((await call('/api/dashboard')).status,401);});
test('bad JSON, excessive body, explicit cross-origin login and unknown routes',async()=>{
 const raw=(body,headers={})=>fetch(base+'/api/ask',{method:'POST',body,headers:{'Content-Type':'application/json',...headers}});
 assert.equal((await raw('{broken')).status,400);
 assert.equal((await raw('[]')).status,400);
 assert.equal((await raw(JSON.stringify({question:'x'.repeat(40000)}))).status,413);
 assert.equal((await fetch(base+'/api/login',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify({password})})).status,403);
 assert.equal((await call('/missing')).status,404);
 assert.equal((await call('/api/health')).status,200);
});
test('login throttling after repeated attempts',async()=>{let r;for(let i=0;i<10;i++)r=await call('/api/login','POST',{password:'incorrect'});assert.equal(r.status,429);});
