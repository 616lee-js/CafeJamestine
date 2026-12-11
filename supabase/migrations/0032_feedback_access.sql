-- Feedback: only signed-in users may submit, and only the admin may read, edit or delete.
--
-- Before this, the table accepted inserts from ANYONE holding the public anon key (which ships
-- in every page by design), and every signed-in account could read, edit and delete every
-- entry. The widget now only appears to signed-in users, so the anonymous path is unused —
-- closing it removes a spam/abuse vector at no cost.

drop policy if exists feedback_insert_any on public.feedback;
drop policy if exists feedback_select_auth on public.feedback;
drop policy if exists feedback_update_auth on public.feedback;
drop policy if exists feedback_delete_auth on public.feedback;

-- The grant goes too, not only the policy: with no anon privilege at all, a future permissive
-- policy can't silently reopen anonymous writes.
revoke insert on public.feedback from anon;

-- Submit: any signed-in user, attributed to themselves (user_id defaults to auth.uid(); the
-- check stops anyone filing feedback in someone else's name).
create policy feedback_insert_own on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid());

-- Triage: the admin only.
create policy feedback_select_admin on public.feedback
  for select to authenticated
  using (public.is_admin());

create policy feedback_update_admin on public.feedback
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy feedback_delete_admin on public.feedback
  for delete to authenticated
  using (public.is_admin());
