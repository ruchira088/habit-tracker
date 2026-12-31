import { connect } from "./database.ts";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import type { Habit } from "../../app/models/Habit.ts";

export async function openStore(url: string) {
  const db = await connect(url);
  async function list(email: string) {
    const result = await db.query<Habit>(
      `
 SELECT h.id,h.name,h.color,h.icon,h.weekly_limit AS "weeklyLimit",
   COALESCE(jsonb_object_agg(to_char(a.day,'YYYY-MM-DD'),a.count)
     FILTER (WHERE a.day IS NOT NULL), '{}'::jsonb) AS days
 FROM habits h LEFT JOIN activity a ON a.habit=h.id
 WHERE h.email=$1 GROUP BY h.id ORDER BY h.position`,
      [email],
    );
    return result.rows;
  }
  async function update(
    email: string,
    id: string,
    h: Pick<Habit, "name" | "color" | "icon" | "weeklyLimit">,
  ) {
    return (
      await db.query(
        "UPDATE habits SET name=$3,color=$4,icon=$5,weekly_limit=CASE WHEN $6 THEN $7 ELSE weekly_limit END WHERE email=$1 AND id=$2",
        [
          email,
          id,
          h.name,
          h.color,
          h.icon,
          h.weeklyLimit !== undefined,
          h.weeklyLimit,
        ],
      )
    ).rowCount;
  }
  async function log(email: string, id: string, day: string, count: number) {
    // Lock the owned habit for the statement so deletion cannot race a check-in.
    const owned =
      "WITH owned AS (SELECT id FROM habits WHERE email=$1 AND id=$2 FOR UPDATE)";
    const change = count
      ? "INSERT INTO activity(habit,day,count) SELECT id,$3,$4 FROM owned ON CONFLICT(habit,day) DO UPDATE SET count=EXCLUDED.count"
      : "DELETE FROM activity WHERE habit IN (SELECT id FROM owned) AND day=$3";
    const result = await db.query(
      owned + ", changed AS (" + change + ") SELECT id FROM owned",
      count ? [email, id, day, count] : [email, id, day],
    );
    return result.rowCount;
  }
  return { db, list, update, log };
}
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const token = () => randomBytes(32).toString("hex");
export async function passwordHash(password: string, salt = token()) {
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, maxmem: 160 * 1024 * 1024 },
      (err, value) => (err ? reject(err) : resolve(value)),
    ),
  );
  return salt + "." + key.toString("hex");
}
export async function verify(password: string, stored: string | undefined) {
  const hash = await passwordHash(password, stored?.split(".")[0]);
  return !!stored && timingSafeEqual(Buffer.from(stored), Buffer.from(hash));
}
