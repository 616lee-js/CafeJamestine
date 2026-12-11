// Verifies the database privilege boundary for the two client-facing roles (0024, 0025).
//
// This is the check that RLS cannot make for you. A policy filters rows; a GRANT decides
// whether the operation is possible at all, and TRUNCATE in particular bypasses RLS outright —
// so a perfect set of policies can still sit on top of a role that can empty the table.
//
// Everything destructive runs inside a transaction that is ROLLED BACK, with each attempt in
// its own savepoint (a caught error would otherwise poison the transaction). Roles are
// simulated with a real JWT claim so auth.uid() resolves and RLS behaves as in production.
//
// Run: node --env-file=.env.local scripts/verify-privileges.mjs
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

let pass = 0;
let fail = 0;
const ok = (cond, label, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? `  — ${extra}` : ""}`);
  if (cond) pass++;
  else fail++;
};

const db = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});
await db.connect();

async function attempt(sql, params = []) {
  await db.query("savepoint s");
  try {
    const r = await db.query(sql, params);
    await db.query("release savepoint s");
    return { ok: true, rows: r.rows };
  } catch (e) {
    await db.query("rollback to savepoint s");
    return { ok: false, code: e.code, message: e.message.split("\n")[0] };
  }
}

/** Tables in public where `role` still holds `priv`. */
async function tablesWith(role, priv) {
  const r = await db.query(
    `select relname from pg_class
     where relnamespace='public'::regnamespace and relkind='r'
       and has_table_privilege($1,'public.'||quote_ident(relname),$2)
     order by relname`,
    [role, priv],
  );
  return r.rows.map((x) => x.relname);
}

console.log("server_version:", (await db.query("show server_version")).rows[0].server_version);

console.log("\n--- non-data privileges on public tables ---");
for (const [role, privs] of [
  ["anon", ["TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"]],
  ["authenticated", ["TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"]],
]) {
  for (const priv of privs) {
    const held = await tablesWith(role, priv);
    ok(held.length === 0, `${role} holds ${priv} on no table`, held.slice(0, 4).join(",") || "none");
  }
}

// service_role is intentionally untouched: trusted server identity, bypasses RLS by design,
// never reaches a browser. Asserted so a future "tidy-up" does not quietly change the decision.
const svcTrunc = await tablesWith("service_role", "TRUNCATE");
ok(svcTrunc.length > 0, "service_role deliberately KEEPS TRUNCATE (not a boundary)", `${svcTrunc.length} tables`);

console.log("\n--- data privileges still intact (the revokes were not too broad) ---");
const data = (
  await db.query(`
    select
      has_table_privilege('authenticated','public.coffees','SELECT') as a_sel,
      has_table_privilege('authenticated','public.coffees','INSERT') as a_ins,
      has_table_privilege('authenticated','public.coffees','UPDATE') as a_upd,
      has_table_privilege('authenticated','public.coffees','DELETE') as a_del,
      has_table_privilege('service_role','public.orders','SELECT')   as s_sel,
      has_table_privilege('anon','public.feedback','INSERT')          as anon_feedback_ins,
      has_table_privilege('anon','public.coffees','SELECT')           as anon_coffee_sel`)
).rows[0];
ok(data.a_sel && data.a_ins && data.a_upd && data.a_del, "authenticated keeps full CRUD on coffees");
ok(data.s_sel, "service_role keeps SELECT on orders");
// 0032 removed anon's last write: feedback is filed by signed-in users only.
ok(!data.anon_feedback_ins, "anon has no write at all — not even INSERT on feedback (0032)");
ok(!data.anon_coffee_sel, "anon still cannot SELECT coffees");

console.log("\n--- function EXECUTE ---");
const fns = await db.query(`
  select p.proname, p.prosecdef,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth
  from pg_proc p where p.pronamespace='public'::regnamespace order by p.proname`);
const byName = new Map(fns.rows.map((r) => [r.proname, r]));

// Internal helpers: no client role should reach these.
for (const fn of ["_setup_user_table", "_setup_seed_table", "set_updated_at", "prevent_column_change"]) {
  const r = byName.get(fn);
  ok(r && !r.anon && !r.auth, `${fn}() is not executable by anon or authenticated`);
}
// The intended public API surface, unchanged.
for (const fn of ["public_menu", "ordering_open", "place_order", "keep_alive_ping"]) {
  const r = byName.get(fn);
  ok(r && r.anon, `${fn}() is still executable by anon (intended)`);
}
const adm = byName.get("is_admin");
ok(adm && !adm.anon && adm.auth, "is_admin() stays authenticated-only");

// Admin-only RPCs: reachable by a signed-in admin, never by an anonymous visitor. set_menu_order
// rewrites the whole menu order, so anon holding EXECUTE on it would be a defacement vector.
const order = byName.get("set_menu_order");
ok(order && !order.anon && order.auth, "set_menu_order() is authenticated-only, never anon");

// THE INVARIANT that replaces the default-privileges fix Postgres will not apply for functions
// (see 0025). proacl IS NULL means "built-in default", and the built-in default for a function
// grants EXECUTE to PUBLIC — so any NULL here is a function the whole internet can call. Every
// function must carry an explicit revoke/grant pair instead.
const defaulted = (
  await db.query(`
    select proname from pg_proc
    where pronamespace='public'::regnamespace and proacl is null
    order by proname`)
).rows.map((r) => r.proname);
ok(
  defaulted.length === 0,
  "no function in public relies on the built-in default (which would grant PUBLIC execute)",
  defaulted.join(",") || "none",
);

console.log("\n--- defaults: a NEW table and a NEW function (rolled back) ---");
await db.query("begin");
try {
  await attempt("create table public.verify_priv_tbl (id int)");
  const newTable = (
    await db.query(`
      select
        has_table_privilege('anon','public.verify_priv_tbl','TRUNCATE')          as anon_trunc,
        has_table_privilege('anon','public.verify_priv_tbl','TRIGGER')           as anon_trig,
        has_table_privilege('anon','public.verify_priv_tbl','REFERENCES')        as anon_refs,
        has_table_privilege('anon','public.verify_priv_tbl','MAINTAIN')          as anon_maint,
        has_table_privilege('authenticated','public.verify_priv_tbl','TRUNCATE') as auth_trunc,
        has_table_privilege('authenticated','public.verify_priv_tbl','TRIGGER')  as auth_trig`)
  ).rows[0];
  ok(
    Object.values(newTable).every((v) => v === false),
    "a NEW table grants anon/authenticated no non-data privilege",
    JSON.stringify(newTable),
  );

  // A new function is PUBLIC-executable on creation and ALTER DEFAULT PRIVILEGES cannot change
  // that here (measured; see 0025's comment). So this is reported, not asserted — it is
  // platform behaviour, and asserting either way would only produce noise. The invariant that
  // actually guards it is the proacl check below.
  await attempt("create function public.verify_priv_fn() returns int language sql as 'select 1'");
  const newFn = (
    await db.query(`
      select has_function_privilege('anon','public.verify_priv_fn()','EXECUTE') as anon,
             (select proacl is null from pg_proc
              where proname='verify_priv_fn' and pronamespace='public'::regnamespace) as defaulted`)
  ).rows[0];
  console.log(
    `NOTE  a NEW function is anon-executable=${newFn.anon} (proacl defaulted=${newFn.defaulted})` +
      ` — every new function MUST carry its own "revoke execute ... from public"`,
  );

  // --- the regression that would hurt: writes and triggers must still work -------------------
  const coffee = (await db.query("select id, user_id, updated_at from public.coffees limit 1")).rows[0];
  if (coffee) {
    await db.query("set local role authenticated");
    await db.query(
      `select set_config('request.jwt.claims', json_build_object('sub',$1::text,'role','authenticated')::text, true)`,
      [coffee.user_id],
    );

    const upd = await attempt(
      "update public.coffees set notes = coalesce(notes,'') where id=$1 returning updated_at",
      [coffee.id],
    );
    ok(upd.ok, "authenticated can still UPDATE its own row", upd.message ?? "");
    ok(
      upd.ok && +upd.rows[0].updated_at !== +coffee.updated_at,
      "the set_updated_at trigger STILL FIRES after EXECUTE was revoked from PUBLIC",
    );

    const tru = await attempt("truncate public.coffees");
    ok(!tru.ok && tru.code === "42501", "authenticated can no longer TRUNCATE", tru.code ?? "allowed!");

    const rec = (await db.query("select id, recipe_type from public.recipes limit 1")).rows[0];
    if (rec) {
      const imm = await attempt(
        `update public.recipes set recipe_type = case when recipe_type='brewed_coffee'
           then 'specialty_drink' else 'brewed_coffee' end where id=$1`,
        [rec.id],
      );
      ok(
        !imm.ok && /immutable/.test(imm.message ?? ""),
        "the prevent_column_change trigger STILL FIRES (recipe_type stays write-once)",
        imm.message ?? "it was allowed",
      );
    }
    await db.query("reset role");
  }

  // anon's own surface, as the real role.
  await db.query("set local role anon");
  const menu = await attempt("select * from public.public_menu()");
  ok(menu.ok, "anon can still call public_menu()", menu.message ?? "");
  const ddl = await attempt("select public._setup_user_table('coffees')");
  ok(!ddl.ok && ddl.code === "42501", "anon cannot call the DDL helper", ddl.code ?? "allowed!");
  await db.query("reset role");
} finally {
  await db.query("rollback");
}

console.log("\n--- live API, as a real anonymous visitor ---");
await db.end();

const anon = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const menu = await anon.rpc("public_menu");
ok(!menu.error, "public_menu() over PostgREST", menu.error?.message ?? "");
const open = await anon.rpc("ordering_open");
ok(!open.error, "ordering_open() over PostgREST", open.error?.message ?? "");
const helper = await anon.rpc("_setup_user_table", { p_table: "coffees" });
ok(!!helper.error, "the DDL helper is refused over PostgREST", helper.error?.code ?? "NO ERROR");
const read = await anon.from("coffees").select("id").limit(1);
ok(!!read.error, "anon still cannot read coffees over PostgREST", read.error?.code ?? "NO ERROR");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
