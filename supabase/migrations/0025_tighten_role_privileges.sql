-- Hardening, part 2: the rest of the privileges Supabase's defaults hand out.
--
-- 0024 took TRUNCATE from anon. This takes the siblings, and the bigger one it missed:
-- `authenticated` held TRUNCATE on all 34 tables too. TRUNCATE bypasses RLS, so any signed-in
-- user could have emptied every table in the app — including other users' rows — despite every
-- policy being correct. That is precisely the escalation RLS exists to prevent. It was
-- unreachable through PostgREST (no verb maps to TRUNCATE), the same latent-not-exploitable
-- shape as 0024, but it is the one that mattered most: this app gates signup behind invite
-- codes specifically so that signed-in is not the same as trusted.
--
-- Each revoke is paired with an ALTER DEFAULT PRIVILEGES, or the next `create table` /
-- `create function` hands the privilege straight back.
--
-- Verified before writing (rolled-back transaction, simulating each role with a real JWT):
-- authenticated keeps select/insert/update, loses TRUNCATE; anon keeps its four RPCs, loses the
-- DDL helpers; and both the set_updated_at and prevent_column_change triggers STILL FIRE after
-- EXECUTE is revoked from PUBLIC — Postgres checks EXECUTE when a trigger is created, not each
-- time it fires, so revoking does not break writes.

-- ---------------------------------------------------------------------------------------------
-- Tables: strip every non-data privilege from the two client-facing roles.
-- ---------------------------------------------------------------------------------------------
--
-- Why these three matter at all, since none is reachable today:
--   TRIGGER    — attach an existing function to a table. The worst of the three: paired with
--                any EXECUTE it becomes arbitrary code on someone else's writes.
--   REFERENCES — create a foreign key against the table, which leaks existence of values.
--   MAINTAIN   — PG17: VACUUM / ANALYZE / REINDEX / CLUSTER. Resource abuse, not disclosure.
-- Neither role has any legitimate use for one of them; both only ever read and write rows.

revoke references, trigger, maintain on all tables in schema public from anon;
revoke truncate, references, trigger, maintain on all tables in schema public from authenticated;

alter default privileges for role postgres in schema public
  revoke references, trigger, maintain on tables from anon;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from authenticated;

-- service_role is LEFT ALONE, deliberately. It is the trusted server identity: it bypasses RLS
-- by design, holds full select/insert/update/delete, and is never sent to a browser. Revoking
-- TRUNCATE from it would buy nothing — it can already DELETE every row — while breaking
-- maintenance paths like the planned image-orphan sweep. It is not a boundary, so there is
-- nothing to harden.

-- ---------------------------------------------------------------------------------------------
-- Functions: Postgres grants EXECUTE to PUBLIC on every new function.
-- ---------------------------------------------------------------------------------------------
--
-- The SECURITY DEFINER functions already revoke it explicitly (0017, 0020, 0021) and re-grant
-- to named roles, which is the convention. These four internal helpers never did, so anon could
-- call them over PostgREST. All four are SECURITY INVOKER, so the DDL helpers would have failed
-- on anon's own lack of ownership and the trigger functions do nothing useful called directly —
-- but a DDL helper should not be part of the public API surface at all.

revoke execute on function public._setup_user_table(text) from public;
revoke execute on function public._setup_seed_table(text) from public;
revoke execute on function public.set_updated_at() from public;
revoke execute on function public.prevent_column_change() from public;

-- An attempt to make that the default rather than a thing each migration must remember.
--
-- IT DOES NOT WORK HERE, and the statement is kept only so this file matches what was actually
-- run. Measured on this instance (Postgres 17.11): the entry it writes to pg_default_acl is
-- `{postgres=X/postgres}` — correct, and exactly what an explicit per-function revoke produces
-- — yet a function then created by postgres comes out with `proacl = NULL`, i.e. the built-in
-- default, which grants EXECUTE to PUBLIC. Five variants were tried (revoke execute, revoke
-- all, grant-to-owner-then-revoke, with and without FOR ROLE); all behaved identically.
--
-- The equivalent statement for TABLES, above, DOES apply: a new table comes out with the
-- default ACL stored on it. So this is specific to functions, and the cause is inside platform
-- behaviour rather than anything in this schema — stated as measured, not explained.
--
-- CONSEQUENCE, and it is a live rule, not a footnote: every new function in `public` is
-- PUBLIC-executable the moment it is created. A function that should not be is only safe once
-- it carries its own `revoke execute ... from public`, which is the convention the SECURITY
-- DEFINER functions already follow. `scripts/verify-privileges.mjs` asserts the invariant —
-- no function in `public` may have `proacl = NULL` — so a missed revoke fails there loudly
-- instead of shipping quietly.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
