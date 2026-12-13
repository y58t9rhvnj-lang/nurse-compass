-- Rolls back 0038 only. Keeps every staging row, request, adoption, audit log,
-- submission, review, and form 2 / form 3 row.
-- teacher_disposition values are removed with the column. The imported JSON stays.
-- Do not run this unless 0038 was applied and the new functions must be turned off.

drop function if exists public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text);
drop function if exists public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb);

alter table public.related_diagram_ai_evaluation_staging
  drop constraint if exists rd_ai_eval_staging_teacher_disposition_check;

alter table public.related_diagram_ai_evaluation_staging
  drop column if exists teacher_disposition;

-- 0037 functions and tables stay. The app, once rolled back to a build that
-- calls import_related_diagram_ai_result, can still import the old score JSON.
-- Qualitative results already stored remain in raw_result_json and are not deleted.

delete from supabase_migrations.schema_migrations
where version = '0038'
   or name = '0038_related_diagram_ai_judgment';
