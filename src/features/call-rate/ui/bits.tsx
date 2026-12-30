import type { ReactNode } from "react";
import { int } from "../domain";

/** Rows shown before "Show all". */
export const FIRST = 60;
export const Card = ({ title, sub, end, className = "", children }: { title: string; sub?: string; end?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`mi-card ${className}`}><div className="mi-card-head"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{end}</div><div className="mi-card-body">{children}</div></section>
);
export function Table({ head, children, total, more, setMore }: { head: string[]; children: ReactNode; total: number; more: boolean; setMore: (v: boolean) => void }) {
  return (
    <>
      <div className="mi-table-wrap"><table className="mi-table"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
      {total > FIRST ? <button className="mi-link pd-more" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${int(total)}`}</button> : null}
    </>
  );
}
