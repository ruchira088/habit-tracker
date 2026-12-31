import { it, expect } from "vitest";
import { createApp } from "../api/web/routes.ts";
import {
  calendar,
  shift,
  streak,
  reductionWeek,
} from "../app/services/calendar";

it("aligns Sunday columns, handles leap days and keeps a streak until today ends", () => {
  const dates = calendar("2027-01-01", 53);
  expect(dates).toHaveLength(371);
  expect(dates.at(-2)).toBe("2027-01-01");
  expect(shift("2024-03-01", -1)).toBe("2024-02-29");
  expect(streak({ "2026-12-31": 3, "2026-12-30": 2 }, "2027-01-01")).toBe(2);
});
it("redirects old pages to Dayleaf while keeping API requests on the origin", async () => {
  const url =
    process.env.TEST_DATABASE_URL ??
    "postgresql://dayleaf:local-only@127.0.0.1:55433/dayleaf";
  const { app } = await createApp(url, true, false, "dayleaf.example.com");
  try {
    for (const path of ["/", "/demo?from=bookmark", "/sign-in", "/sign-up"]) {
      const response = await app.inject(path);
      expect(response.statusCode).toBe(308);
      expect(response.headers.location).toBe(
        `https://dayleaf.example.com${path}`,
      );
    }
    expect((await app.inject("/assets/old.js")).statusCode).toBe(404);
    expect((await app.inject("/api/session")).json()).toEqual({ email: null });
  } finally {
    await app.close();
  }
});

it("isolates habits, revokes sessions and persists check-ins across sign-ins", async () => {
  const url =
    process.env.TEST_DATABASE_URL ??
    "postgresql://dayleaf:local-only@127.0.0.1:55433/dayleaf";
  const [{ app }, { app: peer }] = await Promise.all([
    createApp(url, false, false),
    createApp(url, false, false),
  ]);
  const suffix = crypto.randomUUID();

  try {
    const a = {
      email: `one-${suffix}@example.com`,
      password: "correct-horse-battery",
    };
    const h = { name: "Run", icon: 0, color: 1 };
    const request = (
      method: "GET" | "PUT" | "POST" | "DELETE",
      url: string,
      cookie = "",
      payload?: object,
    ) =>
      app.inject({
        method,
        url: "/api/" + url,
        headers: { cookie, "x-dayleaf": "1" },
        payload,
      });
    expect((await request("GET", "habits")).statusCode).toBe(401);
    const signup = await request("POST", "sign-up", "", a);
    expect(signup.statusCode).toBe(200);
    const first = signup.cookies[0]!;
    expect(first.httpOnly).toBe(true);
    const cookie = "dayleaf=" + first.value;
    const id = (await request("POST", "habits", cookie, h)).json()[0].id;
    const path = "habits/" + id;
    const day = path + "/days/2026-12-31";
    expect((await request("PUT", day, cookie, { count: -1 })).statusCode).toBe(
      400,
    );
    expect((await request("PUT", day, cookie, { count: 3 })).statusCode).toBe(
      200,
    );
    const readPeer = () =>
      peer.inject({ url: "/api/habits", headers: { cookie } });
    expect((await readPeer()).json()).toEqual([
      { ...h, weeklyLimit: null, id, days: { "2026-12-31": 3 } },
    ]);
    for (const weeklyLimit of [-1, 694, 1.5]) {
      expect(
        (await request("PUT", path, cookie, { ...h, weeklyLimit })).statusCode,
      ).toBe(400);
    }
    await request("PUT", path, cookie, { ...h, weeklyLimit: 0 });
    await request("PUT", path, cookie, h);
    expect((await readPeer()).json()[0].weeklyLimit).toBe(0);
    await request("PUT", path, cookie, { ...h, weeklyLimit: null });
    expect((await readPeer()).json()[0].days).toEqual({ "2026-12-31": 3 });
    const concurrent = await Promise.all(
      [app, peer].map((server, index) =>
        server.inject({
          method: "PUT",
          url: "/api/" + day,
          headers: { cookie, "x-dayleaf": "1" },
          payload: { count: index + 4 },
        }),
      ),
    );
    expect(concurrent.map((r) => r.statusCode)).toEqual([200, 200]);
    expect([4, 5]).toContain((await readPeer()).json()[0].days["2026-12-31"]);
    await request("PUT", day, cookie, { count: 3 });
    const other =
      "dayleaf=" +
      (
        await request("POST", "sign-up", "", {
          ...a,
          email: `two-${suffix}@example.com`,
        })
      ).cookies[0]!.value;
    expect((await request("GET", "habits", other)).json()).toEqual([]);
    expect((await request("PUT", path, other, h)).statusCode).toBe(404);
    expect((await request("PUT", day, other, { count: 4 })).statusCode).toBe(
      404,
    );
    expect((await request("DELETE", path, other)).statusCode).toBe(404);
    await request("POST", "sign-out", cookie);
    expect((await readPeer()).statusCode).toBe(401);
    expect((await request("GET", "habits", cookie)).statusCode).toBe(401);
    expect(
      (
        await request("POST", "sign-in", "", {
          ...a,
          password: "wrong password",
        })
      ).statusCode,
    ).toBe(401);
    const next =
      "dayleaf=" + (await request("POST", "sign-in", "", a)).cookies[0]!.value;
    expect((await request("GET", "habits", next)).json()).toEqual([
      { ...h, weeklyLimit: null, id, days: { "2026-12-31": 3 } },
    ]);
    expect(
      (await request("PUT", day, next, { count: 0 })).json()[0].days,
    ).toEqual({});
    expect((await request("DELETE", path, next)).json()).toEqual([]);
    const reduced = { ...h, name: "Sugary drinks", weeklyLimit: 4 };
    const [created] = (await request("POST", "habits", next, reduced)).json();
    expect(created).toMatchObject(reduced);
    expect(
      (
        await request("PUT", "habits/" + created.id, other, {
          ...reduced,
          weeklyLimit: 0,
        })
      ).statusCode,
    ).toBe(404);
    expect((await request("GET", "habits", next)).json()[0].weeklyLimit).toBe(
      4,
    );
    expect((await app.inject("/service/health")).json().status).toBe("UP");
    expect(
      (await app.inject("/openapi.json")).json().paths["/api/habits"],
    ).toBeTruthy();
  } finally {
    await Promise.all([app.close(), peer.close()]);
  }
});

it("counts occurrences from Monday through today against matching weekdays", () => {
  const days = {
    "2026-12-21": 4,
    "2026-12-26": 7,
    "2026-12-28": 2,
    "2027-01-01": 1,
    "2027-01-02": 5,
  };
  expect(reductionWeek(days, "2027-01-01")).toEqual({
    current: 3,
    previous: 4,
    start: "2026-12-28",
    end: "2027-01-03",
  });
  expect(reductionWeek(days, "2027-01-03").current).toBe(8);
  expect(reductionWeek(days, "2027-01-04").previous).toBe(2);
});
