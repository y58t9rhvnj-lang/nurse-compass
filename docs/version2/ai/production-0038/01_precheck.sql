-- DO NOT RUN on production.
-- Production has no supabase_migrations.schema_migrations table, so the query
-- below errors. 0037 and 0038 are already applied. Do not re-apply them.
-- Read-only intent only. This file has no INSERT, UPDATE, DELETE, or DDL.

-- 1. Migration history for the related-diagram chain.
select version, name
from supabase_migrations.schema_migrations
where version like '003%'
   or name ilike '%related_diagram%'
order by version;

-- 2. Tables that 0030, 0031, 0036, and 0037 create.
select n.nspname as schema_name, c.relname as table_name
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'related_diagram_records',
    'related_diagram_knowledge_groups',
    'related_diagram_knowledge_cards',
    'related_diagram_knowledge_connections',
    'related_diagram_knowledge_bindings',
    'related_diagram_submissions',
    'related_diagram_reviews',
    'related_diagram_evaluation_candidates',
    'related_diagram_ai_evaluation_requests',
    'related_diagram_ai_evaluation_staging',
    'related_diagram_ai_evaluation_adoptions',
    'related_diagram_ai_evaluation_audit_logs'
  )
order by c.relname;

-- 3. Columns 0038 depends on. route_scene is 0031. Snapshot and private_note are 0036.
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'related_diagram_records' and column_name = 'route_scene')
    or (table_name = 'related_diagram_submissions' and column_name in (
      'diagram_snapshot', 'form3_snapshot', 'knowledge_snapshot',
      'submission_number', 'assessment_milestone_id', 'student_user_id'
    ))
    or (table_name = 'related_diagram_reviews' and column_name in (
      'private_note', 'status', 'rubric_scores', 'related_diagram_submission_id'
    ))
    or (table_name = 'related_diagram_ai_evaluation_staging' and column_name in (
      'review_status', 'result_hash', 'raw_result_json', 'normalized_result_json',
      'submission_number', 'teacher_disposition'
    ))
  )
order by table_name, column_name;

-- 4. Functions. 0038 must not be present yet. 0037 import must exist before 0038.
select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'submit_related_diagram_submission',
    'list_my_returned_related_diagram_reviews',
    'get_my_returned_related_diagram_review',
    'import_related_diagram_ai_result',
    'adopt_related_diagram_ai_candidate',
    'import_related_diagram_ai_judgment',
    'set_related_diagram_ai_teacher_disposition'
  )
order by p.proname;

-- 5. RLS and who can select. Students must not have a policy on reviews or AI tables.
select c.relname as table_name, c.relrowsecurity as rls_enabled, p.polname, p.polroles::regrole[]
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public'
  and c.relname like 'related_diagram%'
order by c.relname, p.polname;

-- Expected before apply:
--   0030, 0031, 0036 objects exist.
--   0037 tables and import_related_diagram_ai_result exist. If they do not, apply
--   supabase/migrations/0037_related_diagram_ai_evaluation.sql before 0038.
--   import_related_diagram_ai_judgment does not exist yet.
--   teacher_disposition does not exist yet.
--   related_diagram_reviews and related_diagram_ai_* have RLS and no student select policy.
