with checks as (
  select 10 as sort_order, '提出件数' as check_item, '81' as expected_value,
         (select count(*)::text from public.assessment_submissions
           where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a'
             and is_withdrawn = false) as actual_value
  union all
  select 20, '固定済み関連図', '66',
         (select count(*)::text from public.assessment_final_related_diagram_captures
           where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a')
  union all
  select 30, '教員取得資料', '1',
         (select count(*)::text from public.assessment_unsubmitted_evaluation_materials
           where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a')
  union all
  select 40, 'AI評価候補', '67',
         (select count(*)::text from public.assessment_final_combined_ai_staging
           where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a')
  union all
  select 50, '既存の教員評価下書き', '1',
         (select count(*)::text
            from public.assessment_reviews r
            join public.assessment_submissions s on s.id = r.assessment_submission_id
           where s.assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a')
  union all
  select 60,'関連図採用スナップショット','true',exists(select from information_schema.columns where table_schema='public' and table_name='assessment_final_related_diagram_reviews' and column_name='adopted_snapshot' and data_type='jsonb')::text
  union all select 70,'0043採用関数','true',(to_regprocedure('public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean,jsonb)') is not null)::text
  union all select 80,'0042互換','true',(to_regprocedure('public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean)') is not null)::text
  union all select 90,'コメント取消','true',(position('strengths_comment' in pg_get_functiondef('public.cancel_final_combined_ai_adoption(uuid)'::regprocedure)) > 0)::text
  union all select 91,'学生向け評価理由列','true',exists(select from information_schema.columns where table_schema='public' and table_name='assessment_final_category_reviews' and column_name='student_item_rationales')::text
  union all select 92,'学生向け保存関数','true',(to_regprocedure('public.save_final_category_review(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,text,text,text,text,text,jsonb)') is not null)::text
  union all select 95,'0042保存関数互換','true',(to_regprocedure('public.save_final_category_review(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text,text,text,text,text,text)') is not null)::text
  union all select 93,'学生返却の教員理由','false',(position('itemRationales' in pg_get_functiondef('public.get_my_returned_final_category_review(uuid,text)'::regprocedure)) > 0)::text
  union all select 94,'学生返却の学生向け理由','true',(position('studentItemRationales' in pg_get_functiondef('public.get_my_returned_final_category_review(uuid,text)'::regprocedure)) > 0)::text
  union all select 100,'区分評価','記録',count(*)::text from public.assessment_final_category_reviews
  union all select 110,'採用履歴','記録',count(*)::text from public.assessment_final_combined_ai_adoptions
  union all select 120,'採用済みLevel','記録',count(adopted_level)::text from public.assessment_final_related_diagram_reviews
)
select check_item, expected_value, actual_value, judgment
from (
  select
    sort_order,
    check_item,
    expected_value,
    actual_value,
    case when actual_value = expected_value then 'ok' else 'ng' end as judgment
  from checks where expected_value <> '記録'
  union all select sort_order,check_item,expected_value,actual_value,'compare' from checks where expected_value='記録'
  union all
  select
    999,
    '総合判定',
    'ok',
    case when exists (
      select 1 from checks where expected_value <> '記録' and actual_value is distinct from expected_value
    ) then 'ng' else 'ok' end,
    case when exists (
      select 1 from checks where expected_value <> '記録' and actual_value is distinct from expected_value
    ) then 'ng' else 'ok' end
) judged
order by sort_order;
