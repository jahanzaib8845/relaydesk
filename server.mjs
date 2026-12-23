import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual, scryptSync } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const dbFile = process.env.DB_PATH || path.join(root,'data','relaydesk.sqlite');
const secret = process.env.ADMIN_PASSWORD;
if (!secret || secret.length < 12 || secret.length > 512) throw new Error('Set ADMIN_PASSWORD to a strong password (12+ characters).');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
if(dbFile!==':memory:') mkdirSync(path.dirname(dbFile),{recursive:true});
const db = new DatabaseSync(dbFile);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS articles(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, matched INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);`);
if(process.env.SEED_DEMO==='1' && !db.prepare('SELECT COUNT(*) n FROM articles').get().n){
 const add=db.prepare('INSERT INTO articles(title,body,tags) VALUES(?,?,?)');
 add.run('How do I start a free trial?','You can create a trial account without a credit card. Your trial includes access to the core dashboard for 14 days.','trial, signup, account');
 add.run('Where can I find my invoices?','Open Settings, then Billing, and select Invoices. You can download previous invoices from that page.','invoice, billing, payment');
 add.run('How do I reset my password?','Select Forgot password on the sign-in page. Enter your work email to receive a reset link.','password, login, access');
 add.run('How do I contact support?','Use the contact form in this widget and include a short summary of the issue. Our team will review your request.','support, contact, help');
}
const passwordHash=scryptSync(secret,'relaydesk-login-v1',64);
const sessions=new Map(), rate=new Map();
const sessionAge=12*60*60*1000;
function respond(res,status,data,type='application/json; charset=utf-8',headers={}){
 res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':'no-store',...headers});
 res.end(type.startsWith('application/json')?JSON.stringify(data):data);
}
function json(res,status,data,headers){respond(res,status,data,'application/json; charset=utf-8',headers);}
function fail(res,status,message){json(res,status,{error:message});}
function auth(req){const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('relay_session='))?.slice(14);const exp=sessions.get(token);if(!exp||exp<Date.now()){if(token)sessions.delete(token);return null;}return token;}
function body(req){return new Promise((resolve,reject)=>{let chunks=[],size=0;req.on('data',chunk=>{size+=chunk.length;if(size<=32768)chunks.push(chunk);else chunks=[];});req.on('end',()=>{if(size>32768)return reject(Object.assign(new Error('Request too large'),{status:413}));try{const x=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');if(!x||typeof x!=='object'||Array.isArray(x))throw Error();resolve(x);}catch{reject(Object.assign(new Error('Invalid JSON'),{status:400}));}});req.on('error',reject);});}
function clean(v,max){return typeof v==='string'?v.trim().slice(0,max):'';}
function terms(s){return new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(x=>!['the','and','how','what','where','can','for','you','with','this','are','your','does','from'].includes(x))||[]);}
function match(question,articles){let best=null,score=0;const q=terms(question);for(const a of articles){const title=terms(a.title+' '+a.tags),content=terms(a.body);let n=0;for(const word of q){if(title.has(word))n+=3;else if(content.has(word))n+=1;}if(n>score){score=n;best=a;}}return score>=3?best:null;}
function limit(req,key,max){const now=Date.now();const k=key+':'+req.socket.remoteAddress;let x=rate.get(k);if(!x||now-x.start>60000){x={start:now,count:0};rate.set(k,x);}return ++x.count<=max;}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
const readSQL=(s,...params)=>db.prepare(s).all(...params);
const runSQL=(s,...params)=>db.prepare(s).run(...params);
const staticFiles={'/':'index.html','/landing':'landing.html','/landing.css':'landing.css','/robots.txt':'robots.txt','/app.css':'app.css','/app.js':'app.js','/widget.html':'widget.html','/widget-ui.js':'widget-ui.js','/widget.js':'widget.js'};
const server=http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost'), p=u.pathname,m=req.method;
  if(m==='GET'&&p==='/sitemap.xml'){const origin=process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+server.address().port;return respond(res,200,'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+origin+'/landing</loc></url></urlset>','application/xml; charset=utf-8');}
  if(m==='GET'&&staticFiles[p]){
   const file=staticFiles[p],type=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.txt')?'text/plain; charset=utf-8':'application/javascript; charset=utf-8';
   const isWidget=p==='/widget.html';
   return respond(res,200,readFileSync(path.join(root,'public',file)),type,{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors "+(isWidget?'*':"'none'")});
  }
  if(p==='/api/login'&&m==='POST'&&(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==(process.env.PUBLIC_ORIGIN||((process.env.SECURE_COOKIE==='1'?'https':'http')+'://'+req.headers.host)))))return fail(res,403,'Invalid origin.');
  if(p==='/api/health'&&m==='GET')return json(res,200,{ok:true});
  if(p==='/api/login'&&m==='POST'){
   if(!limit(req,'login',8))return fail(res,429,'Too many attempts. Try again in a minute.');
   const input=await body(req),pw=typeof input.password==='string'&&input.password.length<=512?input.password:'';
   if(!pw||!timingSafeEqual(scryptSync(pw,'relaydesk-login-v1',64),passwordHash))return fail(res,401,'Incorrect password.');
   const token=randomBytes(32).toString('hex');sessions.set(token,Date.now()+sessionAge);
   return json(res,200,{ok:true},{'Set-Cookie':'relay_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200'+(process.env.SECURE_COOKIE==='1'?'; Secure':'')});
  }
  if(p==='/api/ask'&&m==='POST'){
   if(!limit(req,'ask',60))return fail(res,429,'Please wait before asking another question.');
   const {question}=await body(req),q=clean(question,800);if(!q)return fail(res,400,'Enter a question.');
   const a=match(q,readSQL('SELECT id,title,body,tags FROM articles'));
   runSQL('INSERT INTO events(matched) VALUES(?)',a?1:0);
   return json(res,200,a?{matched:true,answer:a.body,source:a.title}:{matched:false,answer:'I couldn’t find an answer in the help center. Leave your details and our team can help.'});
  }
  if(p==='/api/contact'&&m==='POST'){
   if(!limit(req,'contact',12))return fail(res,429,'Please wait before submitting again.');
   const b=await body(req),name=clean(b.name,120),email=clean(b.email,254),message=clean(b.message,2000);
   if(!name||!message||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail(res,400,'Enter a name, valid email and message.');
   const r=runSQL('INSERT INTO leads(name,email,message) VALUES(?,?,?)',name,email,message);
   return json(res,201,{ok:true,id:Number(r.lastInsertRowid)});
  }
  if(!p.startsWith('/api/'))return fail(res,404,'Not found.');
  const session=auth(req);if(!session)return fail(res,401,'Sign in required.');
  if(!['GET','HEAD'].includes(m)){
   const origin=req.headers.origin;
   if(origin){const expected=process.env.PUBLIC_ORIGIN||((process.env.SECURE_COOKIE==='1'?'https':'http')+'://'+req.headers.host);if(origin!==expected)return fail(res,403,'Invalid origin.');}
   if(req.headers['sec-fetch-site']==='cross-site')return fail(res,403,'Invalid origin.');
  }
  if(p==='/api/session'&&m==='GET')return json(res,200,{ok:true});
  if(p==='/api/logout'&&m==='POST'){sessions.delete(session);return json(res,200,{ok:true},{'Set-Cookie':'relay_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'});}
  if(p==='/api/dashboard'&&m==='GET'){
   const a=db.prepare('SELECT COUNT(*) n FROM articles').get().n,l=db.prepare('SELECT COUNT(*) n FROM leads').get().n,f=db.prepare("SELECT COUNT(*) n FROM leads WHERE status='New'").get().n,e=db.prepare('SELECT COUNT(*) n, COALESCE(SUM(matched),0) matched FROM events').get();
   return json(res,200,{articles:a,leads:l,newLeads:f,questions:e.n,matched:e.matched,recent:readSQL('SELECT id,name,email,status,created FROM leads ORDER BY id DESC LIMIT 5')});
  }
  if(p==='/api/articles'&&m==='GET')return json(res,200,readSQL('SELECT * FROM articles ORDER BY id DESC'));
  if(p==='/api/articles'&&m==='POST'){
   const b=await body(req),title=clean(b.title,160),content=clean(b.body,8000),tags=clean(b.tags,500);
   if(!title||!content)return fail(res,400,'Title and answer are required.');
   const r=runSQL('INSERT INTO articles(title,body,tags) VALUES(?,?,?)',title,content,tags);return json(res,201,{id:Number(r.lastInsertRowid)});
  }
  const article=p.match(/^\/api\/articles\/(\d+)$/);
  if(article&&['PUT','DELETE'].includes(m)){
   const id=Number(article[1]);if(!db.prepare('SELECT id FROM articles WHERE id=?').get(id))return fail(res,404,'Article not found.');
   if(m==='DELETE')runSQL('DELETE FROM articles WHERE id=?',id);
   else{const b=await body(req),title=clean(b.title,160),content=clean(b.body,8000),tags=clean(b.tags,500);if(!title||!content)return fail(res,400,'Title and answer are required.');runSQL('UPDATE articles SET title=?,body=?,tags=? WHERE id=?',title,content,tags,id);}
   return json(res,200,{ok:true});
  }
  if(p==='/api/leads'&&m==='GET')return json(res,200,readSQL('SELECT * FROM leads ORDER BY id DESC'));
  const lead=p.match(/^\/api\/leads\/(\d+)$/);
  if(lead&&m==='PUT'){
   const b=await body(req);if(!['New','In progress','Resolved'].includes(b.status))return fail(res,400,'Invalid status.');
   const r=runSQL('UPDATE leads SET status=? WHERE id=?',b.status,Number(lead[1]));return r.changes?json(res,200,{ok:true}):fail(res,404,'Lead not found.');
  }
  if(p==='/api/leads.csv'&&m==='GET'){
   const rows=readSQL('SELECT name,email,message,status,created FROM leads ORDER BY id DESC');
   return respond(res,200,['Name,Email,Message,Status,Created',...rows.map(r=>Object.values(r).map(csvCell).join(','))].join('\r\n'),'text/csv; charset=utf-8',{'Content-Disposition':'attachment; filename="relaydesk-leads.csv"'});
  }
  return fail(res,404,'Not found.');
 }catch(e){if(!res.headersSent&&!res.destroyed)fail(res,e.status||500,e.status?e.message:'Unexpected server error.');if(!e.status)console.error(e);}
});
setInterval(()=>{const t=Date.now();for(const [k,v] of sessions)if(v<t)sessions.delete(k);for(const[k,v] of rate)if(t-v.start>60000)rate.delete(k);},60000).unref();
server.listen(port,host,()=>console.log('RelayDesk running on http://'+host+':'+server.address().port));
