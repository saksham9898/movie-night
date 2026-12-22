import {DatabaseSync} from "node:sqlite";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import app from "../worker/index.js";
const db=new DatabaseSync(process.env.MOVIE_DB||"local.sqlite");
if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='movie_trips'").get())
  db.exec(readFileSync("drizzle/0000_trips.sql","utf-8"));
const DB={prepare(query){
  const stmt=db.prepare(query);
  return {bind(...args){return {run:()=>({meta:stmt.run(...args)}),first:()=>stmt.get(...args)}}}
}};
const arg=(name,fallback)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:fallback;
const port=Number(arg("--port",process.env.PORT||3000));
const host=arg("--host","127.0.0.1");
createServer(async(req,res)=>{
  try{
    const chunks=[];
    for await(const chunk of req) chunks.push(chunk);
    const request=new Request('http://localhost'+req.url,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(chunks):undefined});
    const response=await app.fetch(request,{DB});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(await response.text());
  }catch{res.writeHead(500);res.end('Request failed.')}
}).listen(port,host,()=>console.log('Listening on http://'+host+':'+port));
