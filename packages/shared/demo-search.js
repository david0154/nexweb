// In-memory stand-in for OpenSearch. Active only when DEMO_MODE=true, so the
// search engine can be tested on a computer without Docker, OpenSearch, MySQL
// or Redis. It is NOT used in production. Data lives in memory and resets on restart.

const ALIASES = [
  'nexweb-documents', 'nexweb-domains', 'nexweb-links',
  'nexweb-crawl-history', 'nexweb-suggestions', 'nexweb-analytics',
];

const now = Date.now();
const daysAgo = d => new Date(now - d * 86_400_000).toISOString();
function demoCategory(d) {
  const value = `${d.url} ${d.title} ${d.description || ''} ${(d.text || '')}`.toLowerCase();
  const categories = [];
  if (/\b(news|breaking|politics|election|headline|journal)\b/.test(value)) categories.push('news');
  if (/\b(video|watch|youtube|stream|movie|film)\b/.test(value)) categories.push('videos');
  if (/\b(map|maps|directions|location|places|near me)\b/.test(value)) categories.push('maps');
  if (/\b(shop|shopping|buy|price|product|cart|store|deal)\b/.test(value)) categories.push('shopping');
  if (/\b(book|books|isbn|author|novel|library)\b/.test(value)) categories.push('books');
  if (/\b(image|images|photo|photography|gallery)\b/.test(value)) categories.push('images');
  return categories.length ? categories : ['all'];
}

