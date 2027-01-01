import { Link, useLocation } from "react-router";
import { useState } from "react";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { KeyRound } from "lucide-react";
import { api, message, signInWithPasskey } from "../../services/client";
import { Brand } from "../../components/Brand";
export default function Access() {
  const signup = useLocation().pathname === "/sign-up",
    [error, set] = useState(""),
    [busy, wait] = useState(false);
  async function submit(signIn: () => Promise<unknown>) {
    wait(true);
    set("");
    try {
      await signIn();
      location.assign("/");
    } catch (err) {
      set(message(err));
      wait(false);
    }
  }
  return (
    <main className="access">
      <Brand />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          submit(() => api.post(signup ? "/sign-up" : "/sign-in", data));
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
        {!signup && browserSupportsWebAuthn() && (
          <button
            type="button"
            disabled={busy}
            onClick={() => submit(signInWithPasskey)}
          >
            <KeyRound />
            Sign in with a passkey
          </button>
        )}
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
