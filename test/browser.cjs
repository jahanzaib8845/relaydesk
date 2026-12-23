const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const {spawn}=require('node:child_process');
const {mkdirSync}=require('node:fs');
const path=require('node:path');
const folder=path.join(__dirname,'..','test-results');
mkdirSync(folder,{recursive:true});
(async()=>{
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',DB_PATH:':memory:',ADMIN_PASSWORD:'browser-test-5492',SEED_DEMO:'1'}});
 let browser;try{
 const base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Startup timeout')),5000);child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1]);}});child.on('exit',reject);});
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:folder,size:{width:1280,height:800}}});
 const page=await context.newPage();const errors=[];page.on('pageerror',x=>errors.push(x.message));
 await page.goto(base);if(process.env.SHOWCASE!=='1'){await page.getByLabel('Workspace password').fill('wrong-password');await page.getByRole('button',{name:'Sign in'}).click();await page.getByText('Incorrect password.').waitFor();assert.equal(await page.locator('#workspace').isVisible(),false);}
 await page.getByLabel('Workspace password').fill('browser-test-5492');await page.getByRole('button',{name:'Sign in'}).click();await page.getByText('Knowledge articles').waitFor();await page.waitForTimeout(process.env.SHOWCASE==='1'?5000:600);await page.screenshot({path:path.join(folder,'01-overview.png')});
 await page.getByRole('button',{name:'New article'}).click();await page.getByLabel('Title',{exact:true}).fill('Refund policy');await page.getByLabel('Answer',{exact:true}).fill('Refund requests can be submitted within 14 days.');await page.getByLabel('Search keywords').fill('refund, returns');if(process.env.SHOWCASE==='1')await page.waitForTimeout(2500);await page.getByRole('button',{name:'Save article'}).click();await page.getByRole('heading',{name:'Refund policy'}).waitFor();await page.waitForTimeout(process.env.SHOWCASE==='1'?4500:700);await page.screenshot({path:path.join(folder,'02-knowledge.png')});
 await page.getByRole('button',{name:'Widget setup'}).click();const frame=page.frameLocator('iframe');await frame.getByLabel('Your question').fill('How do I request a refund?');await frame.getByRole('button',{name:'Send',exact:true}).click();await frame.getByText('Refund requests can be submitted within 14 days.').waitFor();await page.waitForTimeout(process.env.SHOWCASE==='1'?5000:800);await page.screenshot({path:path.join(folder,'03-widget.png')});
 await frame.getByRole('button',{name:'Contact support'}).click();await frame.getByLabel('Name',{exact:true}).fill('Sam Taylor');await frame.getByLabel('Email',{exact:true}).fill('sam@example.com');await frame.getByLabel('How can we help?').fill('Please help me with a return.');if(process.env.SHOWCASE==='1')await page.waitForTimeout(2000);await frame.getByRole('button',{name:'Send message'}).click();await frame.getByText('Your message has been sent',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Lead inbox'}).click();await page.getByText('Sam Taylor',{exact:true}).waitFor();if(process.env.SHOWCASE==='1')await page.waitForTimeout(3000);await page.getByLabel('Status for Sam Taylor').selectOption('Resolved');await page.getByText('Status updated.').waitFor();await page.waitForTimeout(process.env.SHOWCASE==='1'?4000:600);await page.screenshot({path:path.join(folder,'04-inbox.png')});const download=page.waitForEvent('download');await page.getByRole('link',{name:'Export CSV'}).click();assert.equal((await download).suggestedFilename(),'relaydesk-leads.csv');
 await page.reload();await page.getByText('Knowledge articles').waitFor();
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Knowledge base'}).click();await page.getByRole('heading',{name:'Refund policy'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);await page.getByRole('button',{name:'Sign out'}).waitFor();await page.screenshot({path:path.join(folder,'05-mobile.png')});if(process.env.SHOWCASE==='1')await page.waitForTimeout(4500);
 await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Welcome back'}).waitFor();assert.deepEqual(errors,[]);
 await context.close();const v=await page.video().path();console.log('Browser flow PASSED; recording '+v);console.log('Screenshots saved:',folder);
 }finally{await browser?.close();child.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
