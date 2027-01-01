-- 0042 の切り戻し。提出、固定関連図、取得資料、AI候補、既存の教員評価は削除しません。
-- 教員が区分評価、採用、未提出者の関連図評価を1件でも保存していたら停止します。
-- BEGIN と COMMIT で囲んでいます。今回の準備では実行しません。

begin;

do $$
declare
  category_count int;
  adoption_count int;
  unsubmitted_rd_count int;
begin
  if to_regclass('public.assessment_final_category_reviews') is null
     or to_regclass('public.assessment_final_combined_ai_adoptions') is null then
    raise exception '0042_not_applied';
  end if;

  select count(*) into category_count from public.assessment_final_category_reviews;
  select count(*) into adoption_count from public.assessment_final_combined_ai_adoptions;
  select count(*) into unsubmitted_rd_count
  from public.assessment_final_related_diagram_reviews
  where unsubmitted_material_id is not null;

  if category_count > 0 or adoption_count > 0 or unsubmitted_rd_count > 0 then
    raise exception '0042 rollback stopped: teacher category data exists';
  end if;
end $$;

drop function if exists public.get_my_returned_final_category_review(uuid, text);
drop function if exists public.list_my_returned_final_category_reviews();
drop function if exists public.return_final_related_diagram_review(uuid);
drop function if exists public.return_final_category_review(uuid);
drop function if exists public.cancel_final_combined_ai_adoption(uuid);
drop function if exists public.adopt_final_combined_ai_candidate(uuid, text, text, text[], text, boolean);
drop function if exists public.save_final_related_diagram_review_target(uuid, uuid, jsonb, text, text, text, text, text, text);
drop function if exists public.save_final_category_review(uuid, uuid, text, uuid, uuid, jsonb, jsonb, text, text, text, text, text, text);
drop function if exists public.require_final_teacher();
drop function if exists public.final_category_score_or_null(jsonb);

drop table if exists public.assessment_final_combined_ai_adoptions;
drop table if exists public.assessment_final_category_reviews;

alter table public.assessment_final_related_diagram_reviews
  drop constraint if exists final_rd_reviews_target_check;
alter table public.assessment_final_related_diagram_reviews
  drop constraint if exists final_rd_reviews_adopted_level_check;
drop index if exists public.final_rd_reviews_material_uidx;

alter table public.assessment_final_related_diagram_reviews
  drop column if exists unsubmitted_material_id,
  drop column if exists adopted_level,
  drop column if exists returned_at,
  drop column if exists returned_by,
  drop column if exists return_revoked_at,
  drop column if exists return_revoked_by,
  drop column if exists return_revoke_reason;

alter table public.assessment_final_related_diagram_reviews
  alter column capture_id set not null;

commit;
