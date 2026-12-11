-- A coffee's own feedback, per tasting category: "the description of the coffee according to me".
--
-- The DEFAULT for each category is never stored. It is computed at read time from the coffee's
-- completed sessions (store facts, compute summaries): the category rating averaged and rounded
-- to 0.5, and the category notes appended in brew order.
--
-- A row here exists only when the owner has OVERRIDDEN a category. Each half overrides
-- independently — null means "use the computed default" — so a hand-written description can sit
-- beside a still-averaged number. Resetting a category deletes its row.

create table public.coffee_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  coffee_id uuid not null references public.coffees (id) on delete cascade,
  category_id uuid not null references public.tasting_categories (id) on delete cascade,
  -- Same 1–5 prominence scale as a session's category rating, at the 0.5 precision the
  -- averaged default is shown in.
  rating_override numeric(2,1)
    check (rating_override >= 1 and rating_override <= 5
           and rating_override * 2 = floor(rating_override * 2)),
  notes_override text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coffee_id, category_id)
);
select public._setup_user_table('coffee_feedback');
create index idx_coffee_feedback_coffee_id on public.coffee_feedback (coffee_id);
