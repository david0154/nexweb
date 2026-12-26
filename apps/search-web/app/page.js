import SearchBox from './search-box';

export default function Home() {
  return (
    <main className="home">
      <img src="/logo.png" alt="NexWeb, developed by Nexuzy Lab" width="400" height="120" />
      <SearchBox />
      <p>NexWeb crawls, indexes and ranks the web with its own infrastructure. No paid placements.</p>
      <div className="links">
        <a href="/about">About NexWeb</a>
        <a href="/privacy">Privacy</a>
        <a href="/webmaster">Webmaster portal</a>
      </div>
    </main>
  );
}
