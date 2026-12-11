// Verifies the recipe <-> coffee many-to-many link (migration 0027) with REAL auth users
// against the live API — the same path the app uses.
// Run: node --env-file=.env.local scripts/verify-recipe-coffees.mjs
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, secret, { auth: { persistSession: false } });
const anon = createClient(url, pub, { auth: { persistSession: false } });
const ts = Date.now();
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => {
  console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`);
  if (c) pass++; else fail++;
};

const mkUser = async (tag) => {
  const email = `rc-${tag}-${ts}@example.com`;
  const password = "passw0rd-test";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw si.error;
  return { id: data.user.id, client };
};

// ---- schema ---------------------------------------------------------------------------------
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  const col = await db.query(
    `select count(*)::int n from information_schema.columns
      where table_schema='public' and table_name='recipes' and column_name='coffee_id'`,
  );
  ok(col.rows[0].n === 0, "recipes.coffee_id dropped (one source of truth)");
  const privs = ["select", "insert", "update", "delete", "truncate", "references", "trigger"];
  const anonPrivs = [];
  for (const p of privs) {
    const r = await db.query(`select has_table_privilege('anon','public.recipe_coffees',$1) v`, [p]);
    if (r.rows[0].v) anonPrivs.push(p);
  }
  ok(anonPrivs.length === 0, "anon holds no privilege on recipe_coffees", anonPrivs.join(","));
} finally {
  await db.end();
}

const A = await mkUser("a");
const B = await mkUser("b");

try {
  const std = await A.client.from("recipes")
    .insert({ recipe_type: "brewed_coffee", name: `Std ${ts}`, is_standard: true }).select().single();
  const fav = await A.client.from("recipes")
    .insert({ recipe_type: "brewed_coffee", name: `Fav ${ts}`, is_favorite: true }).select().single();
  const c1 = await A.client.from("coffees").insert({ name: `C1 ${ts}` }).select().single();
  const c2 = await A.client.from("coffees").insert({ name: `C2 ${ts}` }).select().single();
  ok(!std.error && !fav.error && !c1.error && !c2.error, "setup: 2 recipes, 2 coffees");

  // ---- the two things the old single coffee_id could not express ---------------------------
  const l1 = await A.client.from("recipe_coffees").insert({ recipe_id: std.data.id, coffee_id: c1.data.id }).select().single();
  const l2 = await A.client.from("recipe_coffees").insert({ recipe_id: std.data.id, coffee_id: c2.data.id }).select().single();
  ok(!l1.error && !l2.error, "a STANDARD recipe links to coffees", l1.error?.message ?? l2.error?.message ?? "");
  ok(!l2.error, "one recipe links to TWO coffees");

  const l3 = await A.client.from("recipe_coffees").insert({ recipe_id: fav.data.id, coffee_id: c1.data.id }).select().single();
  ok(!l3.error, "one coffee gets a SECOND recipe");

  const dup = await A.client.from("recipe_coffees").insert({ recipe_id: std.data.id, coffee_id: c1.data.id });
  ok(dup.error?.code === "23505", "duplicate link rejected (unique)", dup.error?.code ?? "no error");

  // ---- the exact read the orders screen does --------------------------------------------
  const orderRead = await A.client
    .from("recipe_coffees")
    .select("coffee_id, recipes(id, name, recipe_type, is_favorite, created_at, brew_methods(name), brewer_device_id, grinder_id, grind_setting, dose_grams, water_grams, water_temp_celsius, is_iced, ice_grams)")
    .in("coffee_id", [c1.data.id]);
  const forC1 = (orderRead.data ?? []).map((r) => r.recipes?.name).sort();
  ok(!orderRead.error && forC1.length === 2, "orders read: coffee 1 resolves both linked recipes",
    orderRead.error?.message ?? JSON.stringify(forC1));

  // ---- the exact reads the recipe and coffee pages do ------------------------------------
  const recipePage = await A.client.from("recipe_coffees").select("id, coffee_id, coffees(name)").eq("recipe_id", std.data.id);
  ok(!recipePage.error && recipePage.data.length === 2 && recipePage.data.every((r) => r.coffees?.name),
    "recipe page read: both coffees with names", recipePage.error?.message ?? "");
  const coffeePage = await A.client.from("recipe_coffees")
    .select("recipes(id, name, recipe_type, is_standard, is_favorite, brew_methods(name))").eq("coffee_id", c1.data.id);
  ok(!coffeePage.error && coffeePage.data.length === 2, "coffee page read: both recipes", coffeePage.error?.message ?? "");
  const rail = await A.client.from("recipes")
    .select("id, name, recipe_type, is_standard, is_favorite, brew_methods(name), recipe_coffees(coffees(name))")
    .eq("id", std.data.id).single();
  ok(!rail.error && rail.data.recipe_coffees.length === 2, "recipe rail read: embeds linked coffees", rail.error?.message ?? "");
  const wizard = await A.client.from("recipes").select("id, name, is_standard, recipe_coffees(coffees(name))").eq("id", std.data.id).single();
  ok(!wizard.error, "session wizard read: no longer embeds the dropped column", wizard.error?.message ?? "");

  // ---- unlink ------------------------------------------------------------------------------
  const un = await A.client.from("recipe_coffees").delete().eq("id", l2.data.id).select();
  ok(!un.error && un.data.length === 1, "unlink removes exactly one link");
  const after = await A.client.from("recipe_coffees").select("coffee_id").eq("recipe_id", std.data.id);
  ok(after.data.length === 1 && after.data[0].coffee_id === c1.data.id, "the other link survives");
  const stillThere = await A.client.from("coffees").select("id").eq("id", c2.data.id);
  ok(stillThere.data.length === 1, "unlinking never deletes the coffee");

  // ---- cascades ----------------------------------------------------------------------------
  await A.client.from("recipes").delete().eq("id", fav.data.id);
  const gone = await A.client.from("recipe_coffees").select("id").eq("recipe_id", fav.data.id);
  ok(gone.data.length === 0, "deleting a recipe removes its links");
  const c1still = await A.client.from("coffees").select("id").eq("id", c1.data.id);
  ok(c1still.data.length === 1, "...but not the coffee");

  // ---- isolation ---------------------------------------------------------------------------
  const bSees = await B.client.from("recipe_coffees").select("id");
  ok(!bSees.error && bSees.data.length === 0, "another user sees none of A's links");
  const bDel = await B.client.from("recipe_coffees").delete().eq("id", l1.data.id).select();
  ok((bDel.data ?? []).length === 0, "another user cannot unlink A's recipe");

  // A row pointing at A's recipe UUID can be written by B (FK checks bypass RLS — the same is
  // true of every user-owned child table here), but it reveals nothing and touches nothing:
  const bCoffee = await B.client.from("coffees").insert({ name: `B ${ts}` }).select().single();
  const bLink = await B.client.from("recipe_coffees")
    .insert({ recipe_id: std.data.id, coffee_id: bCoffee.data.id }).select("id, recipes(name)").single();
  ok(bLink.error || bLink.data.recipes === null, "cross-owner link reveals nothing of A's recipe",
    bLink.error?.message ?? JSON.stringify(bLink.data?.recipes));
  const aView = await A.client.from("recipe_coffees").select("id").eq("recipe_id", std.data.id);
  ok(aView.data.length === 1, "...and A's view of its recipe is unchanged");

  const anonSees = await anon.from("recipe_coffees").select("id");
  ok(!!anonSees.error || anonSees.data.length === 0, "anonymous visitors read nothing",
    anonSees.error?.message ?? `${anonSees.data.length} rows`);
} finally {
  await admin.auth.admin.deleteUser(A.id);
  await admin.auth.admin.deleteUser(B.id);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
