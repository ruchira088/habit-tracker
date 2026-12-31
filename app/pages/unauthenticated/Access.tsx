import { Link, useLocation } from "react-router";
import { useState } from "react";
import { api, message } from "../../services/client";
import { Brand } from "../../components/Brand";
export default function Access() {
  const signup = useLocation().pathname === "/sign-up",
    [error, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <main className="access">
      <Brand />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api.post(
              signup ? "/sign-up" : "/sign-in",
              Object.fromEntries(new FormData(e.currentTarget)),
            );
            location.assign("/");
          } catch (err) {
            set(message(err));
            wait(false);
          }
        }}
      >
        <h1>{signup ? "Create account" : "Sign in"}</h1>
        {signup && (
          <p>Your account starts empty. Demo habits stay in this browser.</p>
        )}
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={10}
            maxLength={256}
            placeholder="At least 10 characters"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
        </button>
        <p>
          {signup ? "Already registered?" : "New to Dayleaf?"}{" "}
          <Link to={signup ? "/sign-in" : "/sign-up"}>
            {signup ? "Sign in" : "Create account"}
          </Link>
        </p>
      </form>
    </main>
  );
}
