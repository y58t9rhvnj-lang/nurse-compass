-- DO NOT RUN on production.
-- The history query below errors because supabase_migrations.schema_migrations
-- does not exist. 0037 and 0038 were already confirmed complete.
-- Read-only. No student rows are selected.

select version, name
from supabase_migrations.schema_migrations
where name ilike '%0038%'
   or version = '0038'
order by version;

select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'related_diagram_ai_evaluation_staging'
  and column_name = 'teacher_disposition';

select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conname = 'rd_ai_eval_staging_teacher_disposition_check';

select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'import_related_diagram_ai_result',
    'import_related_diagram_ai_judgment',
    'set_related_diagram_ai_teacher_disposition',
    'adopt_related_diagram_ai_candidate'
  )
order by p.proname;

-- Both import functions must still exist. The new one must mention snapshot evidence.
select p.proname,
       position('evidence_not_in_snapshot' in pg_get_functiondef(p.oid)) > 0 as checks_snapshot_evidence,
       position('related_diagram_reviews' in pg_get_functiondef(p.oid)) > 0 as mentions_teacher_review_table
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'import_related_diagram_ai_result',
    'import_related_diagram_ai_judgment'
  );

select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'related_diagram_reviews',
    'related_diagram_ai_evaluation_requests',
    'related_diagram_ai_evaluation_staging',
    'related_diagram_ai_evaluation_adoptions',
    'related_diagram_ai_evaluation_audit_logs',
    'assessment_submissions',
    'assessment_ai_evaluation_staging'
  )
order by c.relname;

-- Expect:
--   teacher_disposition exists and is nullable.
--   import_related_diagram_ai_result still exists.
--   import_related_diagram_ai_judgment exists, security definer, checks_snapshot_evidence = true.
--   assessment_submissions and assessment_ai_evaluation_staging still exist.
--   AI tables and reviews keep RLS enabled.
