// Verifies coffee-level feedback (migration 0028) with REAL auth users against the live API:
// the exact reads the coffee page does, the override/reset writes, constraints and isolation.
// Run: node --env-file=.env.local scripts/verify-coffee-feedback.mjs
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(url, pub, { auth: { persistSession: false } });
const ts = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => {
  console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`);
  if (c) pass++; else fail++;
};
const mkUser = async (tag) => {
  const email = `cf-${tag}-${ts}@example.com`;
  const password = "passw0rd-test";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw si.error;
  return { id: data.user.id, client };
};

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  const held = [];
  for (const p of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
    const r = await db.query(`select has_table_privilege('anon','public.coffee_feedback',$1) v`, [p]);
    if (r.rows[0].v) held.push(p);
  }
  ok(held.length === 0, "anon holds no privilege on coffee_feedback", held.join(","));
} finally {
  await db.end();
}

const A = await mkUser("a");
const B = await mkUser("b");
try {
  const C = A.client;
  const { data: cats } = await C.from("tasting_categories").select("id, slug").order("sort_order");
  const acidity = cats.find((c) => c.slug === "acidity").id;
  const body = cats.find((c) => c.slug === "body").id;

  const ROASTER_NOTES = "Lemon curd, white peach, jasmine";
  const coffee = (await C.from("coffees").insert({ name: `FB ${ts}`, flavor_notes: ROASTER_NOTES }).select().single()).data;
  const bag = (await C.from("coffee_bags").insert({ coffee_id: coffee.id, status: "active", roast_date: "2026-11-01" }).select().single()).data;

  // Two sessions on the coffee, each with an acidity rating + note; only the second rates body.
  const mk = async (acid, acidNote, bodyRating, brewedAt) => {
    const s = (await C.from("sessions").insert({ recipe_type: "brewed_coffee", coffee_bag_id: bag.id }).select().single()).data;
    const t = (await C.from("tastings").insert({ session_id: s.id, overall_rating: 8 }).select().single()).data;
    await C.from("tasting_entries").insert({ tasting_id: t.id, category_id: acidity, rating: acid, notes: acidNote });
    if (bodyRating) await C.from("tasting_entries").insert({ tasting_id: t.id, category_id: body, rating: bodyRating });
    const up = await C.from("sessions").update({ status: "complete", brewed_at: brewedAt }).eq("id", s.id);
    return { s, err: up.error };
  };
  const s1 = await mk(3, "bright lemon", null, "2026-11-10T08:00:00Z");
  const s2 = await mk(4, "softer, stone fruit", 3, "2026-11-12T08:00:00Z");
  ok(!s1.err && !s2.err, "setup: two completed sessions with category ratings", s1.err?.message ?? s2.err?.message ?? "");
  // An ACTIVE session must not count.
  const s3 = (await C.from("sessions").insert({ recipe_type: "brewed_coffee", coffee_bag_id: bag.id }).select().single()).data;
  const t3 = (await C.from("tastings").insert({ session_id: s3.id }).select().single()).data;
  await C.from("tasting_entries").insert({ tasting_id: t3.id, category_id: acidity, rating: 1, notes: "IN PROGRESS" });

  // ---- the exact read the coffee page does -------------------------------------------------
  const read = await C.from("sessions")
    .select("id, brewed_at, created_at, coffee_bags!inner(coffee_id), tastings(overall_rating, tasting_entries(category_id, rating, notes))")
    .eq("status", "complete")
    .eq("coffee_bags.coffee_id", coffee.id);
  ok(!read.error && read.data.length === 2, "page read: only the two COMPLETED sessions", read.error?.message ?? `${read.data?.length}`);
  const sorted = read.data.sort((a, b) => (a.brewed_at ?? a.created_at).localeCompare(b.brewed_at ?? b.created_at));
  const acid = sorted.flatMap((s) => s.tastings?.[0]?.tasting_entries ?? []).filter((e) => e.category_id === acidity);
  const avg = Math.round((acid.reduce((a, e) => a + e.rating, 0) / acid.length) * 2) / 2;
  ok(avg === 3.5, "default rating: avg of 3 and 4 rounds to 3.5", String(avg));
  const notes = acid.map((e) => e.notes).join("\n\n");
  ok(notes === "bright lemon\n\nsofter, stone fruit", "default notes: appended oldest first", JSON.stringify(notes));
  ok(!notes.includes("IN PROGRESS"), "an in-progress session's notes are not included");

  // ---- override, partial override, reset ---------------------------------------------------
  const o1 = await C.from("coffee_feedback").upsert(
    { coffee_id: coffee.id, category_id: acidity, rating_override: 4.5, notes_override: null },
    { onConflict: "coffee_id,category_id" });
  ok(!o1.error, "override the rating only", o1.error?.message ?? "");
  const o2 = await C.from("coffee_feedback").upsert(
    { coffee_id: coffee.id, category_id: acidity, rating_override: 4.5, notes_override: "Lemon that rounds into peach." },
    { onConflict: "coffee_id,category_id" });
  ok(!o2.error, "then add notes to the same category (upsert, no duplicate)", o2.error?.message ?? "");
  const rows = (await C.from("coffee_feedback").select("category_id, rating_override, notes_override").eq("coffee_id", coffee.id)).data;
  ok(rows.length === 1 && Number(rows[0].rating_override) === 4.5 && rows[0].notes_override === "Lemon that rounds into peach.",
    "one row per category, both halves stored", JSON.stringify(rows));
  ok(typeof rows[0].rating_override === "number", "rating comes back as a number", typeof rows[0].rating_override);

  const half = await C.from("coffee_feedback").upsert(
    { coffee_id: coffee.id, category_id: body, rating_override: null, notes_override: "" },
    { onConflict: "coffee_id,category_id" });
  ok(!half.error, "notes overridden to empty (hide the auto notes) is allowed", half.error?.message ?? "");

  for (const bad of [5.5, 0.5, 3.7]) {
    const r = await C.from("coffee_feedback").upsert(
      { coffee_id: coffee.id, category_id: acidity, rating_override: bad },
      { onConflict: "coffee_id,category_id" });
    ok(!!r.error, `rating ${bad} rejected`, r.error?.code ?? "accepted");
  }

  const reset = await C.from("coffee_feedback").delete().eq("coffee_id", coffee.id).eq("category_id", acidity).select();
  ok(!reset.error && reset.data.length === 1, "reset deletes exactly that category's override");
  const left = (await C.from("coffee_feedback").select("category_id").eq("coffee_id", coffee.id)).data;
  ok(left.length === 1 && left[0].category_id === body, "...and leaves the other category alone");

  // ---- overall enjoyment: the coffee's rating_override, set and reset from Feedback ------------
  const ov = await C.from("coffees").update({ rating_override: 8.5 }).eq("id", coffee.id).select("rating_override").single();
  ok(!ov.error && Number(ov.data.rating_override) === 8.5, "overall enjoyment override saves", ov.error?.message ?? "");
  const ovReset = await C.from("coffees").update({ rating_override: null }).eq("id", coffee.id).select("rating_override").single();
  ok(!ovReset.error && ovReset.data.rating_override === null, "overall enjoyment resets to the average", ovReset.error?.message ?? "");

  // ---- the roaster's flavor notes are never touched by any Feedback write -------------------
  const fn = (await C.from("coffees").select("flavor_notes").eq("id", coffee.id).single()).data;
  ok(fn.flavor_notes === ROASTER_NOTES, "roaster flavor notes unchanged after every Feedback write", JSON.stringify(fn.flavor_notes));

  // ---- isolation ---------------------------------------------------------------------------
  const bSee = await B.client.from("coffee_feedback").select("id");
  ok(!bSee.error && bSee.data.length === 0, "another user sees none of A's feedback");
  const bDel = await B.client.from("coffee_feedback").delete().eq("coffee_id", coffee.id).select();
  ok((bDel.data ?? []).length === 0, "another user cannot reset A's feedback");
  const aStill = (await C.from("coffee_feedback").select("id").eq("coffee_id", coffee.id)).data;
  ok(aStill.length === 1, "...A's override is intact");
  const anonSee = await anon.from("coffee_feedback").select("id");
  ok(!!anonSee.error || anonSee.data.length === 0, "anonymous visitors read nothing", anonSee.error?.message ?? "");

  // ---- cascade -----------------------------------------------------------------------------
  // A coffee WITH sessions can't be deleted at all (sessions -> coffee_bags is ON DELETE
  // RESTRICT, pre-existing), so the cascade is checked on a coffee that has none.
  const lone = (await C.from("coffees").insert({ name: `Lone ${ts}` }).select().single()).data;
  await C.from("coffee_feedback").insert({ coffee_id: lone.id, category_id: acidity, rating_override: 2 });
  const del = await C.from("coffees").delete().eq("id", lone.id).select();
  const gone = await admin.from("coffee_feedback").select("id").eq("coffee_id", lone.id);
  ok(!del.error && del.data.length === 1 && gone.data.length === 0, "deleting a coffee removes its feedback",
    del.error?.message ?? "");
} finally {
  await admin.auth.admin.deleteUser(A.id);
  await admin.auth.admin.deleteUser(B.id);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
