-- 0042 の本番適用。対象が一致しない場合は全件停止します。
-- 既存の提出、固定関連図、取得資料、AI候補、教員評価下書きは変更しません。
-- このファイルは BEGIN と COMMIT で囲んでいます。今回の準備では実行しません。

begin;

do $$
declare
  v_submissions integer;
  v_diagrams integer;
  v_materials integer;
  v_candidates integer;
  v_reviews integer;
begin
  if to_regclass('public.assessment_final_category_reviews') is not null
     or to_regclass('public.assessment_final_combined_ai_adoptions') is not null then
    raise exception '0042_already_applied';
  end if;
  if to_regclass('public.assessment_final_related_diagram_captures') is null
     or to_regclass('public.assessment_unsubmitted_evaluation_materials') is null
     or to_regclass('public.assessment_final_combined_ai_staging') is null then
    raise exception '0042_target_mismatch';
  end if;

  select count(*) into v_submissions
  from public.assessment_submissions
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a'
    and is_withdrawn = false;
  select count(*) into v_diagrams
  from public.assessment_final_related_diagram_captures
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_materials
  from public.assessment_unsubmitted_evaluation_materials
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_candidates
  from public.assessment_final_combined_ai_staging
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_reviews
  from public.assessment_reviews r
  join public.assessment_submissions s on s.id = r.assessment_submission_id
  where s.assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';

  if v_submissions <> 81
     or v_diagrams <> 66
     or v_materials <> 1
     or v_candidates <> 67
     or v_reviews <> 1 then
    raise exception '0042_target_mismatch';
  end if;
end $$;

-- =====================================================================
-- 0042_final_category_reviews_and_adoption.sql
-- 最終提出の様式2・様式3・最終総括を独立保存し、一括AIを下書きへ採用する。
-- 既存の assessment_reviews、関連図評価、一括AI候補は書き換えない。
-- 評価基準、7観点、配点は変更しない。
-- =====================================================================

create table if not exists public.assessment_final_category_reviews (
  id                            uuid primary key default gen_random_uuid(),
  organization_id               uuid not null references public.organizations(id),
  assessment_cycle_id           uuid not null references public.assessment_cycles(id),
  assessment_milestone_id       uuid not null references public.assessment_milestones(id),
  student_user_id               uuid not null references auth.users(id),
  category                      text not null,
  assessment_submission_id      uuid null references public.assessment_submissions(id),
  unsubmitted_material_id       uuid null references public.assessment_unsubmitted_evaluation_materials(id),
  rubric_scores                 jsonb not null default '{}'::jsonb,
  item_rationales               jsonb not null default '{}'::jsonb,
  overall_comment               text not null default '',
  strengths_comment             text not null default '',
  next_steps_comment            text not null default '',
  missing_information_comment   text not null default '',
  private_note                  text not null default '',
  adopted_snapshot              jsonb null,
  status                        text not null default 'draft',
  returned_at                   timestamptz null,
  returned_by                   uuid null references auth.users(id),
  return_revoked_at             timestamptz null,
  return_revoked_by             uuid null references auth.users(id),
  return_revoke_reason          text null,
  created_at                    timestamptz not null default now(),
  created_by                    uuid not null references auth.users(id),
  updated_at                    timestamptz not null default now(),
  updated_by                    uuid not null references auth.users(id),
  completed_at                  timestamptz null,
  completed_by                  uuid null references auth.users(id),
  constraint final_category_reviews_category_check
    check (category in ('form2', 'form3', 'summative')),
  constraint final_category_reviews_status_check
    check (status in ('draft', 'completed')),
  constraint final_category_reviews_target_check check (
    (assessment_submission_id is not null and unsubmitted_material_id is null)
    or (assessment_submission_id is null and unsubmitted_material_id is not null)
  ),
  constraint final_category_reviews_return_revoke_consistency check (
    return_revoked_at is null
    or (returned_at is not null and return_revoked_by is not null)
  )
);

create unique index if not exists final_category_reviews_submission_uidx
  on public.assessment_final_category_reviews (assessment_submission_id, category)
  where assessment_submission_id is not null;

create unique index if not exists final_category_reviews_material_uidx
  on public.assessment_final_category_reviews (unsubmitted_material_id, category)
  where unsubmitted_material_id is not null;

create index if not exists final_category_reviews_milestone_idx
  on public.assessment_final_category_reviews (organization_id, assessment_milestone_id, student_user_id);

alter table public.assessment_final_related_diagram_reviews
  alter column capture_id drop not null;

