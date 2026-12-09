// Verifies the café-session lifecycle (0022) and menu sections (0023).
//
// Two halves:
//   1. Structural, over a direct Postgres connection inside a transaction that is ROLLED BACK,
//      so the live sitting is never disturbed. Each attempt gets its own savepoint, because a
//      caught error would otherwise poison the whole transaction.
//   2. The anonymous boundary, over the real PostgREST API with the anon key — the only way to
//      prove what a visitor can actually reach.
//
// Run: node --env-file=.env.local scripts/verify-order-lifecycle.mjs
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

/** Runs sql in its own savepoint; returns the error code/message instead of throwing. */
async function attempt(sql, params = []) {
  await db.query("savepoint s");
  try {
    const r = await db.query(sql, params);
    await db.query("release savepoint s");
    return { ok: true, rows: r.rows };
  } catch (e) {
    await db.query("rollback to savepoint s");
    return { ok: false, code: e.code, message: e.message };
  }
}

console.log("\n--- structural (rolled back) ---");
await db.query("begin");
try {
  const owner = (await db.query("select user_id from public.home_cafe_sessions limit 1")).rows[0]
    ?.user_id;
  ok(!!owner, "an existing session gives us a user_id to attribute test rows to");

  // --- lifecycle column shape -----------------------------------------------------------------
  const chk = await attempt(
    "insert into public.home_cafe_sessions (user_id, name, status) values ($1,'bogus','paused')",
    [owner],
  );
  ok(!chk.ok && chk.code === "23514", "status CHECK rejects a value outside planned/active/ended");

  const planned = await attempt(
    "insert into public.home_cafe_sessions (user_id, name) values ($1,'verify-plan') returning id, status",
    [owner],
  );
  ok(
    planned.ok && planned.rows[0].status === "planned",
    "a new session defaults to planned",
    planned.ok ? "" : planned.message,
  );
  const plannedId = planned.rows?.[0]?.id;

  // --- one active at a time -------------------------------------------------------------------
  const incumbent = (
    await db.query("select id, name from public.home_cafe_sessions where status = 'active'")
  ).rows;
  ok(incumbent.length <= 1, "at most one session is active right now", `found ${incumbent.length}`);

  if (plannedId) {
    const clash = await attempt("update public.home_cafe_sessions set status='active' where id=$1", [
      plannedId,
    ]);
    if (incumbent.length === 1) {
      ok(
        !clash.ok && clash.code === "23505",
        "activating a second session is refused by the unique index",
      );
    } else {
      ok(clash.ok, "activating is allowed when nothing else is active");
    }
  }

  // --- reactivation keeps the orders ----------------------------------------------------------
  const withOrders = (
    await db.query(`
      select s.id, count(o.id)::int as n
      from public.home_cafe_sessions s
      join public.orders o on o.home_cafe_session_id = s.id
      group by s.id having count(o.id) > 0 limit 1`)
  ).rows[0];
  if (withOrders) {
    const before = withOrders.n;
    await attempt("update public.home_cafe_sessions set status='ended' where id=$1", [
      withOrders.id,
    ]);
    const after = (
      await db.query("select count(*)::int as n from public.orders where home_cafe_session_id=$1", [
        withOrders.id,
      ])
    ).rows[0].n;
    ok(after === before, "ending a session leaves its orders intact", `${before} -> ${after}`);
  } else {
    console.log("SKIP  no session has orders yet — reactivation-keeps-orders not exercised");
  }

  // --- orders never bleed across sessions -----------------------------------------------------
  const bleed = (
    await db.query(`
      select count(*)::int as n from public.orders o
      where not exists (
        select 1 from public.home_cafe_sessions s where s.id = o.home_cafe_session_id)`)
  ).rows[0].n;
  ok(bleed === 0, "every order points at a real session");

  // --- only an active session accepts orders --------------------------------------------------
  // Exercises the real place_order() as the real anon role. Everything here is inside the
  // transaction that gets rolled back, so the live sitting is closed and reopened only on paper.
  const liveItem = (await db.query("select id from public.menu_items where is_on_menu limit 1"))
    .rows[0];
  if (liveItem && plannedId) {
    await db.query("update public.home_cafe_sessions set status='ended' where status='active'");
    await db.query("set local role anon");
    const closed = await attempt("select public.place_order($1)", [liveItem.id]);
    await db.query("reset role");
    ok(
      !closed.ok && /ordering is closed/.test(closed.message ?? ""),
      "place_order refuses while no session is active",
      closed.message ?? "it succeeded",
    );

    await db.query("update public.home_cafe_sessions set status='active' where id=$1", [plannedId]);
    await db.query("set local role anon");
    const accepted = await attempt("select public.place_order($1)", [liveItem.id]);
    await db.query("reset role");
    ok(accepted.ok, "place_order accepts again once a session is activated", accepted.message ?? "");

    const landed = (
      await db.query("select count(*)::int as n from public.orders where home_cafe_session_id=$1", [
        plannedId,
      ])
    ).rows[0].n;
    ok(landed === 1, "the order is tied to the newly active session server-side", `n=${landed}`);
  } else {
    console.log("SKIP  no on-menu item — place_order gating not exercised");
  }

  // --- menu sections --------------------------------------------------------------------------
  const sec = await attempt(
    "insert into public.menu_sections (user_id, name, position) values ($1,'verify-section',99) returning id",
    [owner],
  );
  ok(sec.ok, "a menu section can be created", sec.ok ? "" : sec.message);
  const secId = sec.rows?.[0]?.id;

  const blank = await attempt(
    "insert into public.menu_sections (user_id, name) values ($1,'   ')",
    [owner],
  );
  ok(!blank.ok && blank.code === "23514", "a whitespace-only section name is rejected");

  if (secId) {
    const item = (await db.query("select id from public.menu_items limit 1")).rows[0];
    if (item) {
      await attempt("update public.menu_items set menu_section_id=$1 where id=$2", [
        secId,
        item.id,
      ]);
      const del = await attempt("delete from public.menu_sections where id=$1", [secId]);
      ok(del.ok, "a section with items filed under it can be deleted", del.ok ? "" : del.message);
      const survivor = (
        await db.query("select menu_section_id from public.menu_items where id=$1", [item.id])
      ).rows[0];
      ok(
        survivor && survivor.menu_section_id === null,
        "deleting a section only unfiles its items — it never deletes them",
      );
    }
  }

  // --- realtime -------------------------------------------------------------------------------
  const pub = (
    await db.query(`
      select count(*)::int as n from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='orders'`)
  ).rows[0].n;
  ok(pub === 1, "orders is in the supabase_realtime publication");

  // Tests the DATA privileges specifically. anon also holds TRUNCATE/REFERENCES/TRIGGER on
  // every table in this project — Supabase's platform-wide default privileges, not something
  // this schema grants — so "has any grant row" would be a meaningless assertion.
  const anonData = (
    await db.query(`
      select
        has_table_privilege('anon','public.menu_sections','SELECT') as sel,
        has_table_privilege('anon','public.menu_sections','INSERT') as ins,
        has_table_privilege('anon','public.menu_sections','UPDATE') as upd,
        has_table_privilege('anon','public.menu_sections','DELETE') as del`)
  ).rows[0];
  ok(
    !anonData.sel && !anonData.ins && !anonData.upd && !anonData.del,
    "anon has no select/insert/update/delete on menu_sections",
    JSON.stringify(anonData),
  );

  // --- 0024: anon must hold TRUNCATE nowhere ---------------------------------------------------
  // TRUNCATE bypasses RLS, so this is the one privilege no policy could have defended against.
  const stillTruncatable = (
    await db.query(`
      select relname from pg_class
      where relnamespace='public'::regnamespace and relkind='r'
        and has_table_privilege('anon','public.'||quote_ident(relname),'TRUNCATE')
      order by relname`)
  ).rows.map((r) => r.relname);
  ok(
    stillTruncatable.length === 0,
    "anon can TRUNCATE no table in public",
    stillTruncatable.join(",") || "none",
  );

  // The revoke only covered existing tables; this proves the default privilege was fixed too,
  // so the next create table does not hand it straight back. Created as postgres, exactly as
  // every migration in this repo is.
  await attempt("create table public.verify_default_acl (id int)");
  const freshTruncate = (
    await db.query(
      "select has_table_privilege('anon','public.verify_default_acl','TRUNCATE') as t",
    )
  ).rows[0].t;
  ok(freshTruncate === false, "a NEWLY created table grants anon no TRUNCATE");

  // Guard against the revoke having been too broad.
  const authKept = (
    await db.query(`
      select
        has_table_privilege('authenticated','public.menu_items','SELECT') as sel,
        has_table_privilege('authenticated','public.menu_items','INSERT') as ins,
        has_table_privilege('service_role','public.orders','SELECT') as svc
      `)
  ).rows[0];
  ok(
    authKept.sel && authKept.ins && authKept.svc,
    "authenticated and service_role keep their data privileges",
    JSON.stringify(authKept),
  );
} finally {
  await db.query("rollback");
  await db.end();
}

console.log("\n--- anonymous boundary (live, read-only) ---");
const anon = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const secRead = await anon.from("menu_sections").select("*").limit(1);
ok(!!secRead.error, "anon cannot read menu_sections directly", secRead.error?.code ?? "NO ERROR");

const sessRead = await anon.from("home_cafe_sessions").select("*").limit(1);
ok(!!sessRead.error, "anon still cannot read home_cafe_sessions", sessRead.error?.code ?? "NO ERROR");

const menu = await anon.rpc("public_menu");
ok(!menu.error, "anon can call public_menu()", menu.error?.message ?? "");
if (!menu.error) {
  const cols = Object.keys(menu.data?.[0] ?? {});
  ok(
    cols.includes("section_name") && cols.includes("section_position"),
    "public_menu() exposes the section name and order",
    cols.join(","),
  );
  ok(
    !cols.some((c) => ["user_id", "coffee_id", "recipe_id", "menu_section_id"].includes(c)),
    "public_menu() leaks no internal identifiers",
    cols.join(","),
  );
}

const open = await anon.rpc("ordering_open");
ok(!open.error && typeof open.data === "boolean", "ordering_open() returns a bare boolean");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
