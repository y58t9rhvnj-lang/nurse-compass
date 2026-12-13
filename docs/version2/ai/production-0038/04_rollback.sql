-- Rolls back the two 0038 functions only.
-- Does not delete staging rows, requests, adoptions, audit logs, submissions,
-- reviews, or form 2 / form 3 rows.
-- If teacher_disposition has any recorded value, the column and those values stay.
-- The column is dropped only when every value is null.
-- Do not delete from supabase_migrations. That history table is not present.
-- Run the whole file once. Do not split statements.

begin;

drop function if exists public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text);
drop function if exists public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb);

do $$
declare
  kept int;
begin
  select count(*) into kept
  from public.related_diagram_ai_evaluation_staging
  where teacher_disposition is not null;

  if kept > 0 then
    raise notice 'teacher_disposition has % values; column kept', kept;
  else
    alter table public.related_diagram_ai_evaluation_staging
      drop constraint if exists rd_ai_eval_staging_teacher_disposition_check;
    alter table public.related_diagram_ai_evaluation_staging
      drop column if exists teacher_disposition;
  end if;
end $$;

commit;
