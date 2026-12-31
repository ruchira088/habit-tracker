import Fastify, { type FastifyRequest } from "fastify";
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
import { Registry, Counter } from "prom-client";

function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}
export async function createApp(
  databaseUrl: string,
  secure = false,
  logger = true,
  frontendHost?: string,
) {
  const store = await openStore(databaseUrl),
    { db } = store;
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
          const result = await db.query<{ password: string }>(
            "SELECT password FROM users WHERE email=$1",
            [email],
          );
          if (!(await verify(password, result.rows[0]?.password)))
            fail(401, "Incorrect email or password.");
        }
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
