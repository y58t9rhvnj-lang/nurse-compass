-- Read-only. Do not change scores, AI results, or student rows.

select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'assessment_final_category_reviews',
    'assessment_final_combined_ai_adoptions',
    'assessment_final_related_diagram_reviews'
  )
order by c.relname;

select table_name, column_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'assessment_final_category_reviews' and column_name in (
      'category', 'assessment_submission_id', 'unsubmitted_material_id',
      'item_rationales', 'adopted_snapshot', 'private_note', 'returned_at'
    ))
    or (table_name = 'assessment_final_related_diagram_reviews' and column_name in (
      'capture_id', 'unsubmitted_material_id', 'adopted_level', 'returned_at'
    ))
  )
order by table_name, column_name;

select p.proname, p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'save_final_category_review',
    'save_final_related_diagram_review_target',
    'adopt_final_combined_ai_candidate',
    'cancel_final_combined_ai_adoption',
    'return_final_category_review',
    'return_final_related_diagram_review',
    'list_my_returned_final_category_reviews',
    'get_my_returned_final_category_review',
    'save_final_related_diagram_review'
  )
order by p.proname;

select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'assessment_final_category_reviews',
    'assessment_final_combined_ai_adoptions'
  )
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select count(*)::int as combined_ai_candidates
from public.assessment_final_combined_ai_staging;

select count(*)::int as existing_submission_reviews
from public.assessment_reviews;

select count(*)::int as category_reviews
from public.assessment_final_category_reviews;

select count(*)::int as adoption_rows
from public.assessment_final_combined_ai_adoptions;

-- Expected after apply, before teacher use:
-- RLS is on. authenticated has SELECT only. anon has no grant.
-- Existing assessment_reviews and combined AI candidate counts are unchanged.
-- New review and adoption tables are empty until teachers act.
