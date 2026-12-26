export const metadata = { title: 'NexWeb Privacy' };

export default function Privacy() {
  return (
    <main className="prose">
      <h1>Privacy at NexWeb</h1>
      <p>NexWeb does not require an account to search.</p>
      <p>We store search analytics with the query text, result counts, page number, response time and a one-way hash of the IP address. We use this data to measure and improve search quality and to build autocomplete suggestions.</p>
      <p>Recent searches shown in the search box are kept only in your browser&apos;s local storage. They are not sent to NexWeb except when you submit a search or request suggestions.</p>
      <p>Optional external providers receive the search query when NexWeb requests supplementary results. Those requests are cached for a limited time. External results are never stored in the NexWeb index.</p>
      <p>Accounts on the Webmaster portal use a secure HTTP-only session cookie and an Argon2id password hash.</p>
      <p><a href="/">Back to search</a></p>
    </main>
  );
}
