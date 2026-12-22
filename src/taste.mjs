// Fit the full catalog once during assembly. Movie coordinates are independent
// of who votes, which films have appeared, and the current round.
export function fitSpace(count, similarity) {
  const distances = Array.from({length:count}, (_,i) =>
    Array.from({length:i}, (_,j) => 1 - similarity(i,j)));
  let points = distances.map((_,i) => [Math.cos(i*2.4),Math.sin(i*2.4),Math.sin(i*7.1)]);
  // Metric MDS by stress majorization with unit weights (SMACOF).
  for (let step=0; step<180; step++) {
    const next = points.map(() => [0,0,0]);
    for (let i=0; i<count; i++) for (let j=0; j<i; j++) {
      const a=points[i], b=points[j];
      const d=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
      const scale=distances[i][j]/(count*Math.max(1e-7,d));
      for (let k=0; k<3; k++) {
        const delta=(a[k]-b[k])*scale;
        next[i][k]+=delta;
        next[j][k]-=delta;
      }
    }
    points=next;
  }
  return points.map(row=>row.map(v=>Number(v.toFixed(5))));
}

// Cluster using the original similarities. Friends see only broad interest
// bands for groups of at least four films.
export function clusterFilms(ids, similarity) {
  const sets=ids.map(i=>[i]);
  const min=4;
  const target=Math.max(1,Math.min(Math.floor(ids.length/min),Math.round(Math.sqrt(ids.length))));
  const affinity=(x,g)=>g.reduce((sum,y)=>sum+(x===y?0:similarity(x,y)),0)/g.length;
  // Average linkage, then transfer the best fitting members of larger
  // groups into undersized clusters. The geometry stays unchanged.
  while (sets.length>target) {
    let best=-1, a, b;
    for(let i=0;i<sets.length;i++) for(let j=i+1;j<sets.length;j++){
      const left=sets[i],right=sets[j];
      const score=left.reduce((sum,x)=>sum+affinity(x,right),0)/left.length;
      if(score>best){best=score;a=i;b=j}
    }
    sets[a].push(...sets.splice(b,1)[0]);
  }
  for(const group of sets){
    while(group.length<min && ids.length>=min){
      let donor,index,best=-Infinity;
      for(const other of sets)if(other.length>min){
        other.forEach((x,j)=>{
          const gain=affinity(x,group)-affinity(x,other);
          if(gain>best){donor=other;index=j;best=gain}
        });
      }
      group.push(...donor.splice(index,1));
    }
  }
  return sets;
}
