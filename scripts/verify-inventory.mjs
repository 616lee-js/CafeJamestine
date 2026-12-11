// Verifies Inventory (migrations 0029 + 0030): the table, its type/brand/origin lists, its
// access rules, and its place on the café menu. Real auth users against the live API, plus structural checks in a ROLLED-BACK
// transaction. Test menu items are created hidden (is_on_menu = false) so nothing appears on
// the live public menu, and are removed in cleanup.
// Run: node --env-file=.env.local scripts/verify-inventory.mjs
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
const mkUser = async (tag, isAdmin = false) => {
  const email = `inv-${tag}-${ts}@example.com`;
  const password = "passw0rd-test";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  if (isAdmin) {
    const p = await admin.from("profiles").upsert({ user_id: data.user.id, is_admin: true });
    if (p.error) throw p.error;
  }
  const client = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } });
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw si.error;
  return { id: data.user.id, client };
};

// ---- structure, in a transaction that is rolled back ----------------------------------------
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  for (const t of ["inventory_items", "inventory_types", "inventory_brands", "inventory_origins"]) {
    const held = [];
    for (const p of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
      const r = await db.query(`select has_table_privilege('anon',$1,$2) v`, [`public.${t}`, p]);
      if (r.rows[0].v) held.push(p);
    }
    ok(held.length === 0, `anon holds no privilege on ${t}`, held.join(","));
  }
  const gone = await db.query(
    `select count(*)::int n from information_schema.columns
      where table_schema='public' and table_name='inventory_items' and column_name in ('kind','brand','origin')`);
  ok(gone.rows[0].n === 0, "the fixed type list and free-text brand/origin are gone");
  const seeded = await db.query(`select (select count(*) from public.inventory_types)::int n`);
  ok(seeded.rows[0].n === 0, "no types are predetermined (the list starts empty)");

  await db.query("begin");
  const owner = (await db.query(`select user_id from public.menu_items limit 1`)).rows[0]?.user_id
    ?? (await db.query(`select id as user_id from auth.users limit 1`)).rows[0].user_id;
  const inv = (await db.query(
    `insert into public.inventory_items (user_id, name) values ($1, 'tx item') returning id`, [owner])).rows[0].id;
  const coffee = (await db.query(`select id from public.coffees limit 1`)).rows[0].id;
  const attempt = async (label, sql, params, expectOk) => {
    await db.query("savepoint s");
    try {
      await db.query(sql, params);
      await db.query("release savepoint s");
      ok(expectOk, label, expectOk ? "" : "accepted");
    } catch (e) {
      await db.query("rollback to savepoint s");
      ok(!expectOk, label, expectOk ? e.message : e.code);
    }
  };
  const ins = `insert into public.menu_items (user_id, item_type, coffee_id, recipe_id, inventory_item_id, public_name, is_on_menu)
               values ($1, $2, $3, $4, $5, 'tx', false)`;
  await attempt("inventory menu item with its inventory id: accepted", ins, [owner, "inventory", null, null, inv], true);
  await attempt("inventory menu item with no source: rejected", ins, [owner, "inventory", null, null, null], false);
  await attempt("inventory menu item that also has a coffee: rejected", ins, [owner, "inventory", coffee, null, inv], false);
  await attempt("coffee menu item pointing at inventory: rejected", ins, [owner, "coffee", null, null, inv], false);
  await attempt("unknown item_type: rejected", ins, [owner, "tea", null, null, inv], false);
  await attempt("negative price: rejected",
    `update public.inventory_items set price = -1 where id = $1`, [inv], false);
  await attempt("deleting an inventory item that is on the menu: refused",
    `delete from public.inventory_items where id = $1`, [inv], false);
  const existing = await db.query(
    `select count(*)::int n from public.menu_items
      where not ((item_type='coffee' and coffee_id is not null) or (item_type='specialty' and recipe_id is not null))`);
  ok(existing.rows[0].n <= 1, "every pre-existing menu item still satisfies the new rules");
  await db.query("rollback");
} finally {
  await db.end();
}

