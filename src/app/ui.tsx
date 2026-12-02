import { merchants } from "../demo/data";
import type { Seat } from "../demo/session";

export const percent = (value: number | null | undefined, digits = 0) =>
  value === null || value === undefined ? "—" : (100 * value).toFixed(digits) + "%";

export const money = (cents: number, exact = false) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD",
  minimumFractionDigits: exact ? 2 : 0, maximumFractionDigits: exact ? 2 : 0,
}).format(cents / 100);

/** "+$8" / "−$42" with a real minus sign; amounts under a dollar keep their cents. */
export const signedMoney = (cents: number) => (cents > 0 ? "+" : cents < 0 ? "−" : "") + money(Math.abs(cents), Math.abs(cents) < 100);

export const storeName = (seat: Seat) => merchants[seat.id].name;

export interface NetworkNode { name: string; note: string; warn?: boolean }

/**
 * Stores on top, the shared model below. While training, dots travel down (stores send
 * model updates) and up (the averaged model goes back). Claims never move.
 */
export function Network({ nodes, phase }: { nodes: NetworkNode[]; phase?: "local" | "aggregate" | "valuation" }) {
  return <div className={"network" + (phase ? " is-" + phase : "")} aria-hidden="true">
    <div className="network-stores" style={{ gridTemplateColumns: `repeat(${nodes.length}, minmax(0, 1fr))` }}>
      {nodes.map((node) => <div key={node.name} className={node.warn ? "network-store warn" : "network-store"}>
        <strong>{node.name}</strong><small>{node.note}</small>
      </div>)}
    </div>
    <div className="network-wires" style={{ gridTemplateColumns: `repeat(${nodes.length}, minmax(0, 1fr))` }}>
      {nodes.map((node) => <span key={node.name}><i/></span>)}
    </div>
    <div className="network-hub">
      <strong>Shared model</strong>
      <small>{phase === "local" ? "Stores are training on their own claims" : phase === "aggregate" ? "Averaging the stores’ updates" : phase === "valuation" ? "Measuring what each store contributed" : "Receives model updates, never claims"}</small>
    </div>
  </div>;
}
