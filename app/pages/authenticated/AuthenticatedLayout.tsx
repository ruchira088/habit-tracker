import { useEffect, useState } from "react";
import { Outlet, Link, useLocation, Navigate } from "react-router";
import {
  Sun,
  Moon,
  ChevronDown,
  UserRound,
  LogOut,
  KeyRound,
} from "lucide-react";
import { api, message } from "../../services/client";
import { Brand } from "../../components/Brand";
import { Passkeys } from "../../components/Passkeys";
import { Landing } from "../unauthenticated/Landing";
export default function Layout() {
  const demo = useLocation().pathname === "/demo";
  const [email, set] = useState<string | null>(),
    [error, show] = useState(""),
    [light, toggle] = useState(false),
    [managing, manage] = useState(false);
  useEffect(() => {
    toggle(localStorage.theme === "light");
    api
      .get("/session")
      .then((r) => set(r.data.email))
      .catch((e) => show(message(e)));
  }, []);
  if (email === null && !demo) return <Landing />;
  if (email && demo) return <Navigate to="/" replace />;
  return (
    <div className={light ? "light" : ""}>
      <header>
        <nav>
          <Brand />
          <div className="row">
            <button
              className="simple"
              aria-label="Switch theme"
              onClick={() => {
                localStorage.theme = light ? "dark" : "light";
                toggle(!light);
              }}
            >
              {light ? <Moon /> : <Sun />}
            </button>
            <span className="divider" />
            {email === null && <Link to="/sign-in">Sign in</Link>}
            <details
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget))
                  e.currentTarget.open = false;
              }}
            >
              <summary className="row">
                <span className="avatar">
                  {email ? email[0]?.toUpperCase() : <UserRound />}
                </span>
                <span className="who">{email?.split("@")[0] ?? "Demo"}</span>
                <ChevronDown size={15} />
              </summary>
              <aside>
                {email ? (
                  <>
                    <p>{email}</p>
                    <button onClick={() => manage(true)}>
                      <KeyRound />
                      Passkeys
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await api.post("/sign-out");
                          location.reload();
                        } catch (e) {
                          show(message(e));
                        }
                      }}
                    >
                      <LogOut />
                      Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      Sample habits and edits stay in this browser. Create an
                      account to start a private tracker.
                    </p>
                    <Link to="/sign-up">Create account</Link>
                  </>
                )}
              </aside>
            </details>
          </div>
        </nav>
      </header>
      {managing && <Passkeys close={() => manage(false)} />}
      {error ? (
        <p role="alert">
          {error} <button onClick={() => location.reload()}>Retry</button>
        </p>
      ) : email !== undefined ? (
        <Outlet context={email} />
      ) : (
        <p className="loading">Loading habits…</p>
      )}
    </div>
  );
}
