// Verifies migration 0031: an order is a RECORD (snapshot + source pointers), not a lock on the
// menu. Every behavioural check runs inside ONE transaction that is ROLLED BACK, so nothing is
// ever committed — no order reaches the live Orders screen, no menu item is really deleted.
// Run: node --env-file=.env.local scripts/verify-order-snapshot.mjs
import pg from "pg";

let pass = 0, fail = 0;
const ok = (c, label, extra = "") => {
  console.log(`${c ? "PASS" : "FAIL"}  ${label}${extra ? "  " + extra : ""}`);
  if (c) pass++; else fail++;
};
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

try {
  // ---- structure (committed state) ----------------------------------------------------------
  const cols = (await db.query(`
    select column_name, is_nullable from information_schema.columns
     where table_schema='public' and table_name='orders'
       and column_name in ('item_name','item_type','coffee_id','recipe_id','inventory_item_id','menu_item_id')`)).rows;
  const nn = Object.fromEntries(cols.map((c) => [c.column_name, c.is_nullable === "NO"]));
  ok(cols.length === 6, "orders has the snapshot and source columns");
  ok(nn.item_name && nn.item_type, "item_name and item_type are required");
  ok(nn.menu_item_id === false, "the menu-item link is optional");
  const fk = await one(`select pg_get_constraintdef(oid) d from pg_constraint where conname='orders_menu_item_id_fkey'`);
  ok(/ON DELETE SET NULL/.test(fk.d), "deleting a menu item clears the link instead of being refused", fk.d);
  const unsnapped = await one(`select count(*)::int n from public.orders where item_name is null or item_type is null`);
  ok(unsnapped.n === 0, "every existing order was backfilled");
  const acl = await one(`select proacl::text acl from pg_proc where proname='snapshot_order_item'`);
  ok(acl.acl !== null && !/=X\//.test(acl.acl.replace(/postgres=X\/postgres/, "")), "the trigger function is not world-executable", acl.acl);

  // ---- behaviour, rolled back --------------------------------------------------------------
  await db.query("begin");
  const owner = (await one(`select user_id from public.profiles where is_admin limit 1`)).user_id;
  const coffee = (await one(`select id from public.coffees where user_id = $1 limit 1`, [owner])).id;
  const sess = await one(`select id from public.home_cafe_sessions where status = 'active' limit 1`)
    ?? await one(`insert into public.home_cafe_sessions (user_id, name, status) values ($1, 'tx', 'active') returning id`, [owner]);

  const item = (await one(`insert into public.menu_items (user_id, item_type, coffee_id, public_name, is_on_menu)
                             values ($1, 'coffee', $2, 'TX Pour Over', true) returning id`, [owner, coffee])).id;

  // A visitor's order, through the real public path, as the anonymous role.
  await db.query(`set local role anon`);
  await db.query(`select public.place_order($1, 'TX Visitor', null)`, [item]);
  await db.query(`reset role`);
  const o1 = await one(`select * from public.orders where menu_item_id = $1`, [item]);
  ok(o1 && o1.item_name === "TX Pour Over" && o1.item_type === "coffee" && o1.coffee_id === coffee,
    "a visitor's order (place_order, as anon) snapshots the item and points at its coffee");

  await db.query(`update public.menu_items set public_name = 'Renamed' where id = $1`, [item]);
  ok((await one(`select item_name from public.orders where id = $1`, [o1.id])).item_name === "TX Pour Over",
    "renaming the menu item later doesn't rewrite the order");

  await db.query("savepoint s");
  let deleted = true;
  try { await db.query(`delete from public.menu_items where id = $1`, [item]); } catch (e) { deleted = false; console.log("   ", e.message); await db.query("rollback to savepoint s"); }
  ok(deleted, "a menu item WITH orders can now be deleted");
  const kept = await one(`select * from public.orders where id = $1`, [o1.id]);
  ok(kept && kept.menu_item_id === null && kept.item_name === "TX Pour Over" && kept.coffee_id === coffee,
    "the order survives: link cleared, snapshot and coffee pointer intact");

  // Specialty: the recipe pointer survives the menu item, and clears (not blocks) if the recipe goes.
  const recipe = (await one(`insert into public.recipes (user_id, recipe_type, name) values ($1, 'specialty_drink', 'TX Drink') returning id`, [owner])).id;
  const item2 = (await one(`insert into public.menu_items (user_id, item_type, recipe_id, public_name, is_on_menu)
                              values ($1, 'specialty', $2, 'TX Latte', false) returning id`, [owner, recipe])).id;
  const o2 = await one(`insert into public.orders (home_cafe_session_id, menu_item_id) values ($1, $2) returning *`, [sess.id, item2]);
  ok(o2.item_type === "specialty" && o2.recipe_id === recipe, "an admin-inserted order is snapshotted too (trigger, any path)");
  await db.query(`delete from public.menu_items where id = $1`, [item2]);
  await db.query(`delete from public.recipes where id = $1`, [recipe]);
  const o2b = await one(`select * from public.orders where id = $1`, [o2.id]);
  ok(o2b && o2b.recipe_id === null && o2b.item_name === "TX Latte", "deleting the recipe too clears the pointer; the order record stays");

  await db.query("savepoint s2");
  let bogus = false;
  try { await db.query(`insert into public.orders (home_cafe_session_id, menu_item_id) values ($1, gen_random_uuid())`, [sess.id]); bogus = true; }
  catch { await db.query("rollback to savepoint s2"); }
  ok(!bogus, "an order for a menu item that doesn't exist is refused");

  await db.query("rollback");
  const leaked = await one(`select count(*)::int n from public.orders where item_name in ('TX Pour Over','TX Latte')`);
  ok(leaked.n === 0, "nothing was committed");
} catch (e) {
  await db.query("rollback").catch(() => {});
  console.log("ERROR", e.message);
  fail++;
} finally {
  await db.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
