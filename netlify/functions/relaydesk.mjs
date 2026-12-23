import pg from 'pg';
import worker from '../../worker.mjs';
import {postgresAdapter} from '../postgres-adapter.mjs';

let pool;
export const config={path:['/api/*','/sitemap.xml']};
export default async function handler(request,context){
  if(new URL(request.url).pathname==='/sitemap.xml')return worker.fetch(request,{});
  const connectionString=globalThis.Netlify?.env?.get('NETLIFY_DB_URL')||process.env.NETLIFY_DB_URL;
  if(!connectionString)return Response.json({error:'Workspace database is not configured.'},{status:503,headers:{'Cache-Control':'no-store'}});
  pool??=new pg.Pool({connectionString,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:5000});
  return worker.fetch(request,{DB:postgresAdapter(pool),ADMIN_PASSWORD:globalThis.Netlify?.env?.get('ADMIN_PASSWORD')||process.env.ADMIN_PASSWORD,CLIENT_IP:context.ip||'unknown'});
}
