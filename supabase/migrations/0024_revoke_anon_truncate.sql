-- Hardening: take TRUNCATE away from anon.
--
-- THE FINDING. Supabase's platform default privileges hand `anon` `Dxtm` — TRUNCATE,
-- REFERENCES, TRIGGER, MAINTAIN — on every table in `public` the moment it is created. All 34
-- tables had it, schema_migrations included. Only the data privileges (select/insert/update/
-- delete) were withheld, which is why the anon boundary tests all passed: anon could not read
-- a row, but held TRUNCATE on the table it could not read.
--
-- WHY IT MATTERS. TRUNCATE bypasses RLS entirely. No policy can stop it, so the whole
-- row-level boundary this schema is built on would be irrelevant to it.
--
-- WHY IT WAS NOT EXPLOITABLE. anon reaches the database only through PostgREST, which exposes
-- no verb that maps to TRUNCATE, and anon has no SQL path of its own. The exposure was latent:
-- it would have become real the moment anything handed anon arbitrary SQL, or a SECURITY
-- DEFINER function truncated on its behalf. Revoked rather than left to that future.

revoke truncate on all tables in schema public from anon;

-- The revoke above only fixes the tables that exist TODAY. Without this, the next
-- `create table` hands TRUNCATE straight back.
--
-- Two default-ACL entries cover public tables, and which one applies depends on who creates
-- the table:
--   postgres       -> anon gets Dxtm          (this is the one migrations run under; fixed here)
--   supabase_admin -> anon gets arwdDxtm      (platform-managed; NOT reachable from this role)
--
-- The second entry is worth knowing about: a table created by supabase_admin rather than
-- postgres would grant anon full select/insert/update/delete, not merely TRUNCATE. `postgres`
-- is not a member of supabase_admin, so it cannot be altered here — it would need the Supabase
-- dashboard. Every migration in this repo runs as postgres, so the entry below is the one that
-- governs anything this schema creates.
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon;