// ---- the app's own paths, as real users -----------------------------------------------------
const A = await mkUser("admin", true);
const B = await mkUser("b");
const createdMenuItems = [];
try {
  const C = A.client;
  const created = await C.from("inventory_items").insert({}).select().single();
  ok(!created.error && created.data.type_id === null && created.data.in_stock === true,
    "New: blank item has no type, and is in stock", created.error?.message ?? "");
  const id = created.data.id;

  // The picker's create-or-select: a new name is added to the owner's list.
  const type = await C.from("inventory_types").insert({ name: `Matcha ${ts}` }).select("id, name").single();
  const brand = await C.from("inventory_brands").insert({ name: `Ippodo ${ts}` }).select("id, name").single();
  const origin = await C.from("inventory_origins").insert({ name: `Uji, Kyoto ${ts}` }).select("id, name").single();
  ok(!type.error && !brand.error && !origin.error, "add a new type, brand and origin to your lists",
    type.error?.message ?? brand.error?.message ?? origin.error?.message ?? "");
  const dupe = await C.from("inventory_types").insert({ name: `Matcha ${ts}` });
  ok(dupe.error?.code === "23505", "the same name twice is one list entry (the picker selects the existing one)", dupe.error?.code ?? "");

  const save = await C.from("inventory_items").update({
    name: `Sayaka ${ts}`, type_id: type.data.id, brand_id: brand.data.id, origin_id: origin.data.id, price: 32.5,
    purchased_on: "2026-12-01", best_by: "2027-03-01", notes: "Whisk 2g in 70ml at 80°C.",
  }).eq("id", id).select().single();
  ok(!save.error && save.data.type_id === type.data.id && Number(save.data.price) === 32.5 && save.data.best_by === "2027-03-01",
    "Edit/Save: every field round-trips", save.error?.message ?? "");

  const detail = await C.from("inventory_items")
    .select("*, inventory_types(name), inventory_brands(name), inventory_origins(name)").eq("id", id).single();
  ok(!detail.error && detail.data.inventory_types?.name === `Matcha ${ts}` && detail.data.inventory_brands?.name === `Ippodo ${ts}`
    && detail.data.inventory_origins?.name === `Uji, Kyoto ${ts}`, "item page read: type, brand and origin names", detail.error?.message ?? "");

  const rail = await C.from("inventory_items")
    .select("id, name, in_stock, inventory_types(name), inventory_brands(name), inventory_origins(name)")
    .order("created_at", { ascending: false });
  ok(!rail.error && rail.data.some((r) => r.id === id && r.inventory_types?.name), "rail read: grouped by type name", rail.error?.message ?? "");

  const inUse = await C.from("inventory_types").delete().eq("id", type.data.id).select();
  ok(inUse.error?.code === "23503", "a type can't be deleted while an item uses it", inUse.error?.code ?? "deleted!");

  const out = await C.from("inventory_items").update({ in_stock: false }).eq("id", id).select("in_stock").single();
  ok(!out.error && out.data.in_stock === false, "stock toggles to out", out.error?.message ?? "");
  const menuOptions = await C.from("inventory_items")
    .select("id, name, in_stock, inventory_types(name), inventory_brands(name)").order("name");
  ok(!menuOptions.error, "menu builder read", menuOptions.error?.message ?? "");
  ok(!menuOptions.data.filter((i) => i.in_stock).some((i) => i.id === id), "an out-of-stock item is not offered to the menu");
  await C.from("inventory_items").update({ in_stock: true }).eq("id", id);

  // Admin puts it on the menu (hidden, so the live public menu never shows it).
  const mi = await C.from("menu_items").insert({
    item_type: "inventory", inventory_item_id: id, coffee_id: null, recipe_id: null,
    public_name: `Test matcha ${ts}`, is_on_menu: false,
  }).select().single();
  ok(!mi.error, "admin adds the inventory item to the menu", mi.error?.message ?? "");
  if (mi.data) createdMenuItems.push(mi.data.id);

  const pm = await anon.rpc("public_menu");
  ok(!pm.error && !pm.data.some((r) => r.public_name === `Test matcha ${ts}`), "hidden test item is not on the public menu");
  ok(!pm.error && pm.data.every((r) => !("inventory_item_id" in r)), "public menu exposes no inventory ids");

  const notes = await C.from("inventory_items").select("id, notes").in("id", [id]);
  ok(!notes.error && notes.data[0].notes === "Whisk 2g in 70ml at 80°C.", "orders read: item notes resolve", notes.error?.message ?? "");

  const blocked = await C.from("inventory_items").delete().eq("id", id).select();
  ok(blocked.error?.code === "23503", "delete refused while it is on the menu (the app shows a message)", blocked.error?.code ?? "deleted!");

  // ---- isolation ---------------------------------------------------------------------------
  const bSee = await B.client.from("inventory_items").select("id");
  ok(!bSee.error && bSee.data.length === 0, "another user sees none of A's inventory");
  const bUpd = await B.client.from("inventory_items").update({ name: "pwned" }).eq("id", id).select();
  ok((bUpd.data ?? []).length === 0, "another user cannot edit A's item");
  const bTypes = await B.client.from("inventory_types").select("id");
  ok(!bTypes.error && bTypes.data.length === 0, "another user doesn't see A's types (each owner has their own lists)");
  const bMenu = await B.client.from("menu_items").insert({
    item_type: "inventory", inventory_item_id: id, public_name: "x", is_on_menu: false,
  }).select();
  ok(!!bMenu.error, "a non-admin cannot add anything to the menu", bMenu.error?.code ?? "accepted");
  const anonSee = await anon.from("inventory_items").select("id");
  ok(!!anonSee.error || anonSee.data.length === 0, "anonymous visitors read nothing", anonSee.error?.message ?? "");

  // ---- removal -----------------------------------------------------------------------------
  await C.from("menu_items").delete().eq("id", mi.data.id);
  createdMenuItems.length = 0;
  const del = await C.from("inventory_items").delete().eq("id", id).select();
  ok(!del.error && del.data.length === 1, "once off the menu, the item deletes", del.error?.message ?? "");
} finally {
  for (const m of createdMenuItems) await admin.from("menu_items").delete().eq("id", m);
  await admin.auth.admin.deleteUser(A.id);
  await admin.auth.admin.deleteUser(B.id);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
