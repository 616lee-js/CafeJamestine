// Verifies feedback access (migration 0032) with REAL accounts against the live API:
// signed-in users can file feedback in their own name; only the admin can read, edit or delete;
// anonymous visitors can do nothing. Only rows this script creates are ever written or deleted.
// Run: node --env-file=.env.local scripts/verify-feedback-access.mjs
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(url, pub, { auth: { persistSession: false } });
const ts = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`); c ? pass++ : fail++; };
const mkUser = async (tag, isAdmin) => {
  const email = `fb-${tag}-${ts}@example.com`, password = "passw0rd-test";
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  if (isAdmin) await service.from("profiles").upsert({ user_id: data.user.id, is_admin: true });
  const client = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw si.error;
  return { id: data.user.id, client };
};

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const anonPrivs = (await db.query(`select ${["select","insert","update","delete"].map((p) => `has_table_privilege('anon','public.feedback','${p}') ${p}`).join(",")}`)).rows[0];
ok(Object.values(anonPrivs).every((v) => !v), "anon holds no privilege on feedback", JSON.stringify(anonPrivs));
await db.end();

const A = await mkUser("admin", true);
const U = await mkUser("user", false);
const made = [];
try {
  // Anonymous visitor
  const anonIns = await anon.from("feedback").insert({ kind: "bug", body: `anon ${ts}` });
  ok(!!anonIns.error, "an anonymous visitor cannot file feedback", anonIns.error?.code ?? "accepted!");

  // Regular signed-in user: exactly what the widget sends (no .select()).
  const uIns = await U.client.from("feedback").insert({ kind: "request", body: `user ${ts}`, page_path: "/coffees" });
  ok(!uIns.error, "a signed-in user can file feedback (the widget's exact insert)", uIns.error?.message ?? "");
  const mine = (await service.from("feedback").select("id, user_id").eq("body", `user ${ts}`).single()).data;
  if (mine) made.push(mine.id);
  ok(mine?.user_id === U.id, "...attributed to them automatically");
  const forged = await U.client.from("feedback").insert({ kind: "bug", body: `forged ${ts}`, user_id: A.id });
  ok(!!forged.error, "...and never in someone else's name", forged.error?.code ?? "accepted!");
  const uRead = await U.client.from("feedback").select("id");
  ok(!uRead.error && uRead.data.length === 0, "a regular user cannot read any feedback, not even their own", `${uRead.data?.length} rows`);
  const uUpd = await U.client.from("feedback").update({ status: "complete" }).eq("id", mine.id).select();
  ok((uUpd.data ?? []).length === 0, "a regular user cannot change feedback");
  const uDel = await U.client.from("feedback").delete().eq("id", mine.id).select();
  ok((uDel.data ?? []).length === 0, "a regular user cannot delete feedback");

  // Admin
  const total = (await service.from("feedback").select("id", { count: "exact", head: true })).count;
  const aRead = await A.client.from("feedback").select("id");
  ok(!aRead.error && aRead.data.length === total, "the admin reads every entry", `${aRead.data?.length}/${total}`);
  const aUpd = await A.client.from("feedback").update({ status: "complete" }).eq("id", mine.id).select("status").single();
  ok(!aUpd.error && aUpd.data.status === "complete", "the admin can change status", aUpd.error?.message ?? "");
  const aDel = await A.client.from("feedback").delete().eq("id", mine.id).select();
  ok(!aDel.error && aDel.data.length === 1, "the admin can delete", aDel.error?.message ?? "");
  if (!aDel.error) made.length = 0;
} finally {
  for (const id of made) await service.from("feedback").delete().eq("id", id);
  await service.from("feedback").delete().in("body", [`anon ${ts}`, `forged ${ts}`]);
  await service.auth.admin.deleteUser(A.id);
  await service.auth.admin.deleteUser(U.id);
}
const left = (await service.from("feedback").select("id", { count: "exact", head: true }).like("body", `%${ts}`)).count;
ok(left === 0, "no test rows left behind");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
