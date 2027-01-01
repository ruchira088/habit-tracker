import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import limit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import files from "@fastify/static";
import { randomUUID, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { account, details } from "../../app/models/Habit.ts";
import {
  openStore,
  passwordHash,
  verify,
  token,
  digest,
} from "../service/store.ts";
import {
  challengeSeconds,
  openPasskeys,
  PasskeyRejected,
  type RelyingParty,
} from "../service/passkeys.ts";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { Registry, Counter } from "prom-client";

// SimpleWebAuthn validates the remaining fields during verification.
const credential = z.looseObject({
  id: z.string().min(1).max(1400),
  response: z.looseObject({}),
});

function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}
// Database failures must stay 500s instead of looking like a bad passkey.
function rejected(
  req: FastifyRequest,
  err: unknown,
  status: number,
  message: string,
): never {
  if (!(err instanceof PasskeyRejected)) throw err;
  req.log.warn({ reason: err.message }, "Passkey rejected");
  fail(status, message);
}
export async function createApp(
  databaseUrl: string,
  secure = false,
  logger = true,
  frontendHost?: string,
) {
  const store = await openStore(databaseUrl),
    { db } = store,
    passkeys = openPasskeys(db);
  const app = Fastify({
    logger,
    requestIdHeader: "x-correlation-id",
    bodyLimit: 8192,
  });
  const registry = new Registry();
  const requests = new Counter({
    name: "http_requests_total",
    help: "Completed requests",
    labelNames: ["route", "status"],
    registers: [registry],
  });
  app.addHook("onClose", async () => db.end());
  await app.register(cookie);
  const root = resolve("build/client");
  const index = resolve(root, "index.html");
  const html =
    !frontendHost && !secure && existsSync(index)
      ? readFileSync(index, "utf8")
      : "";
  const scripts = Array.from(
    html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),
    (match) =>
      "'sha256-" +
      createHash("sha256").update(match[1]!).digest("base64") +
      "'",
  );
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", ...scripts],
        upgradeInsecureRequests: secure ? [] : null,
      },
    },
  });
  await app.register(limit, { global: false });
  await app.register(swagger, {
    openapi: { info: { title: "Dayleaf", version: "0.1.0" } },
  });
  app.addHook("onRequest", async (req, res) => {
    res.header("X-Correlation-ID", req.id);
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      req.headers["x-dayleaf"] !== "1"
    )
      fail(403, "Missing request header");
  });
  app.addHook("onResponse", async (req, res) => {
    requests.inc({
      route: req.routeOptions.url ?? "unknown",
      status: res.statusCode,
    });
  });
  app.setErrorHandler((err: Error & { statusCode?: number }, req, res) => {
    const status = err instanceof z.ZodError ? 400 : (err.statusCode ?? 500);
    if (status >= 500) req.log.error(err);
    res
      .code(status)
      .type("application/problem+json")
      .send({
        type: "about:blank",
        status,
        title:
          status >= 500
            ? "Unexpected server error"
            : err instanceof z.ZodError
              ? "Check the values you entered."
              : err.message,
      });
  });
  app.get("/service/live", async () => ({ status: "UP" }));
  app.get("/service/health", async () => {
    await db.query("SELECT 1");
    return { status: "UP" };
  });
  app.get("/service/info", async () => ({
    name: "habit-tracker",
    commit: process.env.COMMIT,
    branch: process.env.BRANCH,
    node: process.version,
  }));
  app.get("/openapi.json", async () => app.swagger());
  const key = secure ? "__Host-dayleaf" : "dayleaf";
  async function current(req: FastifyRequest) {
    const session = req.cookies[key];
    if (!session) return;
    return (
      await db.query<{ email: string }>(
        "SELECT email FROM sessions WHERE token=$1 AND expires>now()",
        [digest(session)],
      )
    ).rows[0]?.email;
  }
  async function user(req: FastifyRequest) {
    return (await current(req)) ?? fail(401, "Please sign in again.");
  }
  async function passwordMatches(email: string, password: string) {
    const result = await db.query<{ password: string }>(
      "SELECT password FROM users WHERE email=$1",
      [email],
    );
    return verify(password, result.rows[0]?.password);
  }
  async function startSession(
    req: FastifyRequest,
    res: FastifyReply,
    email: string,
  ) {
    const id = token(),
      seconds = 30 * 86400;
    await db.query(
      `WITH revoked AS (DELETE FROM sessions WHERE expires<=now() OR token=$1)
 INSERT INTO sessions(token,email,expires) VALUES ($2,$3,now()+$4 * interval '1 second')`,
      [digest(req.cookies[key] ?? ""), digest(id), email, seconds],
    );
    res.setCookie(key, id, {
      path: "/",
      sameSite: "lax",
      secure,
      httpOnly: true,
      maxAge: seconds,
    });
  }
  app.get("/api/session", async (req) => ({
    email: (await current(req)) ?? null,
  }));
  for (const action of ["sign-up", "sign-in"]) {
    app.post(
      "/api/" + action,
      { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
      async (req, res) => {
        const { email, password } = account.parse(req.body);
        if (action === "sign-up") {
          const hash = await passwordHash(password);
          if (
            !(
              await db.query(
                "INSERT INTO users(email,password) VALUES ($1,$2) ON CONFLICT DO NOTHING",
                [email, hash],
              )
            ).rowCount
          )
            fail(409, "This email is already registered.");
        } else {
          if (!(await passwordMatches(email, password)))
            fail(401, "Incorrect email or password.");
        }
        await startSession(req, res, email);
        return { email };
      },
    );
  }
  app.post("/api/sign-out", async (req, res) => {
    await db.query("DELETE FROM sessions WHERE token=$1", [
      digest(req.cookies[key] ?? ""),
    ]);
    res.clearCookie(key, { path: "/", secure });
    return { email: null };
  });

  const challengeKey = key + "-passkey";
  // Passkeys are bound to one host. Local development may use any port.
  function relyingParty(req: FastifyRequest): RelyingParty {
    if (frontendHost)
      return { id: frontendHost, origin: "https://" + frontendHost };
    const origin = req.headers.origin ?? "";
    if (secure || !/^http:\/\/localhost(:\d+)?$/.test(origin))
      fail(400, "Passkeys are not available at this address.");
    return { id: "localhost", origin };
  }
  function setChallenge(res: FastifyReply, id: string) {
    res.setCookie(challengeKey, id, {
      path: "/",
      sameSite: "strict",
      secure,
      httpOnly: true,
      maxAge: challengeSeconds,
    });
  }
  async function takeChallenge(
    req: FastifyRequest,
    res: FastifyReply,
    email: string | null,
  ) {
    res.clearCookie(challengeKey, { path: "/", secure });
    return (
      (await passkeys.consume(req.cookies[challengeKey] ?? "", email)) ??
      fail(400, "This passkey request expired. Please try again.")
    );
  }
  const passkeyLimit = {
    // Post-quantum keys and signatures can exceed the default body limit.
    bodyLimit: 32768,
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  };
  app.post("/api/sign-in/passkey/options", passkeyLimit, async (req, res) => {
    const { options, id } = await passkeys.signInOptions(relyingParty(req));
    setChallenge(res, id);
    return options;
  });
  app.post("/api/sign-in/passkey", passkeyLimit, async (req, res) => {
    const rp = relyingParty(req),
      response = credential.parse(req.body),
      challenge = await takeChallenge(req, res, null);
    const email = await passkeys
      .signIn(rp, challenge, response as unknown as AuthenticationResponseJSON)
      .catch((err) =>
        rejected(req, err, 401, "This passkey was not accepted."),
      );
    await startSession(req, res, email);
    return { email };
  });
  app.get("/api/passkeys", async (req) => passkeys.list(await user(req)));
  app.post("/api/passkeys/options", passkeyLimit, async (req, res) => {
    const email = await user(req),
      rp = relyingParty(req),
      { password } = account.pick({ password: true }).parse(req.body);
    // A passkey outlives the session, so an open session alone cannot add one.
    // Registration needs the challenge issued here, which enforces the check.
    if (!(await passwordMatches(email, password)))
      fail(403, "Incorrect password.");
    const { options, id } = await passkeys.registrationOptions(email, rp);
    setChallenge(res, id);
    return options;
  });
  app.post("/api/passkeys", passkeyLimit, async (req, res) => {
    const email = await user(req),
      rp = relyingParty(req),
      response = credential.parse(req.body),
      challenge = await takeChallenge(req, res, email);
    const added = await passkeys
      .register(
        email,
        rp,
        challenge,
        response as unknown as RegistrationResponseJSON,
      )
      .catch((err) =>
        rejected(req, err, 400, "This passkey could not be added."),
      );
    if (!added) fail(409, "This passkey is already registered.");
    return passkeys.list(email);
  });
  app.delete("/api/passkeys/:id", async (req) => {
    const email = await user(req);
    if (!(await passkeys.remove(email, id(req))))
      fail(404, "Passkey not found");
    return passkeys.list(email);
  });
  app.get("/api/habits", async (req) => store.list(await user(req)));
  app.post("/api/habits", async (req) => {
    const email = await user(req),
      h = details.parse(req.body);
    await db.query(
      "INSERT INTO habits(id,email,name,color,icon,weekly_limit) VALUES ($1,$2,$3,$4,$5,$6)",
      [randomUUID(), email, h.name, h.color, h.icon, h.weeklyLimit],
    );
    return store.list(email);
  });
  const id = (req: FastifyRequest) =>
    z.object({ id: z.uuid() }).parse(req.params).id;
  app.put("/api/habits/:id", async (req) => {
    const email = await user(req);
    if (!(await store.update(email, id(req), details.parse(req.body))))
      fail(404, "Habit not found");
    return store.list(email);
  });
  app.delete("/api/habits/:id", async (req) => {
    const email = await user(req);
    if (
      !(
        await db.query("DELETE FROM habits WHERE email=$1 AND id=$2", [
          email,
          id(req),
        ])
      ).rowCount
    )
      fail(404, "Habit not found");
    return store.list(email);
  });
  app.put("/api/habits/:id/days/:day", async (req) => {
    const email = await user(req),
      { day } = z.object({ day: z.iso.date() }).parse(req.params);
    const count = z
      .object({ count: z.int().min(0).max(99) })
      .parse(req.body).count;
    if (day > new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10))
      fail(400, "Cannot log future days");
    if (!(await store.log(email, id(req), day, count)))
      fail(404, "Habit not found");
    return store.list(email);
  });

  const pages = ["/", "/demo", "/sign-in", "/sign-up"];
  if (frontendHost) {
    for (const path of pages)
      app.get(path, (req, res) =>
        res.redirect(`https://${frontendHost}${req.url}`, 308),
      );
  } else if (html) {
    await app.register(files, { root, index: false });
    for (const url of pages)
      app.get(url, (_, res) => res.type("text/html").send(html));
  }
  return { app, registry };
}
