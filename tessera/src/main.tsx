import { createRoot } from "react-dom/client";
import { Landing, Marketplace } from "./app/Landing";
import Dashboard from "./app/Dashboard";
import Live from "./app/Live";
import "./styles.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";

function App() {
  return <>
    <header className="site-header"><div className="wrap topbar">
      <a href="/" className="brand"><span className="mark" aria-hidden="true"><i/><i/><i/><i/></span>Tessera</a>
      <nav aria-label="Main navigation"><a href="/#how-it-works">How it works</a><a href="/marketplace" aria-current={path === "/marketplace" ? "page" : undefined}>Marketplace</a><a href="/live" aria-current={path === "/live" ? "page" : undefined}>Live</a><a href="/#about">About</a></nav>
      <a className="button nav-cta" href="/demo" aria-current={path === "/demo" ? "page" : undefined}>Interactive demo</a>
    </div></header>
    {path === "/demo" ? <Dashboard/> : path === "/live" ? <Live/> : path === "/marketplace" ? <Marketplace/> : path === "/" ? <main><Landing/></main> : <main className="wrap section"><h1>Page unavailable</h1><a href="/">Return to Tessera</a></main>}
    <footer className="footer"><div className="wrap"><a className="brand" href="/">Tessera</a><span>Collaborative AI for private business data</span><a href="/#about">About Tessera</a></div></footer>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
