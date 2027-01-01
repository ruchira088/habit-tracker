import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "tests/*.spec.ts",
  webServer: {
    command: "npm run serve",
    env: {
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        "postgresql://dayleaf:local-only@127.0.0.1:55433/dayleaf",
      PORT: "18763",
      MANAGEMENT_PORT: "18764",
    },
    url: "http://127.0.0.1:18763/service/health",
  },
  // Passkeys need a hostname instead of an IP address.
  use: { baseURL: "http://localhost:18763" },
});
