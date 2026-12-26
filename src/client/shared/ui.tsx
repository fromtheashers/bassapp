import { useEffect, useState, type ReactNode } from "react";
import { helperStatus } from "@/lib/audio-source";
import styles from "./ui.module.css";

/** An error: plain words with a warning sign. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="problem" role="alert">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3 2 20h20L12 3ZM12 10v4M12 17.2v.1" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

/** A few choices on a lit pedal; the chosen one is dark. */
export function Choice<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="choice">
      <span className="choice-name">{label}</span>
      <div className="keys" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button type="button" className="key" key={v} aria-pressed={v === value} disabled={disabled} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Says so when the home helper is off, and how to start it. Silent otherwise. */
export function HelperNote({ needed }: { needed: string }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () =>
      helperStatus().then(
        (s) => live && setOffline(!s.online),
        () => {},
      );
    check();
    const timer = setInterval(check, 30_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  if (!offline) return null;
  return (
    <details className={styles.note}>
      <summary>
        <span role="status">Your home computer's helper is off. {needed}</span>
        <span className={styles.how}>How to start it</span>
      </summary>
      <ol>
        <li>Turn on your home computer, sign in and check it is online.</li>
        <li>
          On Windows, open the Start menu, type <b>powershell</b>, press Enter, then run <code>Start-ScheduledTask -TaskName BassAppHelper</code>
        </li>
        <li>
          On a Mac, open Terminal and run <code>launchctl kickstart gui/$(id -u)/com.bassapp.helper</code>
        </li>
        <li>Wait a minute. This note goes away when the helper is connected.</li>
      </ol>
    </details>
  );
}
