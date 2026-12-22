const assets=ASSETS;
export default {async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(path!=='/api/trip'){
    const file=assets[path==='/'?'/index.html':path];
    if(!file)return new Response('Not found',{status:404});
    return new Response(file.body,{headers:{'Content-Type':file.type+';charset=utf-8','Referrer-Policy':'no-referrer','Cache-Control':'no-store'}});
  }
  const db=env.DB;
  return api(req,{
    insert:async(id,payload)=>(await db.prepare('INSERT INTO movie_trips(id,version,payload) VALUES (?,0,?) ON CONFLICT(id) DO NOTHING').bind(id,payload).run()).meta.changes===1,
    get:id=>db.prepare('SELECT version,payload FROM movie_trips WHERE id=?').bind(id).first(),
    update:async(id,version,payload)=>(await db.prepare('UPDATE movie_trips SET payload=?,version=version+1 WHERE id=? AND version=?').bind(payload,id,version).run()).meta.changes===1
  },env.MOVIE_HOST_EMAIL);
}};
