import type { Sounds } from "../shared/api";
import { share, size, storageBars, storageParts } from "./storage";
import styles from "./StorageUse.module.css";

/** What the saved sound takes up, by kind of file, and how much of the free storage is used. */
export function StorageUse({ sounds, hint }: { sounds: Sounds; hint: boolean }) {
  const parts = storageParts(sounds);
  return (
    <section className={`screen ${styles.storage}`} aria-labelledby="storage">
      <h2 id="storage">Storage</h2>
      {parts && (
        <figure className={styles.figure}>
          <figcaption>What the saved files are</figcaption>
          <div className={styles.parts} aria-hidden="true">
            {parts.map((p) => p.bytes > 0 && <i key={p.name} data-part={p.name} style={{ flexGrow: p.bytes }} />)}
          </div>
          <ul className={styles.legend}>
            {parts.map((p) => (
              <li key={p.name}>
                <i data-part={p.name} aria-hidden="true" />
                {p.label}
                <b className="tnum">{size(p.bytes)}</b>
                <span className="tnum">{share(p.part)}</span>
              </li>
            ))}
          </ul>
        </figure>
      )}
      <div className={styles.bars}>
        {storageBars(sounds).map((b) => (
          <div key={b.label} className={styles.bar}>
            <p>
              {b.label}
              <b className="tnum">{share(b.part)}</b>
            </p>
            <div className={styles.track} role="meter" aria-label={b.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.floor(100 * b.part))} aria-valuetext={b.text}>
              {b.part > 0 && <i style={{ width: `${Math.min(100, 100 * b.part)}%` }} />}
            </div>
            <p className={`tnum ${styles.quiet}`}>{b.text}</p>
          </div>
        ))}
      </div>
      <p className={styles.quiet}>
        Writes and reads count the last 31 days. The app stops at 100% of any of these, before storage costs anything.
        {hint && " To save a song's sound, open it once with your home computer on."}
      </p>
    </section>
  );
}
