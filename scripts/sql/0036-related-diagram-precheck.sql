-- =====================================================================
-- 0036 適用前確認（人間が SQL Editor で実行）
-- 未適用環境では新列が無い。SELECT は count(*) のみ。新列確認は postcheck へ。
-- このファイルは SQL 文言。実 PostgreSQL 実行結果ではない。
-- =====================================================================

-- A. 既存関連図提出の件数
select count(*) as related_diagram_submissions_count
from public.related_diagram_submissions;

-- B. 様式3保存件数（提出条件の母数。内容の完成判定はしない）
select count(*) as form3_records_count
from public.form3_records;

-- C. 既存様式提出の件数（回帰母数）
select count(*) as assessment_submissions_count
from public.assessment_submissions;

-- D. 既存様式評価の件数
select count(*) as assessment_reviews_count
from public.assessment_reviews;
