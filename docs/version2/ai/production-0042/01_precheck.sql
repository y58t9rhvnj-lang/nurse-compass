-- 読み取り専用。このファイルに更新文はありません。
-- 最終提出 2b03f0ab-850a-4ff9-a104-4fd57f71e43a を見ます。
-- 氏名、学籍番号、様式本文、AI本文は出しません。
-- 一度実行すると1つの表にまとまり、最終行が総合判定です。
-- 総合判定が ok のときだけ、0042 の適用準備へ進めます。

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
  select 60, '0042区分評価表', 'なし',
         coalesce(to_regclass('public.assessment_final_category_reviews')::text, 'なし')
  union all
  select 70, '0042採用履歴表', 'なし',
         coalesce(to_regclass('public.assessment_final_combined_ai_adoptions')::text, 'なし')
  union all
  select 80, '0042採用関数', '0',
         (select count(*)::text from pg_proc p
            join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in (
               'save_final_category_review',
               'adopt_final_combined_ai_candidate',
               'cancel_final_combined_ai_adoption',
               'return_final_category_review',
               'list_my_returned_final_category_reviews'
             ))
  union all
  select 90, '関連図評価のcapture_id', 'NO',
         (select is_nullable from information_schema.columns
           where table_schema = 'public'
             and table_name = 'assessment_final_related_diagram_reviews'
             and column_name = 'capture_id')
  union all
  select 100, '既存の関連図保存関数', '1',
         (select count(*)::text from pg_proc p
            join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname = 'save_final_related_diagram_review')
)
select check_item, expected_value, actual_value, judgment
from (
  select
    sort_order,
    check_item,
    expected_value,
    actual_value,
    case when actual_value = expected_value then 'ok' else 'ng' end as judgment
  from checks
  union all
  select
    999,
    '総合判定',
    'ok',
    case when exists (
      select 1 from checks where actual_value is distinct from expected_value
    ) then 'ng' else 'ok' end,
    case when exists (
      select 1 from checks where actual_value is distinct from expected_value
    ) then 'ng' else 'ok' end
) judged
order by sort_order;
