"""Rebuild the offline catalog from the snapshots described in DATA.md."""
from pathlib import Path
import sys, json, re, zipfile
import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix, diags
from sklearn.utils.extmath import randomized_svd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

root = Path(sys.argv[1])
ml = root / 'ml-32m'
def factors(A, dim, power=.5):
    u, s, _ = randomized_svd(A, n_components=dim, n_iter=5, random_state=73)
    return normalize(u * s**power)

def rating_factors(u, i, r, count):
    """Describe who a film appeals to, separately from how good it is."""
    means = np.bincount(u,r)/np.maximum(1,np.bincount(u))
    A = csr_matrix((r-means[u].astype('float32'),(i,u)),shape=(count,max(u)+1))
    n = np.diff(A.indptr)
    # Without this, a weaker sequel looks like the opposite of its original.
    offset = np.asarray(A.sum(axis=1)).ravel()/(n+25)
    A.data -= np.repeat(offset,n).astype('float32')
    # Keep thinly rated films from steering the shared factors.
    energy = np.asarray(A.multiply(A).sum(axis=1)).ravel()
    A = csr_matrix(diags(1/np.sqrt(energy+1000)) @ A)
    print('Factoring',A.shape,A.nnz,flush=True)
    return n, factors(A,32,power=1)

def read_ratings(index):
    links = pd.read_csv(ml/'links.csv')
    items = np.full(links.movieId.max()+1,-1,'int32')
    items[links.movieId] = [index.get('tt%07d'%i,-1) for i in links.imdbId]
    print('Reading MovieLens…',flush=True)
    ratings = pd.read_csv(ml/'ratings.csv',usecols=['userId','movieId','rating'],
                          dtype={'userId':'int32','movieId':'int32','rating':'float32'})
    i = items[ratings.movieId]
    ok = i>=0
    return ratings.userId.to_numpy()[ok], i[ok], ratings.rating.to_numpy()[ok]

def positions(ratings, plot, genres):
    # Common axes for all rounds. Bound the radius, preserving direction.
    features = np.hstack([ratings*.85,plot,normalize(genres)*.8])
    features -= features.mean(axis=0)
    u, sing, _ = randomized_svd(features,n_components=3,n_iter=8,random_state=73)
    xyz = u*sing
    radius = np.linalg.norm(xyz,axis=1,keepdims=True)
    return xyz*.68/np.maximum(.68,radius)

# Six bits per component, with increasing precision around zero.
def encode(v):
    return ''.join(chr(64+round(28*np.sign(x)*np.sqrt(abs(x)))) for x in v)

def decode(text):
    x = np.array([ord(c)-64 for c in text],dtype=float)
    return x*abs(x)/784

def prepare():
    cols = 'id title original_language release_date runtime vote_average vote_count genres overview keywords imdb_id'.split()
    parts = []
    for frame in pd.read_csv(root/'asaniczka.zip', chunksize=25000, low_memory=False,
                             usecols=cols+['status','adult'], keep_default_na=False):
        keep = (frame.original_language.isin(['en','hi']) & (frame.status=='Released') &
                (frame.adult.astype(str).str.lower()=='false') & frame.release_date.between('1960','2026-12-22') &
                pd.to_numeric(frame.runtime, errors='coerce').between(60,250) &
                frame.imdb_id.str.fullmatch(r'tt\d{7,8}') & frame.title.ne('') & frame.genres.ne('') &
                ~frame.genres.str.contains('Documentary|TV Movie') & frame.overview.ne(''))
        parts.append(frame.loc[keep,cols])
    df = pd.concat(parts).sort_values('vote_count',ascending=False).drop_duplicates('imdb_id')
    old = pd.read_csv('src/credits.psv', sep='|')
    df = pd.concat([df[df.imdb_id.isin(old.imdb)], df.query("original_language=='en'").head(18000),
                    df.query("original_language=='hi'").head(2000)]).drop_duplicates('imdb_id').reset_index(drop=True)
    print(df.groupby('original_language').vote_count.describe(),flush=True)
    df.to_pickle(root/'meta.pkl')
    text = df.overview + ' ' + (df.keywords + ' ')*3
    X = TfidfVectorizer(min_df=3,max_df=.25,stop_words='english',sublinear_tf=True,dtype=np.float32).fit_transform(text)
    np.save(root/'plot.npy', factors(X,40))
    counts, ratings = rating_factors(*read_ratings(dict(zip(df.imdb_id,df.index))),len(df))
    np.save(root/'counts.npy',counts)
    np.save(root/'ratings.npy',ratings)

if __name__=='__main__' and not {'--cached','--ratings-only'} & set(sys.argv):
    prepare()

