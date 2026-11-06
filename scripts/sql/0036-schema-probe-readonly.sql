-- =====================================================================
-- 0030 / 0036 スキーマ照合（読み取りのみ）
-- 本番プロジェクトでは実行してよいが、結果を見て適用判断すること。
-- このファイルは ALTER / INSERT を含まない。
-- =====================================================================

select current_database() as db, current_user as db_user, now() as probed_at;

-- 0030 系テーブル
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'related_diagram_records',
    'related_diagram_submissions',
    'related_diagram_reviews',
    'related_diagram_evaluation_candidates'
  )
order by table_name;

-- 0036 提出列
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'related_diagram_submissions'
  and column_name in (
    'assessment_milestone_id',
    'timing_status',
    'late_review_status',
    'form3_snapshot',
    'knowledge_snapshot'
  )
order by column_name;

-- milestone_type 制約
select pg_get_constraintdef(oid) as assessment_milestones_type_check
from pg_constraint
where conrelid = 'public.assessment_milestones'::regclass
  and conname = 'assessment_milestones_type_check';

-- 0036 RPC
select routine_name
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'submit_related_diagram_submission',
    'review_late_related_diagram_submission',
    'list_my_returned_related_diagram_reviews',
    'get_my_returned_related_diagram_review'
  )
order by routine_name;

-- 0037 は今回の人間評価検証の対象外。有無だけ見る。
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name like 'related_diagram_ai_evaluation%'
order by table_name;
