export function makeSimilarity(movies){
  const features=['themes','style','genres','directors','companies'];
  const weights=[.25,.30,.15,.2,.1];
  const channels=features.map((key,j)=>{
    const sets=movies.map(m=>new Set(m[key].split(' ').filter(Boolean)));
    const counts=new Map();
    for(const row of sets) for(const t of row)counts.set(t,(counts.get(t)||0)+1);
    const idf=t=>(1+Math.log((1+movies.length)/(1+counts.get(t))))**2;
    const norm=sets.map(row=>Math.sqrt([...row].reduce((n,t)=>n+idf(t),0)));
    return (i,k)=>{
      let common=0;
      for(const t of sets[i]) if(sets[k].has(t))common+=j<2?idf(t):1;
      return j<2?common/(norm[i]*norm[k]||1):common/(sets[i].size+sets[k].size-common||1);
    };
  });
  const cache=new Map();
  function similarity(i,k){
    const key=Math.min(i,k)*movies.length+Math.max(i,k);
    if(!cache.has(key))cache.set(key,channels.reduce((sum,f,j)=>sum+weights[j]*f(i,k),0));
    return cache.get(key);
  }
  return similarity;
}
