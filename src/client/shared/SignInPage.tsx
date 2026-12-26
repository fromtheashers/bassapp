import { useState, type FormEvent } from "react";
import { APP_NAME } from "@/lib/brand";
import { ApiError, signIn } from "./api";
import styles from "./SignInPage.module.css";

export function SignInPage({ configured, onSignedIn }: { configured: boolean; onSignedIn: () => void }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(passcode);
      onSignedIn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't work. Try again.");
      setBusy(false);
    }
  };

  if (!configured) {
    return (
      <main className={styles.card}>
        <h1>{APP_NAME}</h1>
        <p>This site isn't set up yet. Its owner needs to set SITE_PASSCODE.</p>
      </main>
    );
  }

  return (
    <main>
      <form className={styles.card} onSubmit={submit}>
        <h1>{APP_NAME}</h1>
        <label className="field">
          <span>Passcode</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            required
            autoFocus
          />
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={busy || !passcode}>
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
