// Translate the shared SQL API's D1-style statements to the PostgreSQL driver.
// Only fixed, application-owned SQL is translated; values are always bound separately.
function normalizeSQL(sql){
  let index=0;
  let statement=sql.replace(/\?/g,()=>'$'+(++index))
    .replace(/COALESCE\(SUM\(status='New'\),0\)/g,"COUNT(*) FILTER (WHERE status='New')")
    .replace(/\bwindow\b/g,'window_start')
    .replace(/WHEN window_start=excluded\.window_start THEN count\+1/,'WHEN rate_limits.window_start=excluded.window_start THEN rate_limits.count+1');
  if(/^INSERT INTO (articles|leads)\(/.test(statement))statement+=' RETURNING id';
  return statement;
}
const normalizeRow = row => Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='bigint'?Number(value):(['n','fresh','matched'].includes(key)&&typeof value==='string'&&/^\d+$/.test(value)?Number(value):value)]));
export function postgresAdapter(pool){
  function prepare(sql){return {bind(...params){const query=normalizeSQL(sql);
    const execute=async(client=pool)=>{
      const result=await client.query(query,params);
      return {results:(result.rows||[]).map(normalizeRow),meta:{changes:result.rowCount??result.affectedRows??0,last_row_id:result.rows?.[0]?.id??0}};
    };
    return {execute,all:()=>execute(),first:async()=>((await execute()).results[0]??null),run:()=>execute()};
  }};}
  async function batch(statements){
    const client=await pool.connect();
    try{await client.query('BEGIN');const results=[];for(const s of statements)results.push(await s.execute(client));await client.query('COMMIT');return results;}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  }
  return {prepare,batch};
}
