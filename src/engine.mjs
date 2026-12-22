// All data and scores stay in the Worker. A search returns only a few matches.
export function fold(s){
  return s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}\p{M}]/gu,'');
}
// Well-reviewed films at any level of fame can be revealed. The group decides in
// person whether a popular pick is new to enough people.
export function finalists(rows){
  // Require enough ratings in each language to trust the match.
  return rows.flatMap((r,i)=>r[12]&&r[9]>=666&&r[11]>=(r[3]==='en'?200:6)?[i]:[]);
}
export function makeEngine(legacy,lookup,seeds,finals,read){
  const cache=new Map(), clamp=x=>Math.max(0,Math.min(1,x));
  function movie(i){
    if(cache.has(i))return cache.get(i);
    const [title,year,imdb,language,minutes,genres,director,cast,synopsis,q,pop,n,role,encoded,pos]=read(i);
    const info={title,year,imdb,language,minutes,genres,director,cast,synopsis,...legacy[i]};
    const vec=Float32Array.from({length:72},(_,k)=>{
      const x=encoded?encoded.charCodeAt(k)-64:0;
      return x*Math.abs(x)/784;
    });
    const row={info,pos,role,vec,quality:clamp((q-660)/110),fame:pop/100,
      ratings:n,support:n/(n+120),tags:info.genres.split(' '),
      directors:(info.director||'').split(', ').filter(Boolean),key:fold(title.replace(/ \(\d{4}\)$/,''))};
    if(cache.size>=3600)cache.delete(cache.keys().next().value);
    cache.set(i,row);
    return row;
  }
  function search(query){
    const term=fold(query.slice(0,100));
    if(!term)return [];
    const hits=[];
    for(let i=0;i<lookup.length;i++){
      const k=lookup[i].indexOf(term);
      if(k>=0)hits.push({i,priority:lookup[i].startsWith(term+'|')?0:k===0?1:2});
    }
    return hits.sort((a,b)=>a.priority-b.priority).slice(0,14).map(({i})=>{
      const {title,year,language,director}=movie(i).info;
      return {id:i,title,year,language,director};
    });
  }
  function idFor(title){
    if(typeof title!=='string'||title.length>400)return -1;
    const key=fold(title)+'|';
    return lookup.findIndex((x,i)=>x.startsWith(key)&&movie(i).info.title===title);
  }
  // Credits list co-directors in no fixed order.
  const sharedDirectors=(a,b)=>a.directors.filter(d=>b.directors.includes(d));
  function compare(a,b){
    let ratings=0,story=0,common=0;
    for(let j=0;j<32;j++)ratings+=a.vec[j]*b.vec[j];
    for(let j=32;j<72;j++)story+=a.vec[j]*b.vec[j];
    for(const t of a.tags)if(b.tags.includes(t))common++;
    const genres=common/Math.sqrt(a.tags.length*b.tags.length);
    const director=sharedDirectors(a,b).length?1:0;
    // Transfer unreliable MovieLens weight to plot and genre evidence.
    const w=.45*Math.sqrt(a.support*b.support);
    return clamp(w*ratings+(.715-.7*w)*story+(.245-.3*w)*genres+.04*director);
  }
  const similarity=(i,j)=>i===j?1:compare(movie(i),movie(j));
  const picks=p=>p.picks??(p.pick==null?[]:[p.pick]);
  function nominated(s,used){
    // Rotate the first turn across rounds. One suggestion per player per pass.
    const chosen=[], blocked=new Set(used.map(i=>movie(i).key));
    const lists=s.players.map(p=>picks(p).values());
    let active=true;
    while(active&&chosen.length<4){
      active=false;
      for(let j=0;j<lists.length&&chosen.length<4;j++){
        const list=lists[(j+s.rounds.length*4)%lists.length];
        for(const i of list){
          const m=movie(i);
          if(!m.info.language||blocked.has(m.key))continue;
          blocked.add(m.key);chosen.push(i);active=true;break;
        }
      }
    }
    return chosen;
  }
  // Keep the strongest local evidence, with shrinkage for weak matches.
  function score(m,history,ballots){
    const neighbors=[];
    for(let j=0;j<history.length;j++){
      const sim=compare(m,history[j]);
      if(sim<=.05||(neighbors.length===7&&sim<=neighbors[6].sim))continue;
      const item={j,sim,weight:sim*sim};
      let k=neighbors.length;
      while(k&&neighbors[k-1].sim<sim)k--;
      neighbors.splice(k,0,item);
      if(neighbors.length>7)neighbors.pop();
    }
    let sum=0,low=1;
    for(const votes of ballots){
      let like=0,weight=.18;
      for(const {j,weight:w} of neighbors){
        const v=votes[j];
        if(!v.fatigue){
          like+=w*v.value;
          weight+=w;
        }
      }
      const fit=like/weight;
      sum+=fit;
      low=Math.min(low,fit);
    }
    return .68*sum/ballots.length+.32*low;
  }
  // Screen out serial installments and filmed shows from the final list.
  const serial=/\b(part|chapter|episode)\s+(\d+|[ivx]+)\b| (II|III|IV|[2-9])$|doctor who:|whole bloody affair|primal: tales|mission: impossible|scooby|barbie:|\b(II|III|IV):/i;
  const standalone=/^(Big Hero 6|District 9|Super 8|The Trial of the Chicago 7)$/;
  const show=/stadium tour|live at|concert|bo burnham|louis c\.k\.|bill burr|dave chappelle|john mulaney|hannah gadsby|george carlin|eddie izzard|biswa kalyan|metallica/i;
  const screened=title=>show.test(title)||(serial.test(title)&&!standalone.test(title));
  function select(s,final=false,{exclude=[],context=[],count=5}={}){
    const used=s.rounds.flat(),history=used.map(movie);
    const ballots=s.players.map(p=>used.map(i=>p.votes[i]));
    const chosen=final?context.slice():nominated(s,used);
    // Deliberately cross eras and genres before the first taste evidence.
    if(!used.length&&!final){
      const opening=['Inception','The Hangover','The Godfather','3 Idiots','Get Out','Titanic','Coco',
        'Mad Max: Fury Road','Dilwale Dulhania Le Jayenge','Knives Out','The Matrix','Whiplash',
        'The Truman Show','Zindagi Na Milegi Dobara','The Dark Knight','La La Land','Alien','Dangal',
        'The Grand Budapest Hotel','The Shawshank Redemption','Arrival','Shrek','Pulp Fiction','Toy Story',
        'Sholay','Andhadhun','PK','Kabhi Khushi Kabhie Gham'];
      const preferred=opening.map(idFor).filter(i=>i>=0&&movie(i).role==='seed');
      for(const i of preferred){
        const lang=movie(i).info.language;
        if(chosen.filter(j=>movie(j).info.language===lang).length>=(lang==='hi'?4:16))continue;
        if(!chosen.includes(i))chosen.push(i);
        if(chosen.length===20)return chosen;
      }
    }
    const excluded=new Set(history.concat(chosen.map(movie),exclude.map(movie)).map(m=>m.key));
    const pool=[];
    for(const i of final?finals:seeds){
      const m=movie(i);
      if(excluded.has(m.key))continue;
      if(final&&screened(m.info.title))continue;
      const fit=score(m,history,ballots);
      const trust=Math.min(1,m.ratings/(m.info.language==='en'?1000:20));
      const value=final ? .65*fit+.22*m.quality+.08*trust : .30*fit+.20*m.quality+.42*m.fame;
      pool.push({i,m,value,overlap:0});
    }
    let added=0;
    const decades=new Map();
    // Keep the top match unchanged. Diversify subsequent slots within a batch.
    const primary=new Set(),covered=new Set();
    const limit=final?context.length+count:20;
    while(chosen.length<limit){
      while(added<chosen.length){
        const recent=movie(chosen[added++]);
        primary.add(recent.tags[0]);
        for(const tag of recent.tags)covered.add(tag);
        const decade=Math.floor(recent.info.year/10);
        decades.set(decade,(decades.get(decade)||0)+1);
        for(const x of pool)x.overlap=Math.max(x.overlap,compare(x.m,recent));
      }
      const hindi=chosen.filter(i=>movie(i).info.language==='hi').length;
      let best=null,high=-Infinity;
      for(const x of pool){
        const hi=x.m.info.language==='hi';
        if(excluded.has(x.m.key))continue;
        if(hi&&hindi>=(final?Math.floor(chosen.length/5)+1:4))continue;
        const bonus=hi&&hindi<Math.floor((chosen.length+1)/5)?(final ? .12 : 1):0;
        const era=decades.get(Math.floor(x.m.info.year/10))||0;
        const variety=final&&chosen.length
          ? (primary.has(x.m.tags[0])?0:.10)+(x.m.tags.some(t=>!covered.has(t)) ? .045 : 0)
          : 0;
        const rating=x.value+bonus+variety-Math.min(4,era)*(final ? .028 : .021)-(final ? .29 : .40)*x.overlap;
        if(rating>high){best=x;high=rating}
      }
      if(!best)break;
      chosen.push(best.i);excluded.add(best.m.key);
    }
    return final?chosen.slice(context.length):chosen;
  }
  // Rarest first. The last four are too common to explain a match by themselves.
  const distinctive=['western','music','war','horror','animation','history','mystery','family','fantasy','sci-fi','crime','romance','adventure'];
  const common=['action','thriller','comedy','drama'];
  function sameAudience(a,b){
    let ratings=0;
    for(let j=0;j<32;j++)ratings+=a.vec[j]*b.vec[j];
    return ratings>=.6&&Math.min(a.ratings,b.ratings)>=500;
  }
  // Use the most telling link to one of the three closest films this player liked.
  function reason(s,p,i){
    const target=movie(i);
    const close=s.rounds.flat().filter(j=>p.votes[j]?.value===1)
      .map(j=>({film:movie(j),sim:similarity(j,i)})).filter(x=>x.sim>.26)
      .sort((a,b)=>b.sim-a.sim).slice(0,3).map(x=>x.film);
    const shared=(film,list)=>list.filter(t=>film.tags.includes(t)&&target.tags.includes(t)).slice(0,2).join(' and ');
    const links=[
      film=>{
        const names=sharedDirectors(film,target).join(' and ');
        return names&&'Both films were directed by '+names+'.';
      },
      film=>{
        const tags=shared(film,distinctive);
        return tags&&'Both films are tagged '+tags+'.';
      },
      film=>sameAudience(film,target)&&'People who like one tend to like the other.',
      film=>{
        const tags=shared(film,common);
        return tags&&'Both films are tagged '+tags+'.';
      }
    ];
    for(const link of links)for(const film of close){
      const text=link(film);
      if(text)return 'You liked '+film.info.title+'. '+text;
    }
    return close.length?'Your closest match among the films you liked is '+close[0].info.title+'.':'';
  }
  return {movie,similarity,picks,search,idFor,select,reason};
}
