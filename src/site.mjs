export default {async fetch(req,env){
  if(new URL(req.url).pathname!=='/api/trip')return new Response(PAGE,{headers:{'Content-Type':'text/html;charset=utf-8','Referrer-Policy':'no-referrer','Cache-Control':'no-store'}});
  const db=env.DB;
  return api(req,{
    insert:(id,payload)=>db.prepare('INSERT INTO movie_trips(id,version,payload) VALUES (?,0,?)').bind(id,payload).run(),
    get:id=>db.prepare('SELECT version,payload FROM movie_trips WHERE id=?').bind(id).first(),
    update:async(id,version,payload)=>(await db.prepare('UPDATE movie_trips SET payload=?,version=version+1 WHERE id=? AND version=?').bind(payload,id,version).run()).meta.changes===1
  });
}};