def credits():
    ids = set(pd.read_pickle(root/'meta.pkl').id)
    parts = []
    for df in pd.read_csv(zipfile.ZipFile(root/'av.zip').open('TMDB_all_movies.csv'),chunksize=12000,keep_default_na=False,
                          usecols=['id','cast','director','original_title']):
        parts.append(df[df.id.isin(ids)])
    df = pd.concat(parts).drop_duplicates('id').set_index('id')
    print("Credits",len(df))
    df.to_pickle(root/'credits.pkl')

if __name__=='__main__' and not {'--cached','--ratings-only'} & set(sys.argv):
    credits()

def write(out):
    for j in range(0,len(out),2000):
        chunk = out[j:j+2000]
        Path(f'model/catalog-{j//2000:02}.jsonl').write_text(''.join(
            json.dumps(x,ensure_ascii=False,separators=(',',':'))+'\n' for x in chunk))

def refresh_ratings():
    """Refit rating factors for the checked-in catalog. Needs only MovieLens."""
    out = [json.loads(x) for f in sorted(Path('model').glob('catalog-*.jsonl')) for x in f.read_text().splitlines()]
    active = [row for row in out if row[13]]
    counts, ratings = rating_factors(*read_ratings({row[2]:i for i,row in enumerate(active)}),len(active))
    plot = np.array([decode(row[13][32:]) for row in active])
    xyz = positions(ratings,plot,pd.Series([row[5] for row in active]).str.get_dummies(sep=' ').values)
    for row, n, v, pos in zip(active,counts,ratings,xyz):
        row[11] = int(n)
        row[13] = encode(v)+row[13][32:]
        row[14] = np.round(pos,4).tolist()
    write(out)

def export():
    df = pd.read_pickle(root/'meta.pkl').join(pd.read_pickle(root/'credits.pkl'),on='id').fillna('')
    counts = np.load(root/'counts.npy')
    ratings = np.load(root/'ratings.npy')
    plot = np.load(root/'plot.npy')
    xyz = positions(ratings,plot,df.genres.str.get_dummies(sep=', ').values)
    old = pd.read_csv('src/credits.psv',sep='|')
    legacy = dict(zip(old.imdb, old.title))
    stable = list(legacy)
    folder = Path('model')
    previous = sorted(folder.glob('catalog-*.jsonl'))
    if previous:
        stable = [json.loads(x)[2] for f in previous for x in f.read_text().splitlines()]
    by_id = dict(zip(df.imdb_id,df.index))
    reserved = set(stable)
    order = stable + [key for key in df.sort_values('vote_count',ascending=False).imdb_id if key not in reserved]
    assert all(key in by_id or key in legacy for key in order), 'Preserve retired rows before rebuilding'
    titles = set(legacy.values())
    out = []
    for key in order:
        if key not in by_id:
            j = list(legacy).index(key)
            out.append([legacy[key],0,key,'',0,'','','','',0,0,0,'','',[.5*np.cos(j),.5*np.sin(j),0],''])
            continue
        i = by_id[key]
        f = df.iloc[i]
        n = int(f.vote_count)
        hi = f.original_language=='hi'
        lang = 'hi' if hi else 'en'
        year = int(f.release_date[:4])
        title = legacy.get(key, f.title.strip())
        if key not in legacy and title in titles:
            title += f' ({year})'
            if title in titles:
                title += ' · '+key
        titles.add(title)
        prior = 24 if hi else 120
        quality = (f.vote_average*n + 6.25*prior)/(n+prior)
        fame = np.clip(np.log(max(1,n)/(8 if hi else 50))/np.log(45 if hi else 250),0,1)
        role = ''
        if f.director and f.cast:
            if n>=(120 if hi else 5100) and quality>=6.2:
                role = 'seed'
            elif ((13<=n<=85 and counts[i]<600) if hi else (80<=n<=1300 and counts[i]<9000)) and quality>=6.66:
                role = 'gem'
            elif n>=(13 if hi else 80) and quality>=6.66:
                role = 'popular'
        genres = f.genres.lower().replace('science fiction','sci-fi').replace(', ',' ')
        encoded = encode(np.r_[ratings[i], plot[i]])
        summary = ' '.join(f.overview.split())
        limit = 360 if role else 152
        if len(summary)>limit:
            intro = re.split(r'(?<=[!?\.])\s+',summary)[0]
            summary = intro if 60<=len(intro)<=limit else summary[:limit].rsplit(' ',1)[0]+'…'
        alias = f.original_title if hi and f.original_title!=title else ''
        if key=='tt0986264':
            alias += ' Taare Zameen Par'
        out.append([title,year,key,lang,int(f.runtime),genres,', '.join(f.director.split(', ')[:2]),
                    ', '.join(f.cast.split(', ')[:3]),summary,round(100*quality),round(100*fame),
                    int(counts[i]),role,encoded,np.round(xyz[i],4).tolist(),alias])
    assert len(titles)==len(out)
    write(out)
    from collections import Counter
    print(Counter((r[3],r[12]) for r in out))

if __name__=='__main__':
    refresh_ratings() if '--ratings-only' in sys.argv else export()
