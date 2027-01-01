import { afterAll, beforeAll, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { Client } from "pg";
import { createApp } from "../api/web/routes.ts";

const url =
  process.env.TEST_DATABASE_URL ??
  "postgresql://dayleaf:local-only@127.0.0.1:55433/dayleaf";
const origin = "http://localhost:5173";
const password = "correct-horse-battery";
const db = new Client({ connectionString: url });
type Api = Awaited<ReturnType<typeof createApp>>["app"];
let app: Api, peer: Api;
beforeAll(async () => {
  await db.connect();
  [{ app }, { app: peer }] = await Promise.all([
    createApp(url, false, false),
    createApp(url, false, false),
  ]);
});
afterAll(() => Promise.all([app.close(), peer.close(), db.end()]));

const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest();

// A minimal ES256 authenticator that reports no attestation.
function authenticator() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const { x, y } = publicKey.export({ format: "jwk" });
  const id = Buffer.from(crypto.getRandomValues(new Uint8Array(32)));
  const text = id.toString("base64url");
  let handle = "",
    counter = 0;
  const client = (type: string, challenge: string, from: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: from }));
  const head = (flags: number) => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([sha("localhost"), Buffer.from([flags]), count]);
  };
  const wrap = (response: object) => ({
    id: text,
    rawId: text,
    type: "public-key",
    clientExtensionResults: {},
    response,
  });
  return {
    create(options: any, from = origin) {
      handle = options.user.id;
      const data = Buffer.concat([
        head(0x45),
        Buffer.alloc(16),
        Buffer.from([0, id.length]),
        id,
        Buffer.from("a5010203262001215820", "hex"),
        Buffer.from(x!, "base64url"),
        Buffer.from("225820", "hex"),
        Buffer.from(y!, "base64url"),
      ]);
      return wrap({
        clientDataJSON: client(
          "webauthn.create",
          options.challenge,
          from,
        ).toString("base64url"),
        attestationObject: Buffer.concat([
          Buffer.from("a363666d74646e6f6e656761747453746d74a068", "hex"),
          Buffer.from("authData"),
          Buffer.from([0x58, data.length]),
          data,
        ]).toString("base64url"),
        transports: ["internal"],
      });
    },
    get(options: any, { from = origin, flags = 5, user = handle } = {}) {
      counter++;
      const data = head(flags),
        json = client("webauthn.get", options.challenge, from);
      return wrap({
        clientDataJSON: json.toString("base64url"),
        authenticatorData: data.toString("base64url"),
        signature: sign(
          "sha256",
          Buffer.concat([data, sha(json)]),
          privateKey,
        ).toString("base64url"),
        userHandle: user,
      });
    },
  };
}
// Each browser keeps its own cookies and can reach either pod.
function browser() {
  const jar: Record<string, string> = {};
  return async (
    method: "GET" | "POST" | "DELETE",
    path: string,
    payload?: object,
    { server = app, from = origin, ip = crypto.randomUUID() } = {},
  ) => {
    const response = await server.inject({
      method,
      url: "/api/" + path,
      cookies: jar,
      headers: { "x-dayleaf": "1", origin: from },
      remoteAddress: ip,
      payload,
    });
    for (const { name, value } of response.cookies) {
      if (value) jar[name] = value;
      else delete jar[name];
    }
    return response;
  };
}
async function account() {
  const email = crypto.randomUUID() + "@example.com",
    request = browser();
  const response = await request("POST", "sign-up", {
    email,
    password,
  });
  expect(response.statusCode).toBe(200);
  return { email, request };
}
async function enrolled() {
  const user = await account(),
    device = authenticator();
  const options = (
    await user.request("POST", "passkeys/options", { password })
  ).json();
  const added = await user.request("POST", "passkeys", device.create(options));
  expect(added.statusCode).toBe(200);
  return { ...user, device, options, passkey: added.json()[0] };
}

it("registers a passkey and signs in across instances without an email", async () => {
  const { email, device, options, request, passkey } = await enrolled();
  expect(Buffer.from(options.user.id, "base64url").toString()).not.toContain(
    email,
  );
  expect(passkey.lastUsed).toBeNull();

  const visitor = browser();
  const challenge = (await visitor("POST", "sign-in/passkey/options")).json();
  expect(challenge.allowCredentials ?? []).toEqual([]);
  const signedIn = await visitor(
    "POST",
    "sign-in/passkey",
    device.get(challenge),
    { server: peer },
  );
  expect(signedIn.statusCode).toBe(200);
  expect(signedIn.json()).toEqual({ email });
  expect((await visitor("GET", "session")).json()).toEqual({ email });
  expect((await request("GET", "passkeys")).json()[0].lastUsed).toBeTruthy();
});