// ---- Sample pages for the demo index ---------------------------------------
const SEED_DOCUMENTS = [
  // Search engine topic (English, 12 pages -> tests pagination and hides external results at the default threshold of 10)
  { url: 'https://nexweb.org/about', title: 'About NexWeb Search Engine', description: 'NexWeb is an independent open source search engine with its own crawler, index and ranking.', headings: ['Independent search engine', 'No paid placements'], text: 'nexweb independent open source search engine own crawler index ranking privacy no tracking', language: 'en', tld: '.org', qualityScore: 0.92, crawledAt: daysAgo(0.2) },
  { url: 'https://nexweb.org/blog/ranking', title: 'How NexWeb Ranks Search Results', description: 'The NexWeb ranking service uses content match, quality, links and freshness.', headings: ['Ranking signals'], text: 'nexweb ranking search results content match quality links freshness spam resistance', language: 'en', tld: '.org', qualityScore: 0.9, crawledAt: daysAgo(0.3) },
  { url: 'https://github.com/nexuzy/nexweb', title: 'NexWeb on GitHub', description: 'Open source search engine code: crawler, ranking, API and web app.', headings: ['Source code'], text: 'nexweb github open source search engine code crawler ranking api web app', language: 'en', tld: '.com', qualityScore: 0.88, crawledAt: daysAgo(1) },
  { url: 'https://facebook.com/', title: 'Facebook', description: 'Connect with friends and communities on Facebook.', headings: ['Facebook'], text: 'facebook social network friends communities people', language: 'en', tld: '.com', qualityScore: 0.78, crawledAt: daysAgo(1) },
  { url: 'https://youtube.com/', title: 'YouTube', description: 'Watch videos and discover channels on YouTube.', headings: ['YouTube videos'], text: 'youtube video watch channels streaming creators', language: 'en', tld: '.com', qualityScore: 0.8, crawledAt: daysAgo(1) },
  { url: 'https://photos.example.com/gallery', title: 'Nature Images Gallery', description: 'A gallery of nature images and photography.', headings: ['Images gallery'], text: 'images photos photography gallery nature', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(2) },
  { url: 'https://news.example.com/world', title: 'World News Today', description: 'Latest world news and breaking headlines.', headings: ['News'], text: 'news world breaking headlines today', language: 'en', tld: '.com', qualityScore: 0.72, crawledAt: daysAgo(1) },
  { url: 'https://video.example.com/watch', title: 'Video Watch Guide', description: 'Watch online videos and streaming shows.', headings: ['Videos'], text: 'video watch streaming shows online', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(2) },
  { url: 'https://maps.example.com/places', title: 'Maps and Places', description: 'Find maps, directions and places near you.', headings: ['Maps'], text: 'maps directions places location near me', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(2) },
  { url: 'https://shop.example.com/products', title: 'Online Shopping Products', description: 'Compare product prices and shop online.', headings: ['Shopping'], text: 'shopping products prices buy store cart deals', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(2) },
  { url: 'https://books.example.com/catalog', title: 'Books and Authors Catalog', description: 'Search books, authors and ISBN records.', headings: ['Books'], text: 'books authors isbn library novels catalog', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(2) },
  { url: 'https://opensource.org/search-engines', title: 'Open Source Search Engines', description: 'A list of open source search engine projects.', headings: ['Open source search'], text: 'open source search engine projects crawler index list', language: 'en', tld: '.org', qualityScore: 0.8, crawledAt: daysAgo(3) },
  { url: 'https://searchguide.com/basics', title: 'Search Engine Basics', description: 'Learn how a search engine crawls pages, builds an index and ranks results.', headings: ['Crawler', 'Index', 'Ranking'], text: 'search engine basics crawler index ranking results web pages', language: 'en', tld: '.com', qualityScore: 0.75, crawledAt: daysAgo(5) },
  { url: 'https://en.wikipedia.org/wiki/Web_search_engine', title: 'Web search engine - Wikipedia', description: 'A web search engine discovers pages with a crawler and answers queries with an index.', headings: ['History', 'How search works'], text: 'web search engine crawler index queries results search engine privacy', language: 'en', tld: '.org', qualityScore: 0.86, crawledAt: daysAgo(8) },
  { url: 'https://www.mozilla.org/search', title: 'How Search Works and Search Privacy', description: 'Search tips and privacy information from Mozilla.', headings: ['Search privacy'], text: 'search engine privacy search tips browser index', language: 'en', tld: '.org', qualityScore: 0.78, crawledAt: daysAgo(12) },
  { url: 'https://searchenginejournal.com/how-search-works', title: 'How Search Engines Work', description: 'Crawling, indexing and ranking explained for beginners.', headings: ['Crawling', 'Indexing'], text: 'search engines work crawling indexing ranking search results', language: 'en', tld: '.com', qualityScore: 0.7, crawledAt: daysAgo(20) },
  { url: 'https://www.searchenginewatch.com/ranking', title: 'Search Ranking Factors', description: 'Quality content, links and freshness help a page rank in search.', headings: ['Ranking factors'], text: 'search ranking factors quality content links freshness search engine', language: 'en', tld: '.com', qualityScore: 0.68, crawledAt: daysAgo(35) },
  { url: 'https://www.usnews.us/technology/search', title: 'Search Technology News', description: 'Technology news about search engines in the United States.', headings: ['Technology'], text: 'technology news search engine united states us', language: 'en', tld: '.us', qualityScore: 0.72, crawledAt: daysAgo(2) },
  { url: 'https://www.bbc.co.uk/news/technology-search', title: 'Search and the Open Web', description: 'BBC technology report on search engines and the open web.', headings: ['Technology'], text: 'search engine open web technology news united kingdom bbc', language: 'en', tld: '.uk', qualityScore: 0.8, crawledAt: daysAgo(4) },
  { url: 'https://stackoverflow.com/questions/search-engine', title: 'How to build a search engine - Stack Overflow', description: 'Community answers about building a search engine with an index.', headings: ['Questions'], text: 'build search engine index code questions answers', language: 'en', tld: '.com', qualityScore: 0.74, crawledAt: daysAgo(15) },

  // Technology news with different ages (tests the Time filter)
  { url: 'https://www.bbc.com/technology/new-phone', title: 'Technology News: New Phone Launched', description: 'Technology news from today.', headings: ['Technology'], text: 'technology news new phone today', language: 'en', tld: '.com', qualityScore: 0.75, crawledAt: daysAgo(0.1) },
  { url: 'https://www.theverge.com/tech/ai-chip', title: 'Technology News: AI Chip Announced', description: 'Technology news from this week.', headings: ['Technology'], text: 'technology news ai chip week', language: 'en', tld: '.com', qualityScore: 0.76, crawledAt: daysAgo(2) },
  { url: 'https://www.wired.com/technology/cloud', title: 'Technology News: Cloud Growth', description: 'Technology news from this month.', headings: ['Technology'], text: 'technology news cloud growth month', language: 'en', tld: '.com', qualityScore: 0.73, crawledAt: daysAgo(12) },
  { url: 'https://arstechnica.com/technology/robots', title: 'Technology News: Robots at Work', description: 'Technology news from earlier this year.', headings: ['Technology'], text: 'technology news robots work year', language: 'en', tld: '.com', qualityScore: 0.79, crawledAt: daysAgo(90) },
  { url: 'https://www.cnet.com/technology/old-news', title: 'Technology News Archive', description: 'Older technology news from last year.', headings: ['Archive'], text: 'technology news archive old last year', language: 'en', tld: '.com', qualityScore: 0.6, crawledAt: daysAgo(450) },

  // Programming
  { url: 'https://developer.mozilla.org/javascript', title: 'JavaScript Guide', description: 'Learn JavaScript with examples for beginners.', headings: ['JavaScript basics'], text: 'javascript tutorial guide learn examples variables functions', language: 'en', tld: '.org', qualityScore: 0.9, crawledAt: daysAgo(1) },
  { url: 'https://javascript.info/first-steps', title: 'JavaScript Tutorial: First Steps', description: 'Modern JavaScript tutorial with exercises.', headings: ['Tutorial'], text: 'javascript tutorial first steps exercises code', language: 'en', tld: '.info', qualityScore: 0.82, crawledAt: daysAgo(6) },
  { url: 'https://www.w3schools.com/js', title: 'JavaScript Tutorial for Beginners', description: 'JavaScript tutorial with simple lessons.', headings: ['Lessons'], text: 'javascript tutorial beginners lessons code', language: 'en', tld: '.com', qualityScore: 0.72, crawledAt: daysAgo(10) },
  { url: 'https://docs.python.org/tutorial', title: 'Python Tutorial', description: 'The official Python tutorial.', headings: ['Python'], text: 'python tutorial learn programming examples', language: 'en', tld: '.org', qualityScore: 0.88, crawledAt: daysAgo(2) },
  { url: 'https://realpython.com/python-basics', title: 'Python Basics for Beginners', description: 'Learn Python step by step.', headings: ['Python basics'], text: 'python tutorial learn basics step by step', language: 'en', tld: '.com', qualityScore: 0.77, crawledAt: daysAgo(9) },
  { url: 'https://www.learnpython.org/', title: 'Learn Python - Free Tutorial', description: 'Free interactive Python tutorial.', headings: ['Python'], text: 'python tutorial free interactive learn', language: 'en', tld: '.org', qualityScore: 0.71, crawledAt: daysAgo(25) },
  { url: 'https://www.linux.org/commands', title: 'Linux Commands Guide', description: 'Common Linux commands for new users.', headings: ['Linux'], text: 'linux commands guide shell terminal users', language: 'en', tld: '.org', qualityScore: 0.8, crawledAt: daysAgo(4) },
  { url: 'https://ubuntu.com/tutorials/linux-basics', title: 'Linux Basics Tutorial', description: 'Learn Linux basics with Ubuntu.', headings: ['Linux'], text: 'linux basics tutorial ubuntu commands', language: 'en', tld: '.com', qualityScore: 0.78, crawledAt: daysAgo(14) },

  // Science and health
  { url: 'https://climate.nasa.gov/evidence', title: 'Climate Change Evidence', description: 'Climate change evidence from NASA.', headings: ['Climate change'], text: 'climate change evidence temperature report planet', language: 'en', tld: '.gov', qualityScore: 0.93, crawledAt: daysAgo(1) },
  { url: 'https://www.un.org/climate-change', title: 'Climate Change Report 2026', description: 'United Nations report on climate change.', headings: ['Climate'], text: 'climate change report united nations', language: 'en', tld: '.org', qualityScore: 0.85, crawledAt: daysAgo(7) },
  { url: 'https://www.nature.com/climate', title: 'Climate Change Research', description: 'Climate change research articles.', headings: ['Research'], text: 'climate change research articles science', language: 'en', tld: '.com', qualityScore: 0.87, crawledAt: daysAgo(30) },
  { url: 'https://www.healthtips.com/health', title: 'Health Tips for Adults', description: 'Health tips about food and exercise.', headings: ['Health'], text: 'health tips food exercise adults', language: 'en', tld: '.com', qualityScore: 0.6, crawledAt: daysAgo(3), adult: true },
  { url: 'https://healthyliving.example/health', title: 'Health Advice Adult Content', description: 'Adult health advice and health tips.', headings: ['Health'], text: 'health advice adult content tips', language: 'en', tld: '.example', qualityScore: 0.5, crawledAt: daysAgo(5), adult: true },
  { url: 'https://www.healthline.com/nutrition', title: 'Nutrition and Health', description: 'Health and nutrition facts.', headings: ['Health'], text: 'health nutrition facts food', language: 'en', tld: '.com', qualityScore: 0.83, crawledAt: daysAgo(6) },

  // Sports, food, travel
  { url: 'https://www.espncricinfo.com/cricket', title: 'Cricket Scores and News', description: 'Live cricket scores, matches and news.', headings: ['Cricket'], text: 'cricket scores live matches news team', language: 'en', tld: '.com', qualityScore: 0.8, crawledAt: daysAgo(0.5) },
  { url: 'https://www.bcci.tv/cricket', title: 'Cricket India Team', description: 'Cricket news from India.', headings: ['Cricket'], text: 'cricket india team news match', language: 'en', tld: '.tv', qualityScore: 0.78, crawledAt: daysAgo(2) },
  { url: 'https://www.bbc.co.uk/sport/cricket', title: 'Cricket - BBC Sport', description: 'Cricket news from the United Kingdom.', headings: ['Cricket'], text: 'cricket sport news united kingdom match', language: 'en', tld: '.uk', qualityScore: 0.82, crawledAt: daysAgo(1) },
  { url: 'https://www.allrecipes.com/recipe', title: 'Easy Chicken Recipe', description: 'A simple chicken recipe for dinner.', headings: ['Recipe'], text: 'easy chicken recipe dinner cook food', language: 'en', tld: '.com', qualityScore: 0.76, crawledAt: daysAgo(4) },
  { url: 'https://www.indianexpress.com/india', title: 'India News Today', description: 'Latest India news and updates.', headings: ['India'], text: 'india news today latest updates delhi', language: 'en', tld: '.com', qualityScore: 0.74, crawledAt: daysAgo(0.6) },
  { url: 'https://www.news18.in/india', title: 'India News in Hindi and English', description: 'India news coverage.', headings: ['India'], text: 'india news coverage latest', language: 'en', tld: '.in', qualityScore: 0.7, crawledAt: daysAgo(1.5) },

  // Other languages
  { url: 'https://hindi.news.in/bharat', title: 'भारत समाचार आज', description: 'भारत और दुनिया की ताजा खबरें।', headings: ['भारत'], text: 'india भारत समाचार खबरें दिल्ली भाषा', language: 'hi', tld: '.in', qualityScore: 0.72, crawledAt: daysAgo(1) },
  { url: 'https://www.jagran.in/india', title: 'भारत की खबरें', description: 'भारत समाचार और राजनीति।', headings: ['समाचार'], text: 'india भारत समाचार खबरें राजनीति', language: 'hi', tld: '.in', qualityScore: 0.7, crawledAt: daysAgo(3) },
  { url: 'https://elpais.com/recetas', title: 'Recetas fáciles de cocina', description: 'Recetas de cocina fáciles para todos.', headings: ['Recetas'], text: 'recetas faciles cocina comida saludable', language: 'es', tld: '.com', qualityScore: 0.76, crawledAt: daysAgo(2) },
  { url: 'https://www.lemonde.fr/cuisine', title: 'Recettes de cuisine faciles', description: 'Recettes de cuisine françaises.', headings: ['Cuisine'], text: 'recettes cuisine faciles francaise', language: 'fr', tld: '.fr', qualityScore: 0.77, crawledAt: daysAgo(5) },
  { url: 'https://www.spiegel.de/rezepte', title: 'Einfache Rezepte zum Kochen', description: 'Rezepte für jeden Tag.', headings: ['Rezepte'], text: 'rezepte kochen einfach essen', language: 'de', tld: '.de', qualityScore: 0.75, crawledAt: daysAgo(8) },
  { url: 'https://www.nhk.or.jp/search-news', title: '検索エンジンのニュース', description: '検索エンジンに関するニュース。', headings: ['検索'], text: '検索 エンジン ニュース 日本', language: 'ja', tld: '.jp', qualityScore: 0.74, crawledAt: daysAgo(6) },

  // Spam pages (tests Safe Search and spam reports)
  { url: 'https://cheap-watches.biz/sale', title: 'Cheap Watches Sale Replica Watches', description: 'Buy cheap watches, replica watches, best price.', headings: ['Cheap watches'], text: 'cheap watches replica watches sale best price buy', language: 'en', tld: '.biz', qualityScore: 0.2, spamScore: 0.94, crawledAt: daysAgo(1) },
  { url: 'https://best-deals-online.biz/watches', title: 'Best Watches Deals Online', description: 'Cheap watches online deals today.', headings: ['Watches'], text: 'cheap watches online deals sale', language: 'en', tld: '.biz', qualityScore: 0.25, spamScore: 0.9, crawledAt: daysAgo(2) },
];

