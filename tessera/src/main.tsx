import { createRoot } from "react-dom/client";
import Landing from "./app/Landing";
import Demo from "./app/Demo";
import Live from "./app/Live";
import "./styles.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";

function App() {
  const page = path === "/demo" ? <Demo/> : path === "/live" ? <Live/> : path === "/" ? <Landing/>
    : <main className="wrap section"><h1>Page not found</h1><p><a className="link" href="/">Back to Tessera</a></p></main>;
  return <>
    <header className="site-header"><div className="wrap topbar">
      <a href="/" className="brand"><span className="mark" aria-hidden="true"><i/><i/><i/><i/></span>Tessera</a>
      <nav aria-label="Main navigation">
        <a href="/#how">How it works</a>
        <a href="/live" aria-current={path === "/live" ? "page" : undefined}>Live</a>
        <a className="button small primary" href="/demo" aria-current={path === "/demo" ? "page" : undefined}>Demo</a>
      </nav>
    </div></header>
    {page}
    <footer className="footer"><div className="wrap"><span className="brand small"><span className="mark" aria-hidden="true"><i/><i/><i/><i/></span>Tessera</span><span>Stop refund abuse together, without sharing customer data.</span></div></footer>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
