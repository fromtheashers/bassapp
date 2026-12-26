import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { APP_NAME } from "@/lib/brand";
import styles from "./App.module.css";
import { ApiError, getSession, onSignedOut, signOut, type Session } from "./shared/api";
import { SignInPage } from "./shared/SignInPage";

const LibraryPage = lazy(() => import("./library/LibraryPage"));
const AddSongPage = lazy(() => import("./import/AddSongPage"));
const PracticePage = lazy(() => import("./practice/PracticePage"));
const EditSongPage = lazy(() => import("./editor/EditSongPage"));

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getSession().then(
      (s) => {
        setError(null);
        setSession(s);
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : "That didn't work. Try again."),
    );
  }, []);

  useEffect(() => {
    onSignedOut(() => setSession((s) => s && { ...s, signedIn: false }));
    load();
  }, [load]);

  return (
    <>
      <title>{APP_NAME}</title>
      {session ? (
        <Site
          session={session}
          onSignedIn={() => setSession({ signedIn: true, configured: true })}
          onSignOut={() => signOut().then(load, load)}
        />
      ) : (
        error && (
          <main className={styles.notice}>
            <p role="alert">{error}</p>
            <button type="button" className="btn" onClick={load}>
              Try again
            </button>
          </main>
        )
      )}
    </>
  );
}

/** Signed out, every address shows the sign-in page and nothing else. */
export function Site({ session, onSignedIn, onSignOut }: { session: Session; onSignedIn: () => void; onSignOut: () => void }) {
  if (!session.signedIn) return <SignInPage configured={session.configured} onSignedIn={onSignedIn} />;
  return (
    <>
      <header className={styles.bar}>
        <div className={styles.inner}>
          <Link to="/" className={styles.brand}>
            {APP_NAME}
          </Link>
          <nav className={styles.nav} aria-label="Main">
            <NavLink to="/" end>
              Songs
            </NavLink>
            <NavLink to="/add">Add song</NavLink>
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          </nav>
        </div>
      </header>
      <main className={styles.main}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Routes>
            <Route path="/" element={<LibraryPage />} />
            <Route path="/add" element={<AddSongPage />} />
            <Route path="/songs/:id" element={<PracticePage />} />
            <Route path="/songs/:id/edit" element={<EditSongPage />} />
            <Route path="*" element={<h1>There is nothing at this address</h1>} />
          </Routes>
        </Suspense>
      </main>
    </>
  );
}
