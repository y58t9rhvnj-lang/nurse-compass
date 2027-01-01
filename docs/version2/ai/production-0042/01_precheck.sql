-- Read-only. Do not apply 0042 from this file.
-- Confirm 0039-0041 objects exist and 0042 objects do not.
-- Do not select student names, numbers, or submission bodies.

select c.relname as table_name
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'assessment_reviews',
    'assessment_final_related_diagram_reviews',
    'assessment_unsubmitted_evaluation_materials',
    'assessment_final_combined_ai_staging',
    'assessment_final_category_reviews',
    'assessment_final_combined_ai_adoptions'
  )
order by c.relname;

select column_name, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'assessment_final_related_diagram_reviews'
  and column_name in (
    'capture_id', 'unsubmitted_material_id', 'adopted_level',
    'returned_at', 'return_revoked_at'
  )
order by column_name;

select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'save_final_related_diagram_review',
    'save_final_category_review',
    'adopt_final_combined_ai_candidate',
    'cancel_final_combined_ai_adoption',
    'list_my_returned_final_category_reviews'
  )
order by p.proname;

select count(*)::int as combined_ai_candidates
from public.assessment_final_combined_ai_staging;

select count(*)::int as existing_submission_reviews
from public.assessment_reviews;

select count(*)::int as existing_final_related_diagram_reviews
from public.assessment_final_related_diagram_reviews;

-- Expected before apply:
-- 0042 tables and functions are absent.
-- capture_id is not nullable.
-- combined_ai_candidates remains the imported count.
-- existing_submission_reviews and related-diagram reviews are unchanged by this file.