const SEED_SUGGESTIONS = [
  'search engine', 'search engine open source', 'search ranking', 'javascript tutorial',
  'python tutorial', 'linux commands', 'climate change', 'climate change report',
  'cricket scores', 'india news', 'chicken recipe', 'technology news',
  'open source search engine', 'nexweb search engine', 'health tips',
];

// ---- Query helpers ----------------------------------------------------------
function tokenize(value) {
  return String(value ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}
const asArray = v => (Array.isArray(v) ? v : v == null ? [] : [v]);

function near(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function parseTime(value) {
  if (typeof value === 'number') return value;
  const s = String(value);
  const m = s.match(/^now(?:([+-])(\d+)([dhm]))?(?:\/([d]))?$/);
  if (m) {
    let t = Date.now();
    if (m[2]) {
      const unit = { d: 86_400_000, h: 3_600_000, m: 60_000 }[m[3]];
      t += (m[1] === '-' ? -1 : 1) * Number(m[2]) * unit;
    }
    if (m[4] === 'd') t = Math.floor(t / 86_400_000) * 86_400_000;
    return t;
  }
  const p = Date.parse(s);
  return Number.isNaN(p) ? NaN : p;
}

function matchMulti(doc, mm) {
  const terms = [...new Set(tokenize(mm.query))];
  if (!terms.length) return { ok: false, score: 0 };
  const weights = new Map();
  for (const f of asArray(mm.fields)) {
    const [name, w] = String(f).split('^');
    const base = name.split('.')[0];
    weights.set(base, Math.max(weights.get(base) || 1, w ? Number(w) : 1));
  }
  const fuzzy = !!mm.fuzziness;
  let matched = 0, score = 0;
  for (const t of terms) {
    let best = 0;
    for (const [base, w] of weights) {
      const toks = tokenize(asArray(doc[base]).join(' '));
      let hit = toks.filter(x => x === t).length;
      if (!hit) hit = toks.filter(x => x.startsWith(t) || t.startsWith(x)).length;
      if (!hit && fuzzy) hit = toks.filter(x => near(x, t)).length;
      if (hit) best = Math.max(best, w * 2 + Math.min(hit, 3));
    }
    if (best) { matched++; score += best; }
  }
  const need = fuzzy ? 0.4 : 0.25;
  return { ok: matched > 0 && matched / terms.length >= need - 1e-9, score };
}

function evalQuery(doc, q) {
  if (!q || !Object.keys(q).length || q.match_all) return 1;
  if (q.bool) {
    let score = 0;
    for (const m of asArray(q.bool.must)) {
      if (m.multi_match) {
        const r = matchMulti(doc, m.multi_match);
        if (!r.ok) return 0;
        score += r.score;
      } else {
        const s = evalQuery(doc, m);
        if (!s) return 0;
        score += s;
      }
    }
    for (const f of asArray(q.bool.filter)) if (!evalQuery(doc, f)) return 0;
    const shouldHits = asArray(q.bool.should).filter(s => evalQuery(doc, s)).length;
    const minShould = q.bool.minimum_should_match || 0;
    if (minShould > 0 && shouldHits < minShould) return 0;
    for (const s of asArray(q.bool.should)) if (evalQuery(doc, s)) score += 8;
    for (const n of asArray(q.bool.must_not)) if (evalQuery(doc, n)) return 0;
    return score || 1;
  }
  if (q.multi_match) {
    const r = matchMulti(doc, q.multi_match);
    return r.ok ? r.score : 0;
  }
  if (q.term) {
    for (const [field, spec] of Object.entries(q.term)) {
      const want = spec && typeof spec === 'object' ? spec.value : spec;
      const vals = asArray(doc[field.split('.')[0]]);
      if (!vals.some(v => String(v) === String(want))) return 0;
    }
    return 1;
  }
  if (q.terms) {
    for (const [field, list] of Object.entries(q.terms)) {
      const vals = asArray(doc[field.split('.')[0]]).map(String);
      if (!asArray(list).some(w => vals.includes(String(w)))) return 0;
    }
    return 1;
  }
  if (q.range) {
    for (const [field, spec] of Object.entries(q.range)) {
      const raw = doc[field.split('.')[0]];
      if (raw == null) return 0;
      const isDate = typeof raw === 'string' && Number.isNaN(Number(raw)) && !Number.isNaN(Date.parse(raw));
      const val = isDate ? Date.parse(raw) : Number(raw);
      for (const [op, boundRaw] of Object.entries(spec)) {
        const bound = isDate ? parseTime(boundRaw) : Number(boundRaw);
        if (Number.isNaN(bound)) continue;
        if (op === 'gte' && !(val >= bound)) return 0;
        if (op === 'gt' && !(val > bound)) return 0;
        if (op === 'lte' && !(val <= bound)) return 0;
        if (op === 'lt' && !(val < bound)) return 0;
      }
    }
    return 1;
  }
  return 0;
}

function num(doc, field) {
  const v = doc[field.split('.')[0]];
  return typeof v === 'number' ? v : null;
}

function computeAggs(docs, aggs) {
  const out = {};
  for (const [name, spec] of Object.entries(aggs || {})) {
    if (spec.avg) {
      const vals = docs.map(d => num(d, spec.avg.field)).filter(v => v != null);
      out[name] = { value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
    } else if (spec.sum) {
      const vals = docs.map(d => num(d, spec.sum.field)).filter(v => v != null);
      out[name] = { value: vals.reduce((a, b) => a + b, 0) };
    } else if (spec.value_count) {
      out[name] = { value: docs.filter(d => d[spec.value_count.field] != null).length };
    } else if (spec.terms) {
      const counts = new Map();
      for (const d of docs) {
        for (const v of asArray(d[spec.terms.field])) {
          if (v == null || v === '') continue;
          counts.set(v, (counts.get(v) || 0) + 1);
        }
      }
      out[name] = {
        buckets: [...counts.entries()]
          .map(([key, doc_count]) => ({ key, doc_count }))
          .sort((a, b) => b.doc_count - a.doc_count || String(a.key).localeCompare(String(b.key)))
          .slice(0, spec.terms.size || 10),
      };
    } else if (spec.filter) {
      const sub = docs.filter(d => evalQuery(d, spec.filter));
      out[name] = { doc_count: sub.length, ...computeAggs(sub, spec.aggs) };
    } else if (spec.date_histogram) {
      const DAY = 86_400_000;
      const dh = spec.date_histogram;
      const times = docs.map(d => Date.parse(d[dh.field])).filter(t => !Number.isNaN(t));
      let min = dh.extended_bounds?.min ? parseTime(dh.extended_bounds.min) : (times.length ? Math.min(...times) : Date.now());
      let max = dh.extended_bounds?.max ? parseTime(dh.extended_bounds.max) : (times.length ? Math.max(...times) : Date.now());
      min = Math.floor(min / DAY) * DAY;
      max = Math.floor(max / DAY) * DAY;
      const buckets = [];
      for (let t = min; t <= max && buckets.length < 400; t += DAY) {
        const dayDocs = docs.filter(d => {
          const ts = Date.parse(d[dh.field]);
          return ts >= t && ts < t + DAY;
        });
        if (!dayDocs.length && !dh.min_doc_count && dh.extended_bounds == null) continue;
        buckets.push({ key: t, key_as_string: new Date(t).toISOString().slice(0, 10), doc_count: dayDocs.length, ...computeAggs(dayDocs, spec.aggs) });
      }
      out[name] = { buckets };
    }
  }
  return out;
}

function pickSource(doc, source) {
  if (source === false) return undefined;
  if (Array.isArray(source)) {
    const out = {};
    for (const f of source) if (doc[f] !== undefined) out[f] = doc[f];
    return out;
  }
  const { _id, _seed, ...rest } = doc;
  return rest;
}

// ---- The client -------------------------------------------------------------
export function createDemoClient() {
  const store = new Map();
  let autoId = 0;
  const bucket = index => {
    if (!store.has(index)) store.set(index, new Map());
    return store.get(index);
  };
  const notFound = name => Object.assign(new Error(`index_not_found_exception: ${name}`), { meta: { statusCode: 404 } });

  for (const a of ALIASES) bucket(a);
  const docs = bucket('nexweb-documents');
  for (const d of SEED_DOCUMENTS) {
    const record = { httpStatus: 200, spamScore: 0.05, adult: false, lastModified: d.crawledAt, indexedAt: d.crawledAt, category: demoCategory(d), domain: new URL(d.url).hostname, ...d, _id: d.url };
    docs.set(d.url, record);
  }
  const suggestions = bucket('nexweb-suggestions');
  for (const text of SEED_SUGGESTIONS) {
    suggestions.set('seed:' + text, {
      text, type: 'title', weight: 10, updatedAt: new Date().toISOString(),
      suggest: { input: [text], weight: 10 },
    });
  }

  return {
    async search({ index, body = {}, size, from } = {}) {
      const all = [...bucket(index).values()];
      if (body.suggest) {
        const out = {};
        for (const [name, spec] of Object.entries(body.suggest)) {
          const prefix = String(spec.prefix || '').toLowerCase();
          const limit = spec.completion?.size || 5;
          const options = all
            .filter(d => asArray(d.suggest?.input).some(i => String(i).toLowerCase().startsWith(prefix)))
            .sort((a, b) => (b.weight || 0) - (a.weight || 0))
            .slice(0, limit)
            .map(d => ({ text: d.text, _score: d.weight || 1 }));
          out[name] = [{ options }];
        }
        return { body: { suggest: out } };
      }

      let hits = all
        .map(doc => ({ doc, score: evalQuery(doc, body.query) }))
        .filter(h => h.score > 0);
      const sorts = body.sort ? asArray(body.sort) : [];
      hits.sort((a, b) => {
        for (const s of sorts) {
          const [field, dir] = Object.entries(s)[0];
          const av = a.doc[field], bv = b.doc[field];
          const cmp = typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''));
          if (cmp) return dir === 'desc' ? -cmp : cmp;
        }
        return b.score - a.score || String(b.doc.crawledAt || '').localeCompare(String(a.doc.crawledAt || ''));
      });
      const total = hits.length;
      const start = Math.max(0, Number(body.from ?? from ?? 0));
      const limit = Number(body.size ?? size ?? 10);
      const page = hits.slice(start, start + limit).map(h => ({
        _index: index,
        _id: h.doc._id || h.doc.url,
        _score: h.score,
        _source: pickSource(h.doc, body._source),
      }));
      return {
        body: {
          hits: { total: { value: total, relation: 'eq' }, max_score: hits[0]?.score || null, hits: page },
          ...(body.aggs ? { aggregations: computeAggs(hits.map(h => h.doc), body.aggs) } : {}),
        },
      };
    },

    async count({ index, body } = {}) {
      const all = [...bucket(index).values()];
      return { body: { count: all.filter(d => evalQuery(d, body?.query)).length } };
    },

    async mget({ index, body } = {}) {
      const b = bucket(index);
      return {
        body: {
          docs: asArray(body?.ids).map(id => (b.has(id)
            ? { _index: index, _id: id, found: true, _source: b.get(id) }
            : { _index: index, _id: id, found: false })),
        },
      };
    },

    async index({ index, id, body }) {
      const key = id || `auto-${++autoId}`;
      bucket(index).set(key, { ...body, _id: key });
      return { body: { _index: index, _id: key, result: 'created' } };
    },

    async update({ index, id, body = {} }) {
      const b = bucket(index);
      const cur = b.get(id);
      if (cur) {
        if (body.doc) b.set(id, { ...cur, ...body.doc });
        else if (body.script) cur.weight = (cur.weight || 0) + 2;
        return { body: { _index: index, _id: id, result: 'updated' } };
      }
      if (body.upsert) {
        b.set(id, { ...body.upsert, _id: id });
        return { body: { _index: index, _id: id, result: 'created' } };
      }
      return { body: { _index: index, _id: id, result: 'noop' } };
    },

    async delete({ index, id }) {
      const removed = bucket(index).delete(id);
      return { body: { _index: index, _id: id, result: removed ? 'deleted' : 'not_found' } };
    },

    async deleteByQuery({ index, body } = {}) {
      const b = bucket(index);
      let deleted = 0;
      for (const [id, doc] of b) {
        if (evalQuery(doc, body?.query)) { b.delete(id); deleted++; }
      }
      return { body: { deleted } };
    },

    async bulk({ body } = {}) {
      const lines = typeof body === 'string' ? body.split('\n').filter(Boolean) : asArray(body);
      for (let i = 0; i < lines.length; i++) {
        const action = typeof lines[i] === 'string' ? JSON.parse(lines[i]) : lines[i];
        const meta = action.index || action.create;
        if (!meta) continue;
        const doc = lines[i + 1];
        if (doc !== undefined) {
          i++;
          const parsed = typeof doc === 'string' ? JSON.parse(doc) : doc;
          const key = meta._id || `auto-${++autoId}`;
          bucket(meta._index).set(key, { ...parsed, _id: key });
        }
      }
      return { body: { errors: false, items: [] } };
    },

    indices: {
      async exists({ index }) { return { body: ALIASES.includes(index) || store.has(index) }; },
      async create() { return { body: { acknowledged: true } }; },
      async putMapping() { return { body: { acknowledged: true } }; },
      async delete() { return { body: { acknowledged: true } }; },
      async refresh() { return { body: { _shards: { total: 1, successful: 1, failed: 0 } } }; },
      async getAlias({ name } = {}) {
        const b = store.get(name);
        if (!b) throw notFound(name);
        return { body: { [`${name}-v1`]: { aliases: { [name]: {} } } } };
      },
    },

    cluster: {
      async health() {
        return { body: { status: 'green', cluster_name: 'nexweb-demo', number_of_nodes: 1 } };
      },
    },
  };
}
