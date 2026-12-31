import { createServer } from "node:http";
import { createApp } from "./web/routes.ts";
const production = process.env.NODE_ENV === "production";
if (production && !process.env.DATABASE_URL)
  throw new Error("DATABASE_URL is required in production");
const { app, registry } = await createApp(
  process.env.DATABASE_URL ??
    "postgresql://dayleaf:local-only@127.0.0.1:55432/dayleaf",
  production,
  true,
  process.env.FRONTEND_HOST,
);
const metrics = createServer(async (req, res) => {
  if (req.url !== "/metrics") {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", registry.contentType);
  res.end(await registry.metrics());
});
await app.listen({
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8080),
});
metrics.listen(
  Number(process.env.MANAGEMENT_PORT ?? 9090),
  process.env.HOST ?? "127.0.0.1",
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, async () => {
    metrics.close();
    await app.close();
  });
