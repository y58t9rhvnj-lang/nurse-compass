-- =====================================================================
-- 0036 適用後確認（人間が SQL Editor で実行）
-- 新列・新 VIEW・新テーブルを使う確認はこちら。
-- このファイルは SQL 文言。実 PostgreSQL 実行結果ではない。
-- =====================================================================

-- A. 新列の付与
select count(*) as related_diagram_submissions_with_milestone
from public.related_diagram_submissions
where assessment_milestone_id is not null;

select count(*) as related_diagram_submissions_without_milestone
from public.related_diagram_submissions
where assessment_milestone_id is null;

-- B. 様式3なしの既存提出（削除・補完しない）
select count(*) as related_diagram_submissions_without_form3_snapshot
from public.related_diagram_submissions
where form3_snapshot is null;

-- C. 評価候補 VIEW（学生×milestone 1件）
select count(*) as related_diagram_evaluation_candidate_count
from public.related_diagram_evaluation_candidates;

select
  assessment_milestone_id,
  student_user_id,
  count(*) as candidate_rows
from public.related_diagram_evaluation_candidates
group by assessment_milestone_id, student_user_id
having count(*) > 1;

-- D. 関連図評価テーブル
select count(*) as related_diagram_reviews_count
from public.related_diagram_reviews;

select count(*) as related_diagram_reviews_completed
from public.related_diagram_reviews
where status = 'completed';

-- E. 既存様式提出・評価件数（回帰）
select count(*) as assessment_submissions_count
from public.assessment_submissions;

select count(*) as assessment_reviews_count
from public.assessment_reviews;

-- F. 旧採番 unique が消え、milestone×学生×提出番号だけが採番を制限する
--    Production 実名: related_diagram_submissions_related_diagram_id_submission_n_key
select conname
from pg_constraint
where conrelid = 'public.related_diagram_submissions'::regclass
  and conname = 'related_diagram_submissions_related_diagram_id_submission_n_key';

select indexname
from pg_indexes
where schemaname = 'public'
  and tablename = 'related_diagram_submissions'
  and indexname in (
    'related_diagram_submissions_related_diagram_id_submission_n_key',
    'uq_rd_submissions_milestone_student_number'
  )
order by indexname;
