const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>{const d=new Date(v.replace(' ','T')+'Z');return Number.isNaN(+d)?v:d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});};
let view='overview',articles=[],editing=null,noticeTimer;
async function api(url,method='GET',data){const r=await fetch(url,{method,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});let v;try{v=await r.json()}catch{throw Error('The server did not return a valid response.')}if(!r.ok)throw Error(v.error||'Request failed.');return v;}
function notice(message,bad=false){clearTimeout(noticeTimer);$('notice').textContent=message;$('notice').classList.toggle('bad',bad);$('notice').hidden=false;noticeTimer=setTimeout(()=>$('notice').hidden=true,5000);}
function status(v){return '<span class="status '+(v==='New'?'open':v==='In progress'?'progress':'')+'">'+esc(v)+'</span>';}
function table(rows,detail=false){if(!rows.length)return '<p class="empty">No customer messages yet. New inquiries will appear here.</p>';return '<div class="table-wrap"><table><thead><tr><th>Customer</th>'+(detail?'<th>Message</th>':'')+'<th>Status</th><th>Date</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><strong>'+esc(r.name)+'</strong><div class="muted small">'+esc(r.email)+'</div></td>'+(detail?'<td><div class="message">'+esc(r.message)+'</div></td>':'')+'<td>'+(detail?'<select aria-label="Status for '+esc(r.name)+'" data-lead="'+r.id+'">'+['New','In progress','Resolved'].map(s=>'<option '+(r.status===s?'selected':'')+'>'+s+'</option>').join('')+'</select>':status(r.status))+'</td><td>'+esc(date(r.created))+'</td></tr>').join('')+'</tbody></table></div>';}
function signedIn(){$('login').hidden=true;$('workspace').hidden=false;load('overview');}
function signedOut(){$('workspace').hidden=true;$('login').hidden=false;$('password').value='';}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();$('login-error').textContent='';const btn=e.submitter;btn.disabled=true;try{await api('/api/login','POST',{password:$('password').value});signedIn();}catch(err){$('login-error').textContent=err.message;}finally{btn.disabled=false;}});
$('logout').addEventListener('click',async()=>{try{await api('/api/logout','POST',{});signedOut();}catch(e){notice(e.message,true);}});
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>load(b.dataset.view)));
$('header-action').addEventListener('click',()=>openArticle());
async function load(next){
 view=next;$('notice').hidden=true;
 document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-current',b.dataset.view===view?'page':'false');});
 $('view-title').textContent={overview:'Overview',knowledge:'Knowledge base',inbox:'Lead inbox',widget:'Widget setup'}[view];
 $('header-action').hidden=!['knowledge','overview'].includes(view);
 $('content').innerHTML='<div class="panel empty">Loading…</div>';
 try{
  if(view==='overview'){
   const d=await api('/api/dashboard');if(view!==next)return;
   const metrics=[['Knowledge articles',d.articles,'Available to customers'],['Questions received',d.questions,'Total widget queries'],['Match rate',d.questions?Math.round(d.matched/d.questions*100)+'%':'—','Found in knowledge base'],['New leads',d.newLeads,'Waiting for a response']];
   $('content').innerHTML='<div class="hero"><div><h2>Make helpful answers easier to find.</h2><p>Keep your knowledge base up to date and track the questions and inquiries coming from your website.</p></div><button class="secondary" id="preview">Preview widget</button></div><div class="metrics">'+metrics.map(m=>'<div class="metric"><div class="muted">'+m[0]+'</div><div class="value">'+m[1]+'</div><div class="small muted">'+m[2]+'</div></div>').join('')+'</div><div class="panel"><div class="section-head"><h2>Recent inquiries</h2><button id="all-leads" class="secondary">View inbox</button></div>'+table(d.recent)+'</div>';
   $('preview').onclick=()=>load('widget');$('all-leads').onclick=()=>load('inbox');
  }else if(view==='knowledge'){
   articles=await api('/api/articles');if(view!==next)return;
   $('content').innerHTML='<div class="panel"><div class="section-head"><div><h2>Help articles</h2><p class="muted small">Answers customers can find from your website.</p></div></div><div class="toolbar"><input type="search" id="search-articles" aria-label="Search articles" placeholder="Search articles…"></div><div id="article-list" class="articles"></div></div>';
   $('search-articles').oninput=renderArticles;renderArticles();
  }else if(view==='inbox'){
   const leads=await api('/api/leads');if(view!==next)return;
   $('content').innerHTML='<div class="panel"><div class="section-head"><div><h2>Customer inquiries</h2><p class="muted small">'+leads.length+' total inquiries</p></div><a class="secondary" href="/api/leads.csv" download>Export CSV</a></div>'+table(leads,true)+'</div>';
   document.querySelectorAll('[data-lead]').forEach(s=>s.onchange=async()=>{s.disabled=true;try{await api('/api/leads/'+s.dataset.lead,'PUT',{status:s.value});notice('Status updated.');}catch(e){notice(e.message,true);await load('inbox');}finally{s.disabled=false;}});
  }else {
   const code='<script src="'+location.origin+'/widget.js" defer></script>';
   $('content').innerHTML='<div class="setup"><div class="panel"><h2>Install on your website</h2><p class="muted">Copy this script into the HTML page where you want the support launcher to appear.</p><pre class="code">'+esc(code)+'</pre><button class="primary" id="copy-code">Copy embed code</button><p class="muted small" id="copy-status"></p><hr><h3>Preview</h3><p class="muted small">Ask a question using an existing article. When an answer is missing, the widget offers a contact form.</p></div><iframe title="Website support widget preview" src="/widget.html"></iframe></div>';
   $('copy-code').onclick=async()=>{try{await navigator.clipboard.writeText(code);$('copy-status').textContent='Copied to clipboard.';}catch{$('copy-status').textContent='Select and copy the script above.';}};
  }
 }catch(err){if(view===next){$('content').innerHTML='<div class="panel empty">'+esc(err.message)+'</div>';if(err.message==='Sign in required.')signedOut();}}
}
function renderArticles(){const q=$('search-articles').value.toLowerCase().trim(),rows=articles.filter(a=>(a.title+' '+a.body+' '+a.tags).toLowerCase().includes(q));$('article-list').innerHTML=rows.length?rows.map(a=>'<article class="article"><h3>'+esc(a.title)+'</h3><p>'+esc(a.body)+'</p><div class="tags">'+a.tags.split(',').map(t=>t.trim()).filter(Boolean).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</div><div class="actions"><button class="secondary" data-edit="'+a.id+'">Edit</button><button class="danger" data-delete="'+a.id+'">Delete</button></div></article>').join(''):'<p class="empty">No articles match your search.</p>';document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openArticle(articles.find(a=>a.id===Number(b.dataset.edit))));document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this article? Customers will no longer find this answer.'))return;try{await api('/api/articles/'+b.dataset.delete,'DELETE');await load('knowledge');notice('Article deleted.');}catch(e){notice(e.message,true);}});}
function openArticle(a){editing=a?.id||null;$('dialog-title').textContent=editing?'Edit article':'New article';$('article-title').value=a?.title||'';$('article-body').value=a?.body||'';$('article-tags').value=a?.tags||'';$('article-error').textContent='';$('article-dialog').showModal();}
$('close-dialog').onclick=$('cancel-dialog').onclick=()=>$('article-dialog').close();
$('article-form').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{await api('/api/articles'+(editing?'/'+editing:''),editing?'PUT':'POST',{title:$('article-title').value,body:$('article-body').value,tags:$('article-tags').value});$('article-dialog').close();await load('knowledge');notice('Article saved.');}catch(e){$('article-error').textContent=e.message;}finally{btn.disabled=false;}};
api('/api/session').then(signedIn).catch(signedOut);
