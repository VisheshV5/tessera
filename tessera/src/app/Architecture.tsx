import { useState } from "react";

const steps = [
  { title: "Train locally", label: "Local training", text: "Each merchant runs the same model against its own labeled transactions. Raw order rows stay inside that merchant’s training environment." },
  { title: "Exchange updates", label: "Model update exchange", text: "The coordinator receives parameter deltas and row counts, averages the deltas by sample count, and returns the shared checkpoint. Merchants repeat from that checkpoint." },
  { title: "Value participation", label: "Contribution engine", text: "Train every subset of merchants and measure how much each improves validation log loss. Exact Shapley values average each merchant’s marginal improvement across all joining orders." },
  { title: "Allocate revenue", label: "Compensation engine", text: "After the platform fee, positive contributors split the available revenue in proportion to their Shapley values. The prototype computes a simulated settlement." },
];

export function Flow({ stage = 1 }: { stage?: number }) {
  return <div className="flow">
    <div className="flow-merchants">
      {["Merchant A", "Merchant B", "Merchant C"].map((name) => <div className="flow-node" key={name}>
        <span className="node-symbol" aria-hidden="true">▦</span><strong>{name}</strong>
        <small>Local transactions</small><span className="local-line"/>
      </div>)}
    </div>
    <div className={stage === 1 ? "wires exchanging" : "wires"} aria-hidden="true"><i/><i/><i/></div>
    <div className={stage === 1 ? "coordinator active-node" : "coordinator"}>
      <span className="node-symbol" aria-hidden="true">⊞</span><div><strong>Federated coordinator</strong><small>Sample-weighted model aggregation</small></div>
    </div>
    <div className="flow-engines"><span className={stage === 2 ? "active-node" : ""}>Contribution engine</span><span className={stage === 3 ? "active-node" : ""}>Compensation engine</span></div>
    <div className="legend"><span><i/> Raw data stays local</span><span><i/> Model updates and shared checkpoints</span></div>
  </div>;
}

export function Architecture() {
  const [stage, setStage] = useState(0);
  return <div className="architecture">
    <div className="step-list">{steps.map((step, index) => <button type="button" key={step.title} className={index === stage ? "selected" : ""} aria-pressed={index === stage} onClick={() => setStage(index)}>{step.title}</button>)}
    <div aria-live="polite"><h3>{steps[stage].label}</h3><p>{steps[stage].text}</p></div></div>
    <div className="diagram"><Flow stage={stage}/></div>
  </div>;
}
