export const metadata = { title: 'About NexWeb' };

export default function About() {
  return (
    <main className="prose">
      <h1>About NexWeb</h1>
      <p>NexWeb is an independent, open-source web search engine developed by Nexuzy Lab.</p>
      <p>NexWeb runs its own web crawler, stores page metadata in MySQL, and keeps its searchable documents in its own OpenSearch index. Results are ranked by the NexWeb ranking service using query relevance, title and content match, content quality, link signals, freshness, language and spam checks.</p>
      <p>NexWeb does not accept paid placements. When an optional external provider is enabled, its results appear in a separate section labelled &quot;Additional Web Results&quot; with the provider name. External results are never copied into the NexWeb index.</p>
      <p>The crawler obeys robots.txt, crawl delays and domain policies. It never bypasses CAPTCHAs, logins or paywalls.</p>
      <p><a href="/">Back to search</a></p>
    </main>
  );
}
