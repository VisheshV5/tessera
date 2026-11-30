import { Architecture, Flow } from "./Architecture";

export function Landing() {
  return <>
    <section className="hero wrap">
      <div className="hero-copy">
        <div className="eyebrow"><span className="dot"/> COLLABORATIVE AI INFRASTRUCTURE</div>
        <h1>Train together.<br/><em>Keep your data private.</em></h1>
        <p>Tessera enables businesses to collaboratively train more powerful AI models without sharing sensitive data — and earn revenue based on the value they contribute.</p>
        <div className="actions"><a className="button primary" href="/demo">Launch Interactive Demo</a><a className="button" href="#how-it-works">How It Works</a></div>
      </div>
      <div className="diagram hero-diagram"><div className="diagram-title"><span><span className="dot"/> MODEL TRAINING NETWORK</span></div><Flow/></div>
    </section>
    <div className="rail"><div className="wrap"><span>NETWORK COMPONENTS</span><span>Federated learning</span><span>Exact Shapley valuation</span><span>Contribution-based revenue</span></div></div>
    <section className="section wrap" id="how-it-works">
      <div className="section-intro"><div className="eyebrow">HOW IT WORKS</div><h2>Share what the model learns.</h2><p>Independent stores see different kinds of fraud. One merchant may spot repeat orders while another sees risky shipping mismatches. Each has too few labeled examples to learn every pattern alone, and pooling order histories exposes sensitive information.</p></div>
      <Architecture/>
    </section>
    <section className="section market-section"><div className="wrap split">
      <div><div className="eyebrow">THE FIRST MARKET</div><h2>Fraud detection for independent merchants.</h2></div>
      <div><p>We’re starting with independent e-commerce merchants, especially Shopify stores. Orders and confirmed fraud outcomes provide a concrete learning signal. Merchants can compare their own model with a network model on the same held-out benchmark.</p><a className="button" href="/marketplace">Explore the marketplace</a></div>
    </div></section>
    <section className="section wrap split" id="about">
      <div><div className="eyebrow">ABOUT TESSERA</div><h2>Infrastructure for the private data economy.</h2></div>
      <div><p>Tessera is a working prototype for collaborative AI. Our goal is to help businesses build better models across organizational boundaries and earn a share of the value they create.</p><p>Tessera’s founder is a UC Berkeley EECS student who built AI-powered automation at A1mobile and previously founded GrowXNow, an AI education platform that reached 220+ users.</p></div>
    </section>
  </>;
}

export function Marketplace() {
  return <main className="wrap section marketplace">
    <div className="eyebrow">MARKETPLACE</div><h1>Training networks</h1>
    <p>Discover models businesses can train together using data they retain locally.</p>
    <article className="panel market-card">
      <div className="eyebrow"><span className="dot"/> AVAILABLE DEMO</div><h2>E-commerce fraud detection</h2>
      <p>Three simulated independent merchants jointly train a binary classifier for suspicious orders.</p>
      <dl><div><dt>Data required</dt><dd>Binned order, device, address and checkout signals with confirmed legitimate or fraudulent outcomes.</dd></div>
      <div><dt>Participants receive</dt><dd>A shared model checkpoint and a side-by-side evaluation against their individual model.</dd></div>
      <div><dt>Contribution</dt><dd>Exact Shapley valuation across merchant coalitions using a separate validation set.</dd></div>
      <div><dt>Compensation</dt><dd>Positive contributors split hypothetical marketplace revenue after a 15% platform fee. Stripe Connect is planned for verified payouts.</dd></div></dl>
      <a className="button primary" href="/demo">Open fraud network demo</a>
    </article>
  </main>;
}
