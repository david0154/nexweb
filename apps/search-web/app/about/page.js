export const metadata = { title: 'About NexWeb' };

export default function About() {
  return (
    <main className="prose">
      <h1>About NexWeb</h1>
      <p>NexWeb is an independent, open-source web search engine developed by Nexuzy Lab.</p>
      <p>NexWeb runs its own web crawler, stores page metadata in MySQL, and keeps its searchable documents in its own OpenSearch index. Results are ranked by the NexWeb ranking service using query relevance, title and content match, content quality, link signals, freshness, language and spam checks.</p>
      <p>NexWeb does not accept paid placements. You do not need an account to search. Accounts exist only for the Admin dashboard and the Webmaster portal.</p>
      <p>While the NexWeb index is still growing, supplementary results from an external provider appear in a separate section labelled &quot;Additional Web Results&quot;. They are clearly marked as external and are never copied into the NexWeb index. An admin can turn this provider off at any time.</p>
      <p>The crawler obeys robots.txt, crawl delays and domain policies. It never bypasses CAPTCHAs, logins or paywalls.</p>
      <p><a href="/">Back to search</a></p>
    </main>
  );
}
