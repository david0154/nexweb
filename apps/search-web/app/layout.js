import './globals.css';

export const metadata = {
  title: 'NexWeb',
  description: 'An independent web search engine with its own crawler, index and ranking',
  icons: { icon: '/logo.ico' },
};
export const viewport = { width: 'device-width', initialScale: 1 };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer>
          <nav className="foot">
            <a href="/about">About</a>
            <a href="/privacy">Privacy</a>
            <a href="/webmaster">Webmaster</a>
            <a href="/admin">Admin</a>
          </nav>
          <span>Developed by <a href="https://nexuzy.in">Nexuzy Lab</a></span>
        </footer>
      </body>
    </html>
  );
}