it("accepts each challenge once, from the browser that requested it", async () => {
  const { device } = await enrolled();
  const visitor = browser(),
    attacker = browser();
  const options = (await visitor("POST", "sign-in/passkey/options")).json();
  const response = device.get(options);
  await attacker("POST", "sign-in/passkey/options");
  expect((await attacker("POST", "sign-in/passkey", response)).statusCode).toBe(
    401,
  );
  expect((await visitor("POST", "sign-in/passkey", response)).statusCode).toBe(
    200,
  );
  expect((await visitor("POST", "sign-in/passkey", response)).statusCode).toBe(
    400,
  );

  const late = (await visitor("POST", "sign-in/passkey/options")).json();
  await db.query(
    "UPDATE passkey_challenges SET expires=now()-interval '1 second' WHERE challenge=$1",
    [late.challenge],
  );
  expect(
    (await visitor("POST", "sign-in/passkey", device.get(late))).statusCode,
  ).toBe(400);
});

it("rejects other origins, missing user verification and mismatched accounts", async () => {
  const { device } = await enrolled();
  for (const change of [
    { from: "http://localhost:9999" },
    { flags: 1 },
    { user: "c29tZW9uZS1lbHNl" },
  ]) {
    const visitor = browser();
    const options = (await visitor("POST", "sign-in/passkey/options")).json();
    const response = await visitor(
      "POST",
      "sign-in/passkey",
      device.get(options, change),
    );
    expect(response.statusCode).toBe(401);
    expect((await visitor("GET", "session")).json()).toEqual({ email: null });
  }
  const unknown = browser();
  const options = (await unknown("POST", "sign-in/passkey/options")).json();
  expect(
    (await unknown("POST", "sign-in/passkey", authenticator().get(options)))
      .statusCode,
  ).toBe(401);
  expect(
    (
      await browser()("POST", "sign-in/passkey/options", undefined, {
        from: "http://127.0.0.1:8080",
      })
    ).statusCode,
  ).toBe(400);
});

it("isolates passkeys between accounts and stops removed ones signing in", async () => {
  const owner = await enrolled(),
    other = await account();
  expect((await browser()("GET", "passkeys")).statusCode).toBe(401);
  expect(
    (await browser()("POST", "passkeys/options", { password })).statusCode,
  ).toBe(401);
  expect((await other.request("GET", "passkeys")).json()).toEqual([]);
  const path = "passkeys/" + owner.passkey.id;
  expect((await other.request("DELETE", path)).statusCode).toBe(404);

  const options = (
    await other.request("POST", "passkeys/options", { password })
  ).json();
  expect(
    (await other.request("POST", "passkeys", owner.device.create(options)))
      .statusCode,
  ).toBe(409);
  // A sign-in challenge cannot be used to register.
  const signIn = (
    await other.request("POST", "sign-in/passkey/options")
  ).json();
  expect(
    (
      await other.request(
        "POST",
        "passkeys",
        authenticator().create({ ...options, challenge: signIn.challenge }),
      )
    ).statusCode,
  ).toBe(400);

  expect((await owner.request("DELETE", path)).json()).toEqual([]);
  const visitor = browser();
  const challenge = (await visitor("POST", "sign-in/passkey/options")).json();
  expect(
    (
      await visitor(
        "POST",
        "sign-in/passkey",
        owner.device.get(challenge, { user: owner.options.user.id }),
      )
    ).statusCode,
  ).toBe(401);
});

it("requires the account password before adding a passkey", async () => {
  const { request } = await account();
  const missing = await request("POST", "passkeys/options", {});
  expect(missing.statusCode).toBe(400);
  const wrong = await request("POST", "passkeys/options", {
    password: "wrong-horse-battery",
  });
  expect(wrong.statusCode).toBe(403);
  expect(wrong.json().challenge).toBeUndefined();
  expect(wrong.cookies).toEqual([]);
  expect((await request("GET", "session")).json().email).toBeTruthy();

  // A challenge from public sign-in must not bypass the password check.
  const { challenge } = (
    await request("POST", "sign-in/passkey/options")
  ).json();
  const forged = authenticator().create({ challenge, user: { id: "" } });
  expect((await request("POST", "passkeys", forged)).statusCode).toBe(400);
  expect((await request("GET", "passkeys")).json()).toEqual([]);
});

it("binds production passkeys to the frontend host", async () => {
  const { app: live } = await createApp(
    url,
    true,
    false,
    "dayleaf.example.com",
  );
  try {
    const response = await live.inject({
      method: "POST",
      url: "/api/sign-in/passkey/options",
      headers: { "x-dayleaf": "1", origin: "https://elsewhere.example.com" },
    });
    expect(response.json().rpId).toBe("dayleaf.example.com");
    expect(response.cookies[0]).toMatchObject({
      name: "__Host-dayleaf-passkey",
      secure: true,
      httpOnly: true,
    });
  } finally {
    await live.close();
  }
});
