import axios from "axios";
import {
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import { habit, passkey } from "../models/Habit";
export const api = axios.create({
  baseURL: "/api",
  headers: { "X-Dayleaf": "1" },
});
export function message(error: unknown) {
  if (error instanceof Error) {
    if (
      error instanceof WebAuthnError &&
      error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"
    )
      return "This device already has a passkey for your account.";
    if (error.name === "NotAllowedError" || error.name === "AbortError")
      return "The passkey request was cancelled or timed out.";
    if (error instanceof WebAuthnError)
      return "This device could not use a passkey.";
  }
  return (
    (axios.isAxiosError(error) && error.response?.data.title) ||
    "Could not save or load your data. Please try again."
  );
}
export async function habits(method = "GET", url = "", data?: unknown) {
  return habit
    .array()
    .parse((await api.request({ method, url: "/habits" + url, data })).data);
}
export async function passkeys(method = "GET", url = "", data?: unknown) {
  return passkey
    .array()
    .parse((await api.request({ method, url: "/passkeys" + url, data })).data);
}
export async function addPasskey(password: string) {
  const { data: optionsJSON } = await api.post("/passkeys/options", {
    password,
  });
  return passkeys("POST", "", await startRegistration({ optionsJSON }));
}
export async function signInWithPasskey() {
  const { data: optionsJSON } = await api.post("/sign-in/passkey/options");
  await api.post(
    "/sign-in/passkey",
    await startAuthentication({ optionsJSON }),
  );
}
