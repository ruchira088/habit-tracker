import { useEffect, useState } from "react";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { KeyRound, Trash2, X } from "lucide-react";
import type { Passkey } from "../models/Habit";
import { addPasskey, message, passkeys } from "../services/client";

const date = (value: Date) =>
  value.toLocaleDateString(undefined, { dateStyle: "medium" });

export function Passkeys({ close }: { close: () => void }) {
  const [items, set] = useState<Passkey[]>(),
    [removing, confirm] = useState<string>(),
    [adding, add] = useState(false),
    [error, show] = useState(""),
    [busy, wait] = useState(false);
  async function run(action: () => Promise<Passkey[]>) {
    wait(true);
    show("");
    try {
      set(await action());
      confirm(undefined);
      add(false);
    } catch (e) {
      show(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run(passkeys);
  }, []);
  return (
    <dialog
      aria-labelledby="passkeys-title"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="passkeys">
        <div className="top">
          <h2 id="passkeys-title">Passkeys</h2>
          <button
            className="simple"
            onClick={close}
            disabled={busy}
            aria-label="Close"
          >
            <X />
          </button>
        </div>
        <p>
          Sign in with your fingerprint, face, screen lock or security key. Your
          password keeps working.
        </p>
        {!!items?.length && (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <KeyRound />
                <div>
                  <strong>Added {date(item.created)}</strong>
                  <small>
                    {item.lastUsed
                      ? "Last used " + date(item.lastUsed)
                      : "Not used yet"}
                  </small>
                </div>
                {removing === item.id ? (
                  <button
                    className="red"
                    disabled={busy}
                    onClick={() => run(() => passkeys("DELETE", "/" + item.id))}
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    className="simple"
                    disabled={busy}
                    aria-label={"Remove passkey added " + date(item.created)}
                    onClick={() => confirm(item.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p role="alert">{error}</p>}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const password = String(
                new FormData(e.currentTarget).get("password"),
              );
              run(() => addPasskey(password));
            }}
          >
            <label>
              Confirm your password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                minLength={10}
                maxLength={256}
              />
            </label>
            <div className="buttons">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  show("");
                  add(false);
                }}
              >
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Continue
              </button>
            </div>
          </form>
        ) : browserSupportsWebAuthn() ? (
          <button
            className="primary"
            disabled={busy || !items}
            onClick={() => {
              show("");
              add(true);
            }}
          >
            Add a passkey
          </button>
        ) : (
          <p>This browser does not support passkeys.</p>
        )}
      </div>
    </dialog>
  );
}
