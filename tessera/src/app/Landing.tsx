import { breakEven, FEE, pot } from "../demo/compensation";
import { merchants } from "../demo/data";
import { money, percent } from "./ui";

function ClaimPreview() {
  return <div className="preview card" aria-label="Example: one refund claim scored two ways">
    <div className="preview-top"><span className="badge">Refund claim #4821</span><span className="fine">2 min ago</span></div>
    <h3>“My order never arrived”</h3>
    <dl className="preview-facts">
      <div><dt>Order</dt><dd>$240 · headphones</dd></div>
      <div><dt>Account</dt><dd>Created 9 days ago</dd></div>
      <div><dt>Delivery</dt><dd>Carrier scan, no photo</dd></div>
    </dl>
    <div className="preview-compare">
      <div><small>Your store alone</small><strong>18%</strong><span>Looks fine. Refund it.</span></div>
      <div className="flag"><small>With the Tessera network</small><strong>91%</strong><span>New account, big order, no photo, claimed within the hour: a pattern other stores have already been burned by.</span></div>
    </div>
  </div>;
}

export default function Landing() {
  const { pool } = pot(merchants.length);
  return <main>
    <section className="hero wrap">
      <div className="hero-copy">
        <p className="kicker">Refund and return abuse</p>
        <h1>Catch the refund abusers your store can’t see alone.</h1>
        <p className="lede">Serial refunders hit dozens of stores, and each store only sees a claim or two. Tessera lets stores train one shared model without sharing customer data, and pays each store for how much its data helped.</p>
        <div className="actions"><a className="button primary big" href="/demo">See the 2-minute demo</a><a className="button big" href="#how">How it works</a></div>
      </div>
      <ClaimPreview/>
    </section>

    <section className="band">
      <div className="wrap three">
        <div><h3>Abusers hit many stores</h3><p>The same person files “never arrived” and “wrong item” claims across many shops, often from fresh accounts.</p></div>
        <div><h3>Each store sees one claim</h3><p>On its own, every claim looks like a normal customer, so it gets refunded. The pattern only shows up across stores.</p></div>
        <div><h3>Nobody can share data</h3><p>Stores won’t hand customer records to each other, and banks and payment networks never see app refunds at all.</p></div>
      </div>
    </section>

    <section className="wrap section" id="how">
      <p className="kicker">How it works</p>
      <h2>Train together. Keep your data. Get paid for it.</h2>
      <ol className="how">
        <li><span>1</span><h3>Join the network</h3><p>Each store pays a flat {money(FEE)} fee and connects its refund and return history, read-only.</p></li>
        <li><span>2</span><h3>Train without sharing</h3><p>The model trains inside each store. Only model updates leave, never claims or customer details.</p></li>
        <li><span>3</span><h3>Everyone gets the model</h3><p>Every store screens new claims with a model that has learned from the whole network.</p></li>
        <li><span>4</span><h3>Get paid back</h3><p>{money(pool)} of every {money(FEE * merchants.length)} goes back to stores by how much their data improved the model. Cheaters get nothing.</p></li>
      </ol>
    </section>

    <section className="wrap section split">
      <div>
        <p className="kicker">The money</p>
        <h2>The model costs at most {money(FEE)}. The more you help, the less you pay.</h2>
        <p>Five stores pay {money(FEE)} each. Tessera keeps 30% and pays {money(pool)} back based on each store’s contribution, measured with Shapley values. A store that earns more than {percent(breakEven(merchants.length), 1)} of the payout gets its whole fee back or more. A store whose data makes the model worse gets {money(0)}.</p>
        <a className="button" href="/demo">Watch it happen in the demo</a>
      </div>
      <div className="card money-card">
        <div><span>5 stores × {money(FEE)}</span><strong>{money(FEE * 5)}</strong></div>
        <div><span>Tessera (30%)</span><strong>−{money(FEE * 5 - pool)}</strong></div>
        <div className="total"><span>Paid back by contribution</span><strong>{money(pool)}</strong></div>
        <div><span>Break-even share</span><strong>{percent(breakEven(5), 1)}</strong></div>
      </div>
    </section>

    <section className="wrap section split" id="about">
      <div><p className="kicker">About</p><h2>Built by a founder who ships.</h2></div>
      <div>
        <p>Tessera is a working prototype: real federated training, exact Shapley valuation and Claude-written explanations, all running in the browser.</p>
        <p>Tessera’s founder is a UC Berkeley EECS student who built AI-powered automation at A1mobile and previously founded GrowXNow, an AI education platform that reached 220+ users.</p>
      </div>
    </section>
  </main>;
}
