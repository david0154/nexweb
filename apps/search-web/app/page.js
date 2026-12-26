import SearchBox from './search-box';

export default function Home() {
  return (
    <main className="home">
      <section className="hero">
        <span className="eyebrow">Independent search by Nexuzy Lab</span>
        <img className="hero-logo" src="/logo.png" alt="NexWeb, developed by Nexuzy Lab" width="380" height="150" />
        <h1 className="hero-title">Search the web. No noise.</h1>
        <p className="hero-sub">
          Fast results from NexWeb&apos;s own crawler and index. No ads, no paid placements, and no account needed to search.
        </p>
        <SearchBox />
        <div className="hero-points">
          <div><b>Own index</b><span>Pages crawled and ranked by NexWeb</span></div>
          <div><b>Private search</b><span>No sign-up, no search profile</span></div>
          <div><b>Open source</b><span>MIT licensed, self-host anywhere</span></div>
        </div>
      </section>
      <div className="links">
        <a href="/about">How NexWeb works</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/webmaster">Webmaster portal</a>
      </div>
    </main>
  );
}
