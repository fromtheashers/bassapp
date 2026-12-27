import { memo } from "react";
import styles from "./PulseBars.module.css";

const BARS = Array.from({ length: 32 }, (_, i) => i);

/**
 * For the long waits: a row of level bars. Those done so far are lit, and a pulse runs along
 * all of them, so it never looks stuck between two percentages. Put the words beside it.
 */
export function PulseBars({ percent, className = "" }: { percent: number | null; className?: string }) {
  return <Bars lit={Math.round((BARS.length * (percent ?? 0)) / 100)} className={className} />;
}

const Bars = memo(function Bars({ lit, className }: { lit: number; className: string }) {
  return (
    <span className={`${styles.bars} ${className}`} aria-hidden="true">
      {BARS.map((i) => (
        <i key={i} data-lit={i < lit || undefined} style={{ animationDelay: `${(i / BARS.length - 1.5).toFixed(3)}s` }} />
      ))}
    </span>
  );
});
