import SearchBox from '../search-box';

const LANGS = [['', 'Any language'], ['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese'], ['it', 'Italian'], ['ar', 'Arabic'], ['ja', 'Japanese'], ['zh', 'Chinese']];
const REGIONS = [['', 'Any region'], ['in', 'India (.in)'], ['us', 'United States (.us)'], ['uk', 'United Kingdom (.uk)'], ['de', 'Germany (.de)'], ['fr', 'France (.fr)'], ['jp', 'Japan (.jp)'], ['org', 'Organisations (.org)']];
const TIMES = [['', 'Any time'], ['day', 'Past 24 hours'], ['week', 'Past week'], ['month', 'Past month'], ['year', 'Past year']];
const SAFE = [['', 'Default'], ['off', 'Off'], ['moderate', 'Moderate'], ['strict', 'Strict']];
const CATEGORIES = ['all', 'images', 'news', 'videos', 'maps', 'shopping', 'books'];

function Result({ r }) {
  const external = r.external || r.source !== 'nexweb';
  return (
    <article className="result">
      <cite>
        {r.domain || r.url}
        {external
          ? <span className="badge ext">{r.provider || 'External'} · external</span>
          : <span className="badge own">NexWeb index</span>}
      </cite>
      <h2><a href={r.url} rel="noopener noreferrer nofollow" target="_blank">{r.title || r.url}</a></h2>
      {r.description && <p>{r.description}</p>}
    </article>
  );
}

export default async function Search({ searchParams }) {
  const sp = await searchParams;
  const pick = (v, allowed) => (allowed.includes(String(v ?? '')) ? String(v ?? '') : '');
  const q = String(sp.q || '').slice(0, 200);
  const page = Math.max(1, Math.min(20, parseInt(sp.page, 10) || 1));
  const lang = pick(sp.lang, LANGS.map(x => x[0]));
  const region = pick(sp.region, REGIONS.map(x => x[0]));
  const time = pick(sp.time, TIMES.map(x => x[0]));
  const safe = pick(sp.safe, SAFE.map(x => x[0]));

  let data, error;
  if (q) {
    try {
      const params = new URLSearchParams({ q, page: String(page) });
      if (safe) params.set('safe', safe);
      if (lang) params.set('lang', lang);
      if (region) params.set('region', region);
      if (time) params.set('time', time);
      const res = await fetch(`${process.env.API_URL || 'http://localhost:4000'}/api/v1/search?${params}`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      data = await res.json();
    } catch {
      error = 'Search is unavailable. Try again in a minute.';
    }
  }

  const link = (p, overrides = {}) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, lang, region, time, safe, page: String(p), ...overrides })) {
      if (v) params.set(k, v);
    }
    return '/search?' + params.toString();
  };
  const totalPages = data ? Math.min(20, Math.ceil(data.total / (data.pageSize || 10))) : 0;
  const hasExternal = data && data.external && data.external.length > 0;

  return (
    <main className="results">
      <header className="top">
        <a href="/"><img src="/logo.png" alt="NexWeb home" width="160" height="48" /></a>
        <SearchBox q={q} compact />
      </header>

      <div className="categories" aria-label="Search categories">
        {CATEGORIES.map(c => (
          <span key={c} className={c === 'all' ? 'active' : 'soon'} title={c === 'all' ? undefined : 'Planned, not available yet'}>
            {c === 'all' ? 'Web' : c[0].toUpperCase() + c.slice(1) + ' (planned)'}
          </span>
        ))}
      </div>

      {q && (
        <form className="filters" method="get" action="/search">
          <input type="hidden" name="q" value={q} />
          <label>Language
            <select name="lang" defaultValue={lang}>{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label>Region
            <select name="region" defaultValue={region}>{REGIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label>Time
            <select name="time" defaultValue={time}>{TIMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label>Safe Search
            <select name="safe" defaultValue={safe}>{SAFE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <button type="submit">Apply</button>
        </form>
      )}

      {error && <p className="alert" role="alert">{error}</p>}

      {data && (
        <>
          <p className="meta">
            {data.total} {data.total === 1 ? 'result' : 'results'} from the NexWeb index for <b>{data.query}</b> in {data.tookMs} ms
          </p>
          {data.correctedQuery && <p className="note">No exact matches. Showing results with a relaxed spelling match.</p>}

          <h3>NexWeb Results</h3>
          <p className="note">Pages crawled, indexed and ranked by NexWeb itself. The crawler follows robots.txt rules and crawl-delay, and only pages that pass the quality and duplicate checks enter the index.</p>
          {!data.total && <p>No pages in the NexWeb index match this query yet. Try fewer or different words.</p>}
          <div>
            {data.results.map(r => <Result key={r.url} r={r} />)}
          </div>

          {(page > 1 || page < totalPages) && (
            <nav className="pagination" aria-label="Result pages">
              {page > 1 && <a href={link(page - 1)}>Previous</a>}
              <span className="meta">Page {page} of {Math.max(1, totalPages)}</span>
              {page < totalPages && <a href={link(page + 1)}>Next</a>}
            </nav>
          )}

          {hasExternal && (
            <section className="external">
              <h3>Additional Web Results</h3>
              <p className="note">
                These results come from {[...new Set(data.external.map(r => r.provider || 'external providers'))].join(', ')}.
                They are not crawled, indexed or ranked by NexWeb, and they are not stored in the NexWeb index.
              </p>
              {data.external.map(r => <Result key={`${r.source}:${r.url}`} r={r} />)}
            </section>
          )}
          {!hasExternal && page === 1 && (data.externalStatus === 'unavailable' || data.externalStatus === 'rate_limited') && (
            <p className="note">Additional external results are not available right now. NexWeb results above are not affected.</p>
          )}
        </>
      )}
    </main>
  );
}
