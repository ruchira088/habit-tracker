import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Passkey } from "../../app/models/Habit.ts";
import { digest, token } from "./store.ts";

export type RelyingParty = { id: string; origin: string };
export const challengeSeconds = 300;
// Separates bad credentials from database failures.
export class PasskeyRejected extends Error {}
function reject(error: unknown): never {
  throw new PasskeyRejected(
    error instanceof Error ? error.message : "Verification failed",
  );
}

export function openPasskeys(db: Pool) {
  async function remember(challenge: string, email: string | null) {
    const id = token();
    await db.query(
      `WITH expired AS (DELETE FROM passkey_challenges WHERE expires<=now())
 INSERT INTO passkey_challenges(token,challenge,email,expires)
 VALUES ($1,$2,$3,now()+$4 * interval '1 second')`,
      [digest(id), challenge, email, challengeSeconds],
    );
    return id;
  }
  // Deleting on read makes each challenge single-use across all pods.
  async function consume(id: string, email: string | null) {
    return (
      await db.query<{ challenge: string }>(
        `DELETE FROM passkey_challenges
 WHERE token=$1 AND email IS NOT DISTINCT FROM $2 AND expires>now()
 RETURNING challenge`,
        [digest(id), email],
      )
    ).rows[0]?.challenge;
  }

  async function list(email: string) {
    return (
      await db.query<Passkey>(
        `SELECT id,created,last_used AS "lastUsed" FROM passkeys
 WHERE email=$1 ORDER BY created,id`,
        [email],
      )
    ).rows;
  }
  async function remove(email: string, id: string) {
    return (
      await db.query("DELETE FROM passkeys WHERE email=$1 AND id=$2", [
        email,
        id,
      ])
    ).rowCount;
  }

  async function registrationOptions(email: string, rp: RelyingParty) {
    const [user, existing] = await Promise.all([
      db.query<{ handle: string }>(
        "SELECT passkey_user AS handle FROM users WHERE email=$1",
        [email],
      ),
      db.query<{ id: string; transports: string[] }>(
        "SELECT credential AS id,transports FROM passkeys WHERE email=$1",
        [email],
      ),
    ]);
    const options = await generateRegistrationOptions({
      rpName: "Dayleaf",
      rpID: rp.id,
      userName: email,
      userDisplayName: email,
      userID: new TextEncoder().encode(user.rows[0]!.handle),
      timeout: challengeSeconds * 1000,
      excludeCredentials: existing.rows,
      // Sign-in asks for no email, so the authenticator must store the account.
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
    });
    return { options, id: await remember(options.challenge, email) };
  }
  // Returns false when the credential is already registered.
  async function register(
    email: string,
    rp: RelyingParty,
    challenge: string,
    response: RegistrationResponseJSON,
  ) {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
    }).catch(reject);
    if (!verified)
      throw new PasskeyRejected("Passkey registration was not verified");
    const { credential } = registrationInfo;
    return !!(
      await db.query(
        `INSERT INTO passkeys(id,credential,email,public_key,counter,transports)
 VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (credential) DO NOTHING`,
        [
          randomUUID(),
          credential.id,
          email,
          Buffer.from(credential.publicKey),
          credential.counter,
          credential.transports ?? [],
        ],
      )
    ).rowCount;
  }

  async function signInOptions(rp: RelyingParty) {
    const options = await generateAuthenticationOptions({
      rpID: rp.id,
      userVerification: "required",
      timeout: challengeSeconds * 1000,
    });
    return { options, id: await remember(options.challenge, null) };
  }
  async function signIn(
    rp: RelyingParty,
    challenge: string,
    response: AuthenticationResponseJSON,
  ) {
    const passkey = (
      await db.query<{
        email: string;
        handle: string;
        key: Buffer;
        counter: string;
        transports: string[];
      }>(
        `SELECT p.email,u.passkey_user AS handle,p.public_key AS key,p.counter,p.transports
 FROM passkeys p JOIN users u USING (email) WHERE p.credential=$1`,
        [response.id],
      )
    ).rows[0];
    if (!passkey) throw new PasskeyRejected("Unknown passkey");
    if (
      response.response.userHandle !==
      Buffer.from(passkey.handle).toString("base64url")
    )
      throw new PasskeyRejected("Passkey belongs to another account");
    const { verified, authenticationInfo } = await verifyAuthenticationResponse(
      {
        response,
        expectedChallenge: challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.id,
        requireUserVerification: true,
        credential: {
          id: response.id,
          publicKey: new Uint8Array(passkey.key),
          counter: Number(passkey.counter),
          transports: passkey.transports,
        },
      },
    ).catch(reject);
    if (!verified)
      throw new PasskeyRejected("Passkey signature was not verified");
    // The passkey may have been removed while its signature was being checked.
    const used = await db.query(
      "UPDATE passkeys SET counter=GREATEST(counter,$2),last_used=now() WHERE credential=$1",
      [response.id, authenticationInfo.newCounter],
    );
    if (!used.rowCount) throw new PasskeyRejected("Passkey was removed");
    return passkey.email;
  }
  return {
    consume,
    list,
    remove,
    registrationOptions,
    register,
    signInOptions,
    signIn,
  };
}
