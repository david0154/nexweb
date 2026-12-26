export const metadata = { title: 'About NexWeb' };

export default function About() {
  return (
    <main className="content-page">
      <article className="prose">
        <span className="eyebrow">Independent web search</span>
        <h1>About NexWeb</h1>
        <p className="lead">A focused search engine built around its own crawler, index and ranking system.</p>

        <h2>Our goal</h2>
        <p>NexWeb is an independent, open-source web search engine developed by Nexuzy Lab. It aims to make web search useful, clear and free from paid placements.</p>

        <h2>How it works</h2>
        <p>NexWeb crawls public pages, extracts useful page information and stores searchable documents in its own index. Its ranking system considers query match, titles, content quality, links, freshness, language and spam signals.</p>
        <div className="feature-list">
          <div><b>Own index</b><span>Pages are crawled, checked and ranked by NexWeb.</span></div>
          <div><b>Clear results</b><span>External results stay separate and are clearly marked.</span></div>
          <div><b>Respectful crawler</b><span>The crawler follows robots.txt, crawl delays and domain policies.</span></div>
        </div>

        <h2>Search without an account</h2>
        <p>You do not need an account to search. Accounts are only for the Webmaster Portal and account settings. The crawler does not bypass CAPTCHAs, logins or paywalls.</p>

        <h2>Coverage and categories</h2>
        <p>NexWeb searches pages that its crawler has discovered and indexed. Coverage grows over time through approved seed sites, public links, sitemaps and Webmaster submissions. Web, News, Images, Videos, Maps, Shopping and Books filters use the category signals found on indexed pages. A filter can return no result when the index has no matching page yet.</p>

        <h2>Open web limits</h2>
        <p>NexWeb does not promise complete coverage of the public web. It respects robots.txt, crawl delays, site errors, noindex instructions, duplicate checks and quality checks. It does not bypass logins, paywalls, CAPTCHAs or access controls.</p>

        <p className="page-links"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/">Back to search</a></p>
      </article>
    </main>
  );
}