alter table public.assessment_final_related_diagram_reviews
  add column if not exists unsubmitted_material_id uuid null
    references public.assessment_unsubmitted_evaluation_materials(id),
  add column if not exists adopted_level integer null,
  add column if not exists returned_at timestamptz null,
  add column if not exists returned_by uuid null references auth.users(id),
  add column if not exists return_revoked_at timestamptz null,
  add column if not exists return_revoked_by uuid null references auth.users(id),
  add column if not exists return_revoke_reason text null;

-- capture_id の UNIQUE は残す。NULL は複数可なので未提出資料の評価を共存できる。
-- 既存の save_final_related_diagram_review は ON CONFLICT (capture_id) を使う。
create unique index if not exists final_rd_reviews_material_uidx
  on public.assessment_final_related_diagram_reviews (unsubmitted_material_id)
  where unsubmitted_material_id is not null;

alter table public.assessment_final_related_diagram_reviews
  drop constraint if exists final_rd_reviews_target_check;
alter table public.assessment_final_related_diagram_reviews
  add constraint final_rd_reviews_target_check check (
    (capture_id is not null and unsubmitted_material_id is null)
    or (capture_id is null and unsubmitted_material_id is not null)
  );

alter table public.assessment_final_related_diagram_reviews
  drop constraint if exists final_rd_reviews_adopted_level_check;
alter table public.assessment_final_related_diagram_reviews
  add constraint final_rd_reviews_adopted_level_check check (
    adopted_level is null or (adopted_level >= 1 and adopted_level <= 5)
  );

create table if not exists public.assessment_final_combined_ai_adoptions (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id),
  assessment_milestone_id  uuid not null references public.assessment_milestones(id),
  student_user_id          uuid not null references auth.users(id),
  staging_id               uuid not null references public.assessment_final_combined_ai_staging(id),
  scope                    text not null,
  category                 text null,
  mode                     text not null,
  selection                jsonb not null default '{}'::jsonb,
  before_snapshot          jsonb not null,
  after_snapshot           jsonb not null,
  canceled_at              timestamptz null,
  canceled_by              uuid null references auth.users(id),
  created_at               timestamptz not null default now(),
  created_by               uuid not null references auth.users(id),
  constraint final_combined_ai_adoptions_scope_check
    check (scope in ('item', 'category', 'student')),
  constraint final_combined_ai_adoptions_mode_check
    check (mode in ('fill_empty', 'replace')),
  constraint final_combined_ai_adoptions_category_check
    check (
      category is null
      or category in ('form2', 'form3', 'related_diagram', 'summative')
    )
);

alter table public.assessment_final_category_reviews enable row level security;
alter table public.assessment_final_combined_ai_adoptions enable row level security;

drop policy if exists final_category_reviews_select_staff
  on public.assessment_final_category_reviews;
create policy final_category_reviews_select_staff
  on public.assessment_final_category_reviews
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());

drop policy if exists final_combined_ai_adoptions_select_staff
  on public.assessment_final_combined_ai_adoptions;
create policy final_combined_ai_adoptions_select_staff
  on public.assessment_final_combined_ai_adoptions
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());

revoke all on public.assessment_final_category_reviews from public, anon;
revoke all on public.assessment_final_combined_ai_adoptions from public, anon;
grant select on public.assessment_final_category_reviews to authenticated;
grant select on public.assessment_final_combined_ai_adoptions to authenticated;

create or replace function public.final_category_score_or_null(p_value jsonb)
returns integer
language sql
immutable
as $$
  select case
    when p_value is null or p_value = 'null'::jsonb then null
    when jsonb_typeof(p_value) = 'number'
      and (p_value::text)::numeric = trunc((p_value::text)::numeric)
      and (p_value::text)::integer between 1 and 5
      then (p_value::text)::integer
    else null
  end
$$;

