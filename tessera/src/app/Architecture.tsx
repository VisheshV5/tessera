import { useState } from "react";

const steps = [
  { title: "Train locally", label: "Local training", text: "Each merchant runs the same model against its own labeled transactions. Raw order rows stay inside that merchant’s training environment." },
  { title: "Exchange updates", label: "Model update exchange", text: "The coordinator receives parameter deltas and row counts, averages the deltas by sample count, and returns the shared checkpoint. Merchants repeat from that checkpoint." },
  { title: "Value participation", label: "Contribution engine", text: "Train every subset of merchants and measure how much each improves validation log loss. Exact Shapley values average each merchant’s marginal improvement across all joining orders." },
  { title: "Allocate revenue", label: "Compensation engine", text: "After the platform fee, positive contributors split the available revenue in proportion to their Shapley values. Merchants whose data hurt the model earn nothing." },
];

export interface FlowNode { name: string; note?: string; warn?: boolean }

/** stage: 0 local training, 1 update exchange, 2 valuation, 3 compensation. */
export function Flow({ stage = 1, nodes, live = false }: { stage?: number; nodes?: FlowNode[]; live?: boolean }) {
  const list: FlowNode[] = nodes ?? ["Merchant A", "Merchant B", "Merchant C"].map((name) => ({ name, note: "Local transactions" }));
  const columns = { gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` };
  const wires = live ? (stage === 0 ? "wires down" : stage === 1 ? "wires up" : "wires") : stage === 1 ? "wires exchanging" : "wires";
  return <div className="flow">
    <div className="flow-merchants" style={columns}>
      {list.map(({ name, note, warn }) => <div className={(live && stage === 0 ? "flow-node active-node" : "flow-node") + (warn ? " warn" : "")} key={name}>
        <span className="node-symbol" aria-hidden="true">▦</span><strong>{name}</strong>
        <small>{note ?? "Local transactions"}</small><span className="local-line"/>
      </div>)}
    </div>
    <div className={wires} style={{ justifyContent: "space-around" }} aria-hidden="true">{list.map(({ name }) => <i key={name}><b/></i>)}</div>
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
