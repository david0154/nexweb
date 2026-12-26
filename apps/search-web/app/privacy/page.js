export const metadata = { title: 'NexWeb Privacy Policy' };

export default function Privacy() {
  return (
    <main className="content-page">
      <article className="prose">
        <span className="eyebrow">NexWeb</span>
        <h1>Privacy Policy</h1>
        <p className="lead">NexWeb aims to provide useful search without requiring an account.</p>

        <h2>Searches</h2>
        <p>You can search without signing in. NexWeb stores limited search analytics, such as the query text, result count, page number and response time. We use this data to improve search quality and suggestions.</p>
        <p>We store a one-way hash of the IP address for abuse control and service measurements. We do not use it to identify you.</p>

        <h2>Browser storage</h2>
        <p>Recent searches may stay in your browser&apos;s local storage. You can remove them by clearing the site data in your browser. They are not sent to NexWeb unless you use the search or suggestion feature.</p>

        <h2>Search index</h2>
        <p>Public results come from pages crawled and indexed by NexWeb. Page content, URLs, crawl times, quality signals and search text may be stored in the search index. A page can be removed from results when it has a noindex instruction, fails quality checks, is a duplicate, or is removed by an authorised request.</p>

        <h2>Accounts and the Webmaster Portal</h2>
        <p>Account data includes your name, email address, password hash, sessions and website submissions. Passwords are stored as Argon2id hashes. Session cookies are HTTP-only. Email verification and password reset links use short-lived, single-use tokens.</p>

        <h2>Emails</h2>
        <p>We use your email address for account verification, password recovery and important security notices. We do not use it for marketing unless you separately agree.</p>

        <h2>Security and retention</h2>
        <p>We use access controls, rate limits, CSRF protection and encrypted secrets where configured. We keep data only for as long as it supports the service, security, legal duties or account features.</p>

        <h2>Your choices</h2>
        <p>You may stop using the service, clear browser storage, or ask the project operator about account data linked to your email. Some records may need to remain for security or legal reasons.</p>

        <p className="page-links"><a href="/terms">Terms of Use</a><a href="/">Back to search</a></p>
      </article>
    </main>
  );
}