create or replace function public.require_final_teacher()
returns table(uid uuid, org uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
begin
  if v_uid is null then
    return;
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;
  if v_role is distinct from 'teacher' or v_org is null then
    return;
  end if;
  uid := v_uid;
  org := v_org;
  return next;
end;
$$;

create or replace function public.save_final_category_review(
  p_milestone_id uuid,
  p_student_id uuid,
  p_category text,
  p_submission_id uuid,
  p_material_id uuid,
  p_rubric_scores jsonb,
  p_item_rationales jsonb,
  p_overall_comment text,
  p_strengths_comment text,
  p_next_steps_comment text,
  p_missing_information_comment text,
  p_private_note text,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_cycle uuid;
  v_id uuid;
  v_existing public.assessment_final_category_reviews%rowtype;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  if p_category not in ('form2', 'form3', 'summative') or p_status not in ('draft', 'completed') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if (p_submission_id is null) = (p_material_id is null) then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select assessment_cycle_id into v_cycle
  from public.assessment_milestones
  where id = p_milestone_id and organization_id = v_org and milestone_type = 'final';
  if v_cycle is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if p_submission_id is not null then
    if not exists (
      select 1 from public.assessment_submissions
      where id = p_submission_id
        and organization_id = v_org
        and assessment_milestone_id = p_milestone_id
        and student_user_id = p_student_id
        and is_withdrawn = false
    ) then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    select * into v_existing
    from public.assessment_final_category_reviews
    where assessment_submission_id = p_submission_id and category = p_category;
  else
    if not exists (
      select 1 from public.assessment_unsubmitted_evaluation_materials
      where id = p_material_id
        and organization_id = v_org
        and assessment_milestone_id = p_milestone_id
        and student_user_id = p_student_id
    ) then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    select * into v_existing
    from public.assessment_final_category_reviews
    where unsubmitted_material_id = p_material_id and category = p_category;
  end if;

  if v_existing.id is not null
     and v_existing.returned_at is not null
     and v_existing.return_revoked_at is null then
    return jsonb_build_object('ok', false, 'error', 'returned');
  end if;

  if v_existing.id is null then
    insert into public.assessment_final_category_reviews (
      organization_id, assessment_cycle_id, assessment_milestone_id, student_user_id,
      category, assessment_submission_id, unsubmitted_material_id,
      rubric_scores, item_rationales, overall_comment, strengths_comment,
      next_steps_comment, missing_information_comment, private_note,
      status, created_by, updated_by, completed_at, completed_by
    ) values (
      v_org, v_cycle, p_milestone_id, p_student_id,
      p_category, p_submission_id, p_material_id,
      coalesce(p_rubric_scores, '{}'::jsonb), coalesce(p_item_rationales, '{}'::jsonb),
      coalesce(p_overall_comment, ''), coalesce(p_strengths_comment, ''),
      coalesce(p_next_steps_comment, ''), coalesce(p_missing_information_comment, ''),
      coalesce(p_private_note, ''), p_status, v_uid, v_uid,
      case when p_status = 'completed' then now() else null end,
      case when p_status = 'completed' then v_uid else null end
    )
    returning id into v_id;
  else
    update public.assessment_final_category_reviews
    set rubric_scores = coalesce(p_rubric_scores, '{}'::jsonb),
        item_rationales = coalesce(p_item_rationales, '{}'::jsonb),
        overall_comment = coalesce(p_overall_comment, ''),
        strengths_comment = coalesce(p_strengths_comment, ''),
        next_steps_comment = coalesce(p_next_steps_comment, ''),
        missing_information_comment = coalesce(p_missing_information_comment, ''),
        private_note = coalesce(p_private_note, ''),
        status = p_status,
        updated_at = now(),
        updated_by = v_uid,
        completed_at = case when p_status = 'completed' then now() else completed_at end,
        completed_by = case when p_status = 'completed' then v_uid else completed_by end
    where id = v_existing.id
    returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'reviewId', v_id, 'status', p_status);
end;
$$;

create or replace function public.save_final_related_diagram_review_target(
  p_capture_id uuid,
  p_material_id uuid,
  p_rubric_scores jsonb,
  p_overall_comment text,
  p_strengths_comment text,
  p_next_steps_comment text,
  p_missing_information_comment text,
  p_private_note text,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_existing public.assessment_final_related_diagram_reviews%rowtype;
  v_id uuid;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  if p_status not in ('draft', 'completed') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if (p_capture_id is null) = (p_material_id is null) then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if p_capture_id is not null then
    if not exists (
      select 1 from public.assessment_final_related_diagram_captures
      where id = p_capture_id and organization_id = v_org
    ) then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    select * into v_existing
    from public.assessment_final_related_diagram_reviews
    where capture_id = p_capture_id;
  else
    if not exists (
      select 1 from public.assessment_unsubmitted_evaluation_materials
      where id = p_material_id and organization_id = v_org
    ) then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    select * into v_existing
    from public.assessment_final_related_diagram_reviews
    where unsubmitted_material_id = p_material_id;
  end if;

  if v_existing.id is not null
     and v_existing.returned_at is not null
     and v_existing.return_revoked_at is null then
    return jsonb_build_object('ok', false, 'error', 'returned');
  end if;

  if v_existing.id is null then
    insert into public.assessment_final_related_diagram_reviews (
      capture_id, unsubmitted_material_id, organization_id, rubric_scores,
      overall_comment, strengths_comment, next_steps_comment,
      missing_information_comment, private_note, status, updated_by
    ) values (
      p_capture_id, p_material_id, v_org, coalesce(p_rubric_scores, '{}'::jsonb),
      coalesce(p_overall_comment, ''), coalesce(p_strengths_comment, ''),
      coalesce(p_next_steps_comment, ''), coalesce(p_missing_information_comment, ''),
      coalesce(p_private_note, ''), p_status, v_uid
    )
    returning id into v_id;
  else
    update public.assessment_final_related_diagram_reviews
    set rubric_scores = coalesce(p_rubric_scores, '{}'::jsonb),
        overall_comment = coalesce(p_overall_comment, ''),
        strengths_comment = coalesce(p_strengths_comment, ''),
        next_steps_comment = coalesce(p_next_steps_comment, ''),
        missing_information_comment = coalesce(p_missing_information_comment, ''),
        private_note = coalesce(p_private_note, ''),
        status = p_status,
        updated_at = now(),
        updated_by = v_uid
    where id = v_existing.id
    returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'reviewId', v_id, 'status', p_status);
end;
$$;

create or replace function public.adopt_final_combined_ai_candidate(
  p_staging_id uuid,
  p_scope text,
  p_category text,
  p_keys text[],
  p_mode text,
  p_confirm_replace boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_staging public.assessment_final_combined_ai_staging%rowtype;
  v_result jsonb;
  v_before jsonb := '{}'::jsonb;
  v_after jsonb := '{}'::jsonb;
  v_mode text := coalesce(p_mode, 'fill_empty');
  v_adoption uuid;
  v_key text;
  v_item jsonb;
  v_score integer;
  v_rationale text;
  v_review public.assessment_final_category_reviews%rowtype;
  v_scores jsonb;
  v_rationales jsonb;
  v_snapshot jsonb;
  v_owned boolean;
  v_section jsonb;
  v_level integer;
  v_rd public.assessment_final_related_diagram_reviews%rowtype;
  v_rd_scores jsonb;
  v_capture uuid;
  v_milestone uuid;
  v_student uuid;
  v_cycle uuid;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  if p_scope not in ('item', 'category', 'student') or v_mode not in ('fill_empty', 'replace') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if v_mode = 'replace' and coalesce(p_confirm_replace, false) is not true then
    return jsonb_build_object('ok', false, 'error', 'confirm_replace');
  end if;

  select * into v_staging
  from public.assessment_final_combined_ai_staging
  where id = p_staging_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_result := v_staging.normalized_result;
  v_milestone := v_staging.assessment_milestone_id;

  if v_staging.assessment_submission_id is not null then
    select student_user_id, assessment_cycle_id into v_student, v_cycle
    from public.assessment_submissions
    where id = v_staging.assessment_submission_id;
    select id into v_capture
    from public.assessment_final_related_diagram_captures
    where assessment_submission_id = v_staging.assessment_submission_id;
  else
    select student_user_id, assessment_cycle_id into v_student, v_cycle
    from public.assessment_unsubmitted_evaluation_materials
    where id = v_staging.unsubmitted_material_id;
  end if;

  -- form categories
  foreach v_key in array array['form2', 'form3', 'summative']
  loop
    if p_scope = 'student' or p_category = v_key then
      if v_key = 'summative' then
        v_section := jsonb_build_object('status', 'saved', 'items', coalesce(v_result->'summativeProposal'->'items', '[]'::jsonb));
      else
        v_section := v_result->v_key;
      end if;

      if v_staging.assessment_submission_id is not null then
        select * into v_review
        from public.assessment_final_category_reviews
        where assessment_submission_id = v_staging.assessment_submission_id and category = v_key;
      else
        select * into v_review
        from public.assessment_final_category_reviews
        where unsubmitted_material_id = v_staging.unsubmitted_material_id and category = v_key;
      end if;

      if v_review.id is not null and (
        v_review.status = 'completed'
        or (v_review.returned_at is not null and v_review.return_revoked_at is null)
      ) then
        continue;
      end if;

      v_scores := coalesce(v_review.rubric_scores, '{}'::jsonb);
      v_rationales := coalesce(v_review.item_rationales, '{}'::jsonb);
      v_snapshot := coalesce(v_review.adopted_snapshot, jsonb_build_object('rubricScores', '{}'::jsonb, 'itemRationales', '{}'::jsonb));
      v_before := v_before || jsonb_build_object(v_key, jsonb_build_object('rubricScores', v_scores, 'itemRationales', v_rationales));

      if v_section->>'status' = 'saved' then
        for v_item in select value from jsonb_array_elements(coalesce(v_section->'items', '[]'::jsonb))
        loop
          if p_scope = 'item' and not (v_item->>'rubricKey' = any (coalesce(p_keys, array[]::text[]))) then
            continue;
          end if;
          v_score := public.final_category_score_or_null(v_item->'score');
          if v_score is null then
            continue;
          end if;
          v_rationale := coalesce(v_item->>'rationale', '');
          v_owned := false;
          if v_mode = 'fill_empty' then
            if (v_scores ? (v_item->>'rubricKey') and public.final_category_score_or_null(v_scores->(v_item->>'rubricKey')) is not null)
               or length(btrim(coalesce(v_rationales->>(v_item->>'rubricKey'), ''))) > 0 then
              if v_review.adopted_snapshot is null then
                v_owned := true;
              elsif public.final_category_score_or_null(v_scores->(v_item->>'rubricKey'))
                    is distinct from public.final_category_score_or_null(v_snapshot->'rubricScores'->(v_item->>'rubricKey'))
                 or btrim(coalesce(v_rationales->>(v_item->>'rubricKey'), ''))
                    is distinct from btrim(coalesce(v_snapshot->'itemRationales'->>(v_item->>'rubricKey'), '')) then
                v_owned := true;
              end if;
            end if;
          end if;
          if v_owned then
            continue;
          end if;
          v_scores := jsonb_set(v_scores, array[v_item->>'rubricKey'], to_jsonb(v_score), true);
          v_rationales := jsonb_set(v_rationales, array[v_item->>'rubricKey'], to_jsonb(v_rationale), true);
          v_snapshot := jsonb_set(v_snapshot, array['rubricScores', v_item->>'rubricKey'], to_jsonb(v_score), true);
          v_snapshot := jsonb_set(v_snapshot, array['itemRationales', v_item->>'rubricKey'], to_jsonb(v_rationale), true);
        end loop;
      end if;

      if v_review.id is null then
        insert into public.assessment_final_category_reviews (
          organization_id, assessment_cycle_id, assessment_milestone_id, student_user_id,
          category, assessment_submission_id, unsubmitted_material_id,
          rubric_scores, item_rationales, adopted_snapshot, status, created_by, updated_by
        ) values (
          v_org, v_cycle, v_milestone, v_student, v_key,
          v_staging.assessment_submission_id, v_staging.unsubmitted_material_id,
          v_scores, v_rationales, v_snapshot, 'draft', v_uid, v_uid
        );
      else
        update public.assessment_final_category_reviews
        set rubric_scores = v_scores,
            item_rationales = v_rationales,
            adopted_snapshot = v_snapshot,
            updated_at = now(),
            updated_by = v_uid
        where id = v_review.id;
      end if;
      v_after := v_after || jsonb_build_object(v_key, jsonb_build_object('rubricScores', v_scores, 'itemRationales', v_rationales));
    end if;
  end loop;

  if p_scope = 'student' or p_category = 'related_diagram' then
    v_level := public.final_category_score_or_null(v_result->'relatedDiagram'->'level');
    if v_staging.assessment_submission_id is not null then
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where capture_id = v_capture;
    else
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id;
    end if;
    v_rd_scores := coalesce(v_rd.rubric_scores, '{}'::jsonb);
    v_before := v_before || jsonb_build_object('related_diagram', jsonb_build_object('overall_level', v_rd_scores->'overall_level'));
    if v_result->'relatedDiagram'->>'status' = 'saved'
       and v_level is not null
       and (v_rd.id is null or (
         v_rd.status is distinct from 'completed'
         and (v_rd.returned_at is null or v_rd.return_revoked_at is not null)
       )) then
      v_owned := false;
      if v_mode = 'fill_empty'
         and public.final_category_score_or_null(v_rd_scores->'overall_level') is not null then
        if v_rd.adopted_level is null
           or public.final_category_score_or_null(v_rd_scores->'overall_level') is distinct from v_rd.adopted_level then
          v_owned := true;
        end if;
      end if;
      if not v_owned then
        v_rd_scores := jsonb_set(v_rd_scores, array['overall_level'], to_jsonb(v_level), true);
        if v_rd.id is null then
          insert into public.assessment_final_related_diagram_reviews (
            capture_id, unsubmitted_material_id, organization_id, rubric_scores,
            adopted_level, status, updated_by
          ) values (
            v_capture, v_staging.unsubmitted_material_id, v_org, v_rd_scores,
            v_level, 'draft', v_uid
          );
        else
          update public.assessment_final_related_diagram_reviews
          set rubric_scores = v_rd_scores,
              adopted_level = v_level,
              updated_at = now(),
              updated_by = v_uid
          where id = v_rd.id;
        end if;
      end if;
    end if;
    v_after := v_after || jsonb_build_object('related_diagram', jsonb_build_object('overall_level', v_rd_scores->'overall_level'));
  end if;

  insert into public.assessment_final_combined_ai_adoptions (
    organization_id, assessment_milestone_id, student_user_id, staging_id,
    scope, category, mode, selection, before_snapshot, after_snapshot, created_by
  ) values (
    v_org, v_milestone, v_student, v_staging.id,
    p_scope, p_category, v_mode,
    jsonb_build_object('keys', to_jsonb(coalesce(p_keys, array[]::text[])), 'confirmReplace', coalesce(p_confirm_replace, false)),
    v_before, v_after, v_uid
  )
  returning id into v_adoption;

  return jsonb_build_object(
    'ok', true,
    'adoptionId', v_adoption,
    'before', v_before,
    'after', v_after,
    'normalizedUnchanged', true
  );
end;
$$;

create or replace function public.cancel_final_combined_ai_adoption(p_adoption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_row public.assessment_final_combined_ai_adoptions%rowtype;
  v_staging public.assessment_final_combined_ai_staging%rowtype;
  v_category text;
  v_item text;
  v_review public.assessment_final_category_reviews%rowtype;
  v_scores jsonb;
  v_rationales jsonb;
  v_snapshot jsonb;
  v_before_scores jsonb;
  v_before_rationales jsonb;
  v_after_scores jsonb;
  v_after_rationales jsonb;
  v_current_score integer;
  v_adopted_score integer;
  v_before_score integer;
  v_current_rationale text;
  v_adopted_rationale text;
  v_before_rationale text;
  v_rd public.assessment_final_related_diagram_reviews%rowtype;
  v_rd_scores jsonb;
  v_current_level integer;
  v_before_level jsonb;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  select * into v_row
  from public.assessment_final_combined_ai_adoptions
  where id = p_adoption_id and organization_id = v_org;
  if not found or v_row.canceled_at is not null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into v_staging from public.assessment_final_combined_ai_staging where id = v_row.staging_id;

  foreach v_category in array array['form2', 'form3', 'summative']
  loop
    if v_row.before_snapshot->v_category is null then
      continue;
    end if;
    if v_staging.assessment_submission_id is not null then
      select * into v_review
      from public.assessment_final_category_reviews
      where assessment_submission_id = v_staging.assessment_submission_id
        and category = v_category;
    else
      select * into v_review
      from public.assessment_final_category_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id
        and category = v_category;
    end if;
    if v_review.id is null
       or v_review.status is distinct from 'draft'
       or (v_review.returned_at is not null and v_review.return_revoked_at is null) then
      continue;
    end if;

    v_scores := coalesce(v_review.rubric_scores, '{}'::jsonb);
    v_rationales := coalesce(v_review.item_rationales, '{}'::jsonb);
    v_snapshot := coalesce(v_review.adopted_snapshot, jsonb_build_object('rubricScores', '{}'::jsonb, 'itemRationales', '{}'::jsonb));
    v_before_scores := coalesce(v_row.before_snapshot->v_category->'rubricScores', '{}'::jsonb);
    v_before_rationales := coalesce(v_row.before_snapshot->v_category->'itemRationales', '{}'::jsonb);
    v_after_scores := coalesce(v_row.after_snapshot->v_category->'rubricScores', '{}'::jsonb);
    v_after_rationales := coalesce(v_row.after_snapshot->v_category->'itemRationales', '{}'::jsonb);

    foreach v_item in array array[
      'information_gathering',
      'relating_information',
      'interpretation_analysis',
      'clarity_of_evidence',
      'awareness_of_gaps',
      'patient_understanding',
      'overall_integration'
    ]
    loop
      v_current_score := public.final_category_score_or_null(v_scores->v_item);
      v_adopted_score := public.final_category_score_or_null(
        coalesce(v_snapshot->'rubricScores'->v_item, v_after_scores->v_item)
      );
      v_before_score := public.final_category_score_or_null(v_before_scores->v_item);
      v_current_rationale := btrim(coalesce(v_rationales->>v_item, ''));
      v_adopted_rationale := btrim(coalesce(
        v_snapshot->'itemRationales'->>v_item,
        v_after_rationales->>v_item,
        ''
      ));
      v_before_rationale := btrim(coalesce(v_before_rationales->>v_item, ''));

      if v_current_score is distinct from v_adopted_score
         or v_current_rationale is distinct from v_adopted_rationale then
        continue;
      end if;

      if v_before_score is null then
        v_scores := v_scores - v_item;
      else
        v_scores := jsonb_set(v_scores, array[v_item], to_jsonb(v_before_score), true);
      end if;
      if v_before_rationale = '' then
        v_rationales := v_rationales - v_item;
      else
        v_rationales := jsonb_set(v_rationales, array[v_item], to_jsonb(v_before_rationale), true);
      end if;
      v_snapshot := jsonb_set(
        jsonb_set(v_snapshot, array['rubricScores'], coalesce(v_snapshot->'rubricScores', '{}'::jsonb) - v_item, true),
        array['itemRationales'],
        coalesce(v_snapshot->'itemRationales', '{}'::jsonb) - v_item,
        true
      );
    end loop;

    update public.assessment_final_category_reviews
    set rubric_scores = v_scores,
        item_rationales = v_rationales,
        adopted_snapshot = v_snapshot,
        updated_at = now(),
        updated_by = v_uid
    where id = v_review.id;
  end loop;

  if v_row.before_snapshot ? 'related_diagram' then
    if v_staging.assessment_submission_id is not null then
      select r.* into v_rd
      from public.assessment_final_related_diagram_reviews r
      join public.assessment_final_related_diagram_captures c on c.id = r.capture_id
      where c.assessment_submission_id = v_staging.assessment_submission_id;
    else
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id;
    end if;
    if v_rd.id is not null and v_rd.status = 'draft' then
      v_rd_scores := coalesce(v_rd.rubric_scores, '{}'::jsonb);
      v_current_level := public.final_category_score_or_null(v_rd_scores->'overall_level');
      v_before_level := v_row.before_snapshot->'related_diagram'->'overall_level';
      if v_rd.adopted_level is null
         or v_current_level is not distinct from v_rd.adopted_level then
        v_rd_scores := jsonb_set(
          v_rd_scores,
          array['overall_level'],
          coalesce(v_before_level, 'null'::jsonb),
          true
        );
        update public.assessment_final_related_diagram_reviews
        set rubric_scores = v_rd_scores,
            adopted_level = null,
            updated_at = now(),
            updated_by = v_uid
        where id = v_rd.id;
      end if;
    end if;
  end if;

  update public.assessment_final_combined_ai_adoptions
  set canceled_at = now(), canceled_by = v_uid
  where id = v_row.id;

  return jsonb_build_object('ok', true, 'adoptionId', v_row.id);
end;
$$;

create or replace function public.return_final_category_review(p_review_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_row public.assessment_final_category_reviews%rowtype;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  select * into v_row
  from public.assessment_final_category_reviews
  where id = p_review_id and organization_id = v_org;
  if not found or v_row.status is distinct from 'completed' then
    return jsonb_build_object('ok', false, 'error', 'not_completed');
  end if;
  update public.assessment_final_category_reviews
  set returned_at = now(),
      returned_by = v_uid,
      return_revoked_at = null,
      return_revoked_by = null,
      return_revoke_reason = null,
      updated_at = now(),
      updated_by = v_uid
  where id = v_row.id;
  return jsonb_build_object('ok', true, 'reviewId', v_row.id);
end;
$$;

create or replace function public.return_final_related_diagram_review(p_review_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_row public.assessment_final_related_diagram_reviews%rowtype;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  select * into v_row
  from public.assessment_final_related_diagram_reviews
  where id = p_review_id and organization_id = v_org;
  if not found or v_row.status is distinct from 'completed' then
    return jsonb_build_object('ok', false, 'error', 'not_completed');
  end if;
  update public.assessment_final_related_diagram_reviews
  set returned_at = now(),
      returned_by = v_uid,
      return_revoked_at = null,
      return_revoked_by = null,
      return_revoke_reason = null,
      updated_at = now(),
      updated_by = v_uid
  where id = v_row.id;
  return jsonb_build_object('ok', true, 'reviewId', v_row.id);
end;
$$;

create or replace function public.list_my_returned_final_category_reviews()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_items jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role is distinct from 'student' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select coalesce(jsonb_agg(item order by returned_at desc), '[]'::jsonb)
  into v_items
  from (
    select jsonb_build_object(
      'reviewId', r.id,
      'category', r.category,
      'milestoneTitle', m.title,
      'returnedAt', r.returned_at
    ) as item,
    r.returned_at
    from public.assessment_final_category_reviews r
    join public.assessment_milestones m on m.id = r.assessment_milestone_id
    where r.student_user_id = v_uid
      and r.organization_id = v_org
      and r.status = 'completed'
      and r.returned_at is not null
      and r.return_revoked_at is null
    union all
    select jsonb_build_object(
      'reviewId', r.id,
      'category', 'related_diagram',
      'milestoneTitle', coalesce(m.title, '最終提出'),
      'returnedAt', r.returned_at
    ) as item,
    r.returned_at
    from public.assessment_final_related_diagram_reviews r
    left join public.assessment_final_related_diagram_captures c on c.id = r.capture_id
    left join public.assessment_unsubmitted_evaluation_materials u on u.id = r.unsubmitted_material_id
    left join public.assessment_milestones m
      on m.id = coalesce(c.assessment_milestone_id, u.assessment_milestone_id)
    where r.organization_id = v_org
      and r.status = 'completed'
      and r.returned_at is not null
      and r.return_revoked_at is null
      and coalesce(c.student_user_id, u.student_user_id) = v_uid
  ) listed;

  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

create or replace function public.get_my_returned_final_category_review(
  p_review_id uuid,
  p_category text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_form public.assessment_final_category_reviews%rowtype;
  v_rd public.assessment_final_related_diagram_reviews%rowtype;
  v_student uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role is distinct from 'student' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_category = 'related_diagram' then
    select * into v_rd
    from public.assessment_final_related_diagram_reviews
    where id = p_review_id and organization_id = v_org
      and status = 'completed'
      and returned_at is not null
      and return_revoked_at is null;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    select coalesce(c.student_user_id, u.student_user_id) into v_student
    from public.assessment_final_related_diagram_reviews r
    left join public.assessment_final_related_diagram_captures c on c.id = r.capture_id
    left join public.assessment_unsubmitted_evaluation_materials u on u.id = r.unsubmitted_material_id
    where r.id = v_rd.id;
    if v_student is distinct from v_uid then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    return jsonb_build_object(
      'ok', true,
      'review', jsonb_build_object(
        'reviewId', v_rd.id,
        'category', 'related_diagram',
        'returnedAt', v_rd.returned_at,
        'rubricScores', v_rd.rubric_scores,
        'overallComment', v_rd.overall_comment,
        'strengthsComment', v_rd.strengths_comment,
        'nextStepsComment', v_rd.next_steps_comment,
        'missingInformationComment', v_rd.missing_information_comment
      )
    );
  end if;

  select * into v_form
  from public.assessment_final_category_reviews
  where id = p_review_id
    and organization_id = v_org
    and student_user_id = v_uid
    and category = p_category
    and status = 'completed'
    and returned_at is not null
    and return_revoked_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object(
    'ok', true,
    'review', jsonb_build_object(
      'reviewId', v_form.id,
      'category', v_form.category,
      'returnedAt', v_form.returned_at,
      'rubricScores', v_form.rubric_scores,
      'itemRationales', v_form.item_rationales,
      'overallComment', v_form.overall_comment,
      'strengthsComment', v_form.strengths_comment,
      'nextStepsComment', v_form.next_steps_comment,
      'missingInformationComment', v_form.missing_information_comment
    )
  );
end;
$$;

revoke all on function public.final_category_score_or_null(jsonb) from public, anon;
revoke all on function public.require_final_teacher() from public, anon;
revoke all on function public.save_final_category_review(uuid, uuid, text, uuid, uuid, jsonb, jsonb, text, text, text, text, text, text) from public, anon;
revoke all on function public.save_final_related_diagram_review_target(uuid, uuid, jsonb, text, text, text, text, text, text) from public, anon;
revoke all on function public.adopt_final_combined_ai_candidate(uuid, text, text, text[], text, boolean) from public, anon;
revoke all on function public.cancel_final_combined_ai_adoption(uuid) from public, anon;
revoke all on function public.return_final_category_review(uuid) from public, anon;
revoke all on function public.return_final_related_diagram_review(uuid) from public, anon;
revoke all on function public.list_my_returned_final_category_reviews() from public, anon;
revoke all on function public.get_my_returned_final_category_review(uuid, text) from public, anon;

grant execute on function public.save_final_category_review(uuid, uuid, text, uuid, uuid, jsonb, jsonb, text, text, text, text, text, text) to authenticated;
grant execute on function public.save_final_related_diagram_review_target(uuid, uuid, jsonb, text, text, text, text, text, text) to authenticated;
grant execute on function public.adopt_final_combined_ai_candidate(uuid, text, text, text[], text, boolean) to authenticated;
grant execute on function public.cancel_final_combined_ai_adoption(uuid) to authenticated;
grant execute on function public.return_final_category_review(uuid) to authenticated;
grant execute on function public.return_final_related_diagram_review(uuid) to authenticated;
grant execute on function public.list_my_returned_final_category_reviews() to authenticated;
grant execute on function public.get_my_returned_final_category_review(uuid, text) to authenticated;


do $$
declare
  v_submissions integer;
  v_diagrams integer;
  v_materials integer;
  v_candidates integer;
  v_reviews integer;
  v_category integer;
  v_adoptions integer;
begin
  select count(*) into v_submissions
  from public.assessment_submissions
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a'
    and is_withdrawn = false;
  select count(*) into v_diagrams
  from public.assessment_final_related_diagram_captures
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_materials
  from public.assessment_unsubmitted_evaluation_materials
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_candidates
  from public.assessment_final_combined_ai_staging
  where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_reviews
  from public.assessment_reviews r
  join public.assessment_submissions s on s.id = r.assessment_submission_id
  where s.assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a';
  select count(*) into v_category from public.assessment_final_category_reviews;
  select count(*) into v_adoptions from public.assessment_final_combined_ai_adoptions;

  if v_submissions <> 81
     or v_diagrams <> 66
     or v_materials <> 1
     or v_candidates <> 67
     or v_reviews <> 1
     or v_category <> 0
     or v_adoptions <> 0 then
    raise exception '0042_post_apply_mismatch';
  end if;
end $$;

commit;
