import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  ApiError,
  LingoraApi,
  type CatalogScene,
  type Learner,
  type Page,
} from "./api/client";
import { LessonPage } from "./features/lesson/LessonPage";
import { ProgressPage } from "./features/progress/ProgressPage";

const apiBase =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

type Session =
  | { state: "checking" | "guest" | "unavailable" }
  | { state: "signedIn"; learner: Learner };

export function App() {
  const [session, setSession] = useState<Session>({ state: "checking" });
  const [sessionRetry, setSessionRetry] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [api] = useState(
    () => new LingoraApi(apiBase, () => setSession({ state: "guest" })),
  );
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    void api
      .restoreSession()
      .then((learner) => {
        if (active)
          setSession(
            learner ? { state: "signedIn", learner } : { state: "guest" },
          );
      })
      .catch(() => {
        if (active) setSession({ state: "unavailable" });
      });
    return () => {
      active = false;
    };
  }, [api, sessionRetry]);

  function retrySession() {
    setSession({ state: "checking" });
    setSessionRetry((value) => value + 1);
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await api.signOut();
      setSession({ state: "guest" });
      void navigate("/scenes");
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setSignOutError("Sign-out could not be confirmed. Please try again.");
      }
    } finally {
      setSigningOut(false);
    }
  }

  const learner = session.state === "signedIn" ? session.learner : undefined;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" to="/scenes" aria-label="Lingora home">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            Lingora<span>.</span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/scenes">Scene library</NavLink>
            <NavLink to="/progress">My progress</NavLink>
          </nav>
          <div className="account-nav">
            {learner ? (
              <>
                <span className="account-name" title={learner.name}>
                  {learner.name}
                </span>
                <button
                  className="button secondary sign-out"
                  onClick={() => void signOut()}
                  disabled={signingOut}
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              session.state !== "checking" && (
                <Link className="button primary" to="/sign-in">
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>
      </header>
      <main id="main" className="main-content" tabIndex={-1}>
        {signOutError && (
          <p role="alert" className="notice">
            {signOutError}
          </p>
        )}
        <Routes>
          <Route path="/" element={<Navigate to="/scenes" replace />} />
          <Route path="/scenes" element={<Catalog api={api} />} />
          <Route
            path="/sign-in"
            element={
              session.state === "checking" ? (
                <SessionLoading />
              ) : (
                <SignIn
                  api={api}
                  learner={learner}
                  onSession={(next) =>
                    setSession({ state: "signedIn", learner: next })
                  }
                />
              )
            }
          />
          <Route
            path="/lesson/:slug"
            element={
              <RequireSession session={session} retry={retrySession}>
                <LessonRoute api={api} />
              </RequireSession>
            }
          />
          <Route
            path="/progress"
            element={
              <RequireSession session={session} retry={retrySession}>
                <ProgressPage api={api} />
              </RequireSession>
            }
          />
          <Route
            path="*"
            element={
              <section className="panel empty-state">
                <h1>Page unavailable</h1>
                <Link className="button primary" to="/scenes">
                  Browse scenes
                </Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="site-footer">
        <span>Lingora</span>
        <span>Listening practice in English and Korean</span>
      </footer>
    </>
  );
}

function SessionLoading() {
  return (
    <p className="panel empty-state" role="status">
      Checking your session…
    </p>
  );
}

function RequireSession({
  session,
  retry,
  children,
}: {
  session: Session;
  retry: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  if (session.state === "checking") return <SessionLoading />;
  if (session.state === "unavailable") {
    return (
      <section className="panel empty-state">
        <h1>Couldn’t check your session</h1>
        <p>Check your connection and try again.</p>
        <button className="button primary" onClick={retry}>
          Try again
        </button>
        <Link
          className="button"
          to="/sign-in"
          state={{ from: location.pathname }}
        >
          Sign in
        </Link>
      </section>
    );
  }
  if (session.state !== "signedIn") {
    return (
      <Navigate to="/sign-in" state={{ from: location.pathname }} replace />
    );
  }
  return children;
}

function LessonRoute({ api }: { api: LingoraApi }) {
  const { slug } = useParams();
  return slug ? (
    <LessonPage key={slug} api={api} slug={slug} />
  ) : (
    <Navigate to="/scenes" replace />
  );
}

function SignIn({
  api,
  learner,
  onSession,
}: {
  api: LingoraApi;
  learner?: Learner;
  onSession: (user: Learner) => void;
}) {
  const { state } = useLocation();
  const from: unknown = (state as { from?: unknown } | null)?.from;
  const target =
    typeof from === "string" && /^\/(progress$|lesson\/[^/]+$)/.test(from)
      ? from
      : "/scenes";
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  if (learner) return <Navigate to={target} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: String(form.get("email")),
      password: String(form.get("password")),
    };
    setPending(true);
    setMessage("");
    try {
      onSession(
        creating
          ? await api.register({
              ...credentials,
              name: String(form.get("name")),
            })
          : await api.signIn(credentials),
      );
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.message
          : "Couldn’t reach Lingora. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-intro">
        <p className="eyebrow">Your listening practice</p>
        <h1>{creating ? "Start learning with scenes." : "Welcome back."}</h1>
        <p>
          Listen to a scene, write what you hear, and pick up where you left
          off.
        </p>
      </div>
      <div className="panel auth-panel">
        <h2>{creating ? "Create an account" : "Sign in"}</h2>
        <form onSubmit={(event) => void submit(event)}>
          {creating && (
            <label>
              Name
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
              />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={creating ? "new-password" : "current-password"}
              minLength={creating ? 15 : undefined}
              maxLength={128}
              required
            />
          </label>
          {message && (
            <p role="alert" className="notice">
              {message}
            </p>
          )}
          <button className="button primary" disabled={pending}>
            {pending ? "Please wait…" : creating ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          type="button"
          className="link-button"
          disabled={pending}
          onClick={() => {
            setCreating(!creating);
            setMessage("");
          }}
        >
          {creating
            ? "Already have an account? Sign in"
            : "New to Lingora? Create an account"}
        </button>
      </div>
    </section>
  );
}

function Catalog({ api }: { api: LingoraApi }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Page<CatalogScene>>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    void api
      .listScenes(page, search, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data);
          setState("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [api, page, search, retry]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  return (
    <>
      <section className="catalog-hero">
        <div className="hero-copy">
          <p className="eyebrow">Scene library</p>
          <h1>
            Listen in.
            <br />
            Write it down.
          </h1>
          <p>
            Practice English and Korean with short video scenes. Hear a line,
            then write what you heard.
          </p>
        </div>
        <div className="hero-decoration" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-terminal">
            <div className="art-wave">
              {[20, 39, 66, 105, 74, 49, 82, 116, 65, 37, 21].map(
                (height, index) => (
                  <i key={index} style={{ height }} />
                ),
              )}
            </div>
            <div className="art-track">
              <i />
            </div>
          </div>
        </div>
      </section>
      <section className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div>
            <h2 id="catalog-title">Published scenes</h2>
            {state === "ready" && result && (
              <p>
                {result.pagination.total}{" "}
                {result.pagination.total === 1 ? "scene" : "scenes"}
              </p>
            )}
          </div>
          <form className="search" role="search" onSubmit={applySearch}>
            <input
              aria-label="Search scenes by title"
              placeholder="Search by title"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
            />
            <button className="button secondary">Search</button>
          </form>
        </div>
        {state === "loading" && (
          <p className="panel empty-state" role="status">
            Loading scenes…
          </p>
        )}
        {state === "error" && (
          <div className="panel empty-state">
            <p role="alert">Couldn’t load the scene library.</p>
            <button
              className="button primary"
              onClick={() => setRetry(retry + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {state === "ready" &&
          result &&
          (result.items.length ? (
            <>
              <div className="scene-grid">
                {result.items.map((scene) => (
                  <SceneCard key={scene.id} scene={scene} />
                ))}
              </div>
              {result.pagination.totalPages > 1 && (
                <nav className="pagination" aria-label="Scene pages">
                  <button
                    className="button secondary"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {result.pagination.totalPages}
                  </span>
                  <button
                    className="button secondary"
                    disabled={page >= result.pagination.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          ) : (
            <div className="panel empty-state">
              <h3>
                {search
                  ? "No scenes match that title"
                  : page > 1
                    ? "No scenes on this page"
                    : "No published scenes yet"}
              </h3>
              {search ? (
                <button
                  className="button secondary"
                  onClick={() => {
                    setSearch("");
                    setSearchInput("");
                    setPage(1);
                  }}
                >
                  Clear search
                </button>
              ) : (
                page > 1 && (
                  <button
                    className="button secondary"
                    onClick={() => setPage(1)}
                  >
                    Back to first page
                  </button>
                )
              )}
            </div>
          ))}
      </section>
    </>
  );
}

function SceneCard({ scene }: { scene: CatalogScene }) {
  const [hasImage, setHasImage] = useState(true);
  return (
    <Link
      className="scene-card panel"
      to={`/lesson/${encodeURIComponent(scene.slug)}`}
    >
      <div className="scene-image">
        {hasImage && scene.thumbnailUrl && (
          <img
            src={scene.thumbnailUrl}
            loading="lazy"
            referrerPolicy="no-referrer"
            alt=""
            onError={() => setHasImage(false)}
          />
        )}
        <span className="play-mark" aria-hidden="true">
          ▶
        </span>
      </div>
      <div className="scene-copy">
        <p className="scene-meta">
          {scene.language.name} <span>·</span> {scene.level} <span>·</span>{" "}
          {scene.category.name}
        </p>
        <h3>{scene.title}</h3>
        <p>
          {scene.dialogueCount}{" "}
          {scene.dialogueCount === 1 ? "exercise" : "exercises"} <span>·</span>{" "}
          {Math.ceil(scene.durationMs / 1000)} sec
        </p>
      </div>
    </Link>
  );
}
