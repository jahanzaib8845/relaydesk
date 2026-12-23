import { readFile,writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
execFileSync(process.execPath,['--check','netlify/functions/relaydesk.mjs'],{stdio:'inherit'});
// Netlify's verified production origin is not a credential. Only use HTTPS.
const origin = process.env.URL ? new URL(process.env.URL).origin : null;
if(origin?.startsWith('https://') && process.env.CONTEXT==='production'){
  const path='public/landing.html';
  let html=await readFile(path,'utf8');
  html=html.replace('</head>',`<link rel="canonical" href="${origin}/landing"><meta property="og:url" content="${origin}/landing"></head>`);
  await writeFile(path,html);
  const robots='User-agent: *\nAllow: /landing\nDisallow: /api/\nDisallow: /widget\nSitemap: '+origin+'/sitemap.xml\n';
  await writeFile('public/robots.txt',robots);
}
