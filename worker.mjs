// Cloudflare Workers + D1 deployment of the RelayDesk API.
const DAY=86400000, encoder=new TextEncoder();
const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
const clean=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const safeEqual=(a,b)=>{let n=0;for(let i=0;i<a.length;i++)n|=a[i]^b[i];return n===0;};
function terms(s){return new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(x=>!['the','and','how','what','where','can','for','you','with','this','are','your','does','from'].includes(x))||[]);}
function match(q,articles){let best=null,score=0;for(const a of articles){const title=terms(a.title+' '+a.tags),body=terms(a.body);let n=0;for(const word of terms(q)){if(title.has(word))n+=3;else if(body.has(word))n+=1;}if(n>score){score=n;best=a;}}return score>=3?best:null;}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
const baseHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':'no-store'};
function json(status,data,headers={}){return Response.json(data,{status,headers:{...baseHeaders,...headers}});}
const fail=(status,error)=>json(status,{error});
async function body(req){const reader=req.body?.getReader();let size=0,chunks=[];if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw Object.assign(Error('Request too large'),{status:413});}chunks.push(value);}}try{const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}const x=JSON.parse(new TextDecoder().decode(bytes)||'{}');if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x;}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}}
const cookie=(value,age,secure)=>'relay_session='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
async function route(req,env){const url=new URL(req.url),p=url.pathname,m=req.method,secure=url.protocol==='https:';
 const db=env.DB,statement=(s,...args)=>db.prepare(s).bind(...args),all=async(s,...a)=>(await statement(s,...a).all()).results,first=(s,...a)=>statement(s,...a).first(),run=(s,...a)=>statement(s,...a).run();
 if(p==='/sitemap.xml'&&m==='GET')return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+url.origin+'/landing</loc></url></urlset>',{headers:{'Content-Type':'application/xml','Cache-Control':'public, max-age=3600'}});
 if(!p.startsWith('/api/')){const asset=await env.ASSETS.fetch(req);const res=new Response(asset.body,asset);for(const [k,v] of Object.entries(baseHeaders))res.headers.set(k,v);res.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors "+(p==='/widget.html'||p==='/widget'?'*':"'none'"));return res;}
 if(p==='/api/health'&&m==='GET'){await first('SELECT 1');return json(200,{ok:true});}
 const invalidOrigin=()=>req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.has('origin')&&req.headers.get('origin')!==url.origin);
 async function limit(key,max){const now=Math.floor(Date.now()/60000),ip=env.CLIENT_IP||req.headers.get('CF-Connecting-IP')||'local';const k=key+':'+hex(await digest(ip));const r=await first('INSERT INTO rate_limits(key,window,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count',k,now);return r.count<=max;}
 if(p==='/api/login'&&m==='POST'){
  if(invalidOrigin())return fail(403,'Invalid origin.');
  if(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<24)return fail(503,'Workspace is not configured.');
  if(!await limit('login',8))return fail(429,'Too many attempts. Try again in a minute.');
  const {password}=await body(req);if(typeof password!=='string'||password.length>512||!safeEqual(await digest(password),await digest(env.ADMIN_PASSWORD)))return fail(401,'Incorrect password.');
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));await db.batch([statement('DELETE FROM sessions WHERE expires<?',Date.now()),statement('DELETE FROM rate_limits WHERE window<?',Math.floor((Date.now()-DAY)/60000)),statement('INSERT INTO sessions(token,expires) VALUES(?,?)',hex(await digest(token)),Date.now()+DAY/2)]);
  return json(200,{ok:true},{'Set-Cookie':cookie(token,43200,secure)});
 }
 if(p==='/api/ask'&&m==='POST'){
  if(!await limit('ask',60))return fail(429,'Please wait before asking another question.');const q=clean((await body(req)).question,800);if(!q)return fail(400,'Enter a question.');const a=match(q,await all('SELECT title,body,tags FROM articles'));await run('INSERT INTO events(matched) VALUES(?)',a?1:0);return json(200,a?{matched:true,answer:a.body,source:a.title}:{matched:false,answer:'I couldn’t find an answer in the help center. Leave your details and our team can help.'});
 }
 if(p==='/api/contact'&&m==='POST'){
  if(!await limit('contact',12))return fail(429,'Please wait before submitting again.');const b=await body(req),name=clean(b.name,120),email=clean(b.email,254),message=clean(b.message,2000);if(!name||!message||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail(400,'Enter a name, valid email and message.');const r=await run('INSERT INTO leads(name,email,message) VALUES(?,?,?)',name,email,message);return json(201,{ok:true,id:r.meta.last_row_id});
 }
 const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('relay_session='))?.slice(14);
 if(!token||!/^[0-9a-f]{64}$/.test(token))return fail(401,'Sign in required.');const tokenHash=hex(await digest(token));if(!await first('SELECT token FROM sessions WHERE token=? AND expires>?',tokenHash,Date.now()))return fail(401,'Sign in required.');
 if(!['GET','HEAD'].includes(m)&&invalidOrigin())return fail(403,'Invalid origin.');
 if(p==='/api/session'&&m==='GET')return json(200,{ok:true});
 if(p==='/api/logout'&&m==='POST'){await run('DELETE FROM sessions WHERE token=?',tokenHash);return json(200,{ok:true},{'Set-Cookie':cookie('',0,secure)});}
 if(p==='/api/dashboard'&&m==='GET'){const [a,l,e,recent]=await db.batch([statement('SELECT COUNT(*) n FROM articles'),statement("SELECT COUNT(*) n,COALESCE(SUM(status='New'),0) fresh FROM leads"),statement('SELECT COUNT(*) n,COALESCE(SUM(matched),0) matched FROM events'),statement('SELECT id,name,email,status,created FROM leads ORDER BY id DESC LIMIT 5')]);return json(200,{articles:a.results[0].n,leads:l.results[0].n,newLeads:l.results[0].fresh,questions:e.results[0].n,matched:e.results[0].matched,recent:recent.results});}
 if(p==='/api/articles'&&m==='GET')return json(200,await all('SELECT * FROM articles ORDER BY id DESC'));
 if(p==='/api/articles'&&m==='POST'){const b=await body(req),title=clean(b.title,160),content=clean(b.body,8000),tags=clean(b.tags,500);if(!title||!content)return fail(400,'Title and answer are required.');const r=await run('INSERT INTO articles(title,body,tags) VALUES(?,?,?)',title,content,tags);return json(201,{id:r.meta.last_row_id});}
 const article=p.match(/^\/api\/articles\/(\d+)$/);if(article&&['PUT','DELETE'].includes(m)){const id=Number(article[1]);let r;if(m==='DELETE')r=await run('DELETE FROM articles WHERE id=?',id);else{const b=await body(req),title=clean(b.title,160),content=clean(b.body,8000),tags=clean(b.tags,500);if(!title||!content)return fail(400,'Title and answer are required.');r=await run('UPDATE articles SET title=?,body=?,tags=? WHERE id=?',title,content,tags,id);}return r.meta.changes?json(200,{ok:true}):fail(404,'Article not found.');}
 if(p==='/api/leads'&&m==='GET')return json(200,await all('SELECT * FROM leads ORDER BY id DESC'));
 const lead=p.match(/^\/api\/leads\/(\d+)$/);if(lead&&m==='PUT'){const {status}=await body(req);if(!['New','In progress','Resolved'].includes(status))return fail(400,'Invalid status.');const r=await run('UPDATE leads SET status=? WHERE id=?',status,Number(lead[1]));return r.meta.changes?json(200,{ok:true}):fail(404,'Lead not found.');}
 if(p==='/api/leads.csv'&&m==='GET'){const rows=await all('SELECT name,email,message,status,created FROM leads ORDER BY id DESC');return new Response(['Name,Email,Message,Status,Created',...rows.map(r=>Object.values(r).map(csvCell).join(','))].join('\r\n'),{headers:{...baseHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="relaydesk-leads.csv"'}});}
 return fail(404,'Not found.');
}
export default {async fetch(req,env){try{return await route(req,env);}catch(e){if(e.status)return fail(e.status,e.message);console.error(e);return fail(500,'Unexpected server error.');}}};
