-- =====================================================================
-- Compass Version 2.2
-- 0037_related_diagram_ai_evaluation.sql
-- 関連図AI評価の個別経路（request / staging / adoption / audit）
-- =====================================================================
-- 方針:
--   ・0036（提出・人間評価）は変更しない。
--   ・既存様式AIテーブル（assessment_ai_evaluation_*）は変更しない。
--     提出FKが assessment_submissions のため関連図提出を載せられない。
--   ・取込は staging のみ。related_diagram_reviews への自動反映はしない。
--   ・採用・再取込の書込は SECURITY DEFINER RPC で同一トランザクションにする。
--   ・request.status=used は「1回以上の成功取込」の履歴であり、一度きり消費ではない。
--   ・学生向け SELECT ポリシーは作らない。
--   ・authenticated の直接 INSERT/UPDATE/DELETE は付与しない。
--   ・検証用フラグを request / staging / adoption に保持する。
--   ・本ファイルは作成のみ。適用はアプリ／運用が別途行う。
-- ---------------------------------------------------------------------

create extension if not exists pgcrypto;

-- =====================================================================
-- 1. related_diagram_ai_evaluation_requests
-- =====================================================================

create table if not exists public.related_diagram_ai_evaluation_requests (
  id                              uuid primary key default gen_random_uuid(),
  organization_id                 uuid not null
    references public.organizations(id),
  related_diagram_submission_id   uuid not null
    references public.related_diagram_submissions(id),
  assessment_cycle_id             uuid not null
    references public.assessment_cycles(id),
  assessment_milestone_id         uuid not null
    references public.assessment_milestones(id),
  student_user_id                 uuid not null
    references auth.users(id),
  submission_number               integer not null,
  evaluation_request_id           uuid not null,
  package_schema_version          integer not null,
  result_schema_version           integer not null,
  compass_policy_version          text not null,
  rubric_version                  text not null,
  gold_standard_version           text null,
  case_version                    text null,
  export_schema_version           integer not null,
  package_hash                    text not null,
  generated_at                    timestamptz not null default now(),
  generated_by                    uuid not null
    references auth.users(id),
  expires_at                      timestamptz not null,
  status                          text not null default 'generated',
  used_at                         timestamptz null,
  is_verification_account         boolean not null,
  evaluation_channel              text not null,
  created_at                      timestamptz not null default now(),
  updated_at                      timestamptz not null default now(),

  constraint rd_ai_eval_requests_eval_req_unique
    unique (evaluation_request_id),

  constraint rd_ai_eval_requests_composite_unique
    unique (
      id,
      organization_id,
      related_diagram_submission_id,
      evaluation_request_id
    ),

  constraint rd_ai_eval_requests_status_check
    check (status in ('generated', 'used', 'expired')),

  constraint rd_ai_eval_requests_channel_check
    check (evaluation_channel in ('production', 'verification')),

  constraint rd_ai_eval_requests_channel_matches_flag
    check (
      (evaluation_channel = 'verification' and is_verification_account = true)
      or (evaluation_channel = 'production' and is_verification_account = false)
    ),

  constraint rd_ai_eval_requests_schema_versions_positive
    check (
      package_schema_version >= 1
      and result_schema_version >= 1
      and export_schema_version >= 1
      and submission_number >= 1
    ),

  constraint rd_ai_eval_requests_text_not_blank
    check (
      btrim(compass_policy_version) <> ''
      and btrim(rubric_version) <> ''
      and btrim(package_hash) <> ''
    ),

  constraint rd_ai_eval_requests_expires_after_generated
    check (expires_at >= generated_at),

  constraint rd_ai_eval_requests_used_consistency
    check (
      (status = 'generated' and used_at is null)
      or (status = 'used' and used_at is not null)
      or (status = 'expired')
    )
);

comment on table public.related_diagram_ai_evaluation_requests is
  '関連図AI package 生成正本。related_diagram_submission_id に紐づく。学生非公開。';
comment on column public.related_diagram_ai_evaluation_requests.is_verification_account is
  '99999991 等の検証用。通常の本番取込経路には混ぜない。';
comment on column public.related_diagram_ai_evaluation_requests.status is
  'generated=未取込。used=1回以上の成功取込（照合・期限・版の正本は維持。同じrequestへ別結果の再取込を許す）。expired=期限切れ。一度きり消費ではない。';
comment on column public.related_diagram_ai_evaluation_requests.used_at is
  '最初の成功取込時刻。再取込では上書きしない。';

create index if not exists rd_ai_eval_requests_org_submission_idx
  on public.related_diagram_ai_evaluation_requests (
    organization_id, related_diagram_submission_id, generated_at desc
  );
create index if not exists rd_ai_eval_requests_channel_idx
  on public.related_diagram_ai_evaluation_requests (
    organization_id, evaluation_channel, generated_at desc
  );

drop trigger if exists trg_rd_ai_eval_requests_updated_at
  on public.related_diagram_ai_evaluation_requests;
create trigger trg_rd_ai_eval_requests_updated_at
  before update on public.related_diagram_ai_evaluation_requests
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 2. related_diagram_ai_evaluation_staging
-- =====================================================================

create table if not exists public.related_diagram_ai_evaluation_staging (
  id                              uuid primary key default gen_random_uuid(),
  organization_id                 uuid not null
    references public.organizations(id),
  request_id                      uuid not null,
  evaluation_request_id           uuid not null,
  related_diagram_submission_id   uuid not null
    references public.related_diagram_submissions(id),
  assessment_cycle_id             uuid not null
    references public.assessment_cycles(id),
  assessment_milestone_id         uuid not null
    references public.assessment_milestones(id),
  student_user_id                 uuid not null
    references auth.users(id),
  submission_number               integer not null,

  package_schema_version          integer not null,
  result_schema_version           integer not null,
  compass_policy_version          text not null,
  rubric_version                  text not null,
  gold_standard_version           text null,
  case_version                    text null,
  export_schema_version           integer not null,

  raw_result_json                 jsonb not null,
  normalized_result_json          jsonb null,
  result_hash                     text not null,

  validation_status               text not null,
  validation_errors               jsonb not null default '[]'::jsonb,
  validation_warnings             jsonb not null default '[]'::jsonb,
  review_status                   text not null,

  imported_at                     timestamptz not null default now(),
  imported_by                     uuid not null
    references auth.users(id),

  superseded_by                   uuid null
    references public.related_diagram_ai_evaluation_staging(id),

  is_verification_account         boolean not null,
  evaluation_channel              text not null,

  created_at                      timestamptz not null default now(),
  updated_at                      timestamptz not null default now(),

  constraint rd_ai_eval_staging_org_result_hash_unique
    unique (organization_id, result_hash),

  constraint rd_ai_eval_staging_request_fk
    foreign key (
      request_id,
      organization_id,
      related_diagram_submission_id,
      evaluation_request_id
    )
    references public.related_diagram_ai_evaluation_requests (
      id,
      organization_id,
      related_diagram_submission_id,
      evaluation_request_id
    ),

  constraint rd_ai_eval_staging_validation_check
    check (validation_status in ('ok', 'warning', 'invalid')),

  constraint rd_ai_eval_staging_review_status_check
    check (review_status in ('invalid', 'needs_review', 'superseded')),

  constraint rd_ai_eval_staging_channel_check
    check (evaluation_channel in ('production', 'verification')),

  constraint rd_ai_eval_staging_channel_matches_flag
    check (
      (evaluation_channel = 'verification' and is_verification_account = true)
      or (evaluation_channel = 'production' and is_verification_account = false)
    )
);

comment on table public.related_diagram_ai_evaluation_staging is
  '関連図AI結果の取込先。教員評価へ自動反映しない。学生非公開。';

create unique index if not exists rd_ai_eval_staging_one_active_per_submission
  on public.related_diagram_ai_evaluation_staging (
    organization_id, related_diagram_submission_id
  )
  where review_status = 'needs_review';

create index if not exists rd_ai_eval_staging_submission_idx
  on public.related_diagram_ai_evaluation_staging (
    organization_id, related_diagram_submission_id, imported_at desc
  );

drop trigger if exists trg_rd_ai_eval_staging_updated_at
  on public.related_diagram_ai_evaluation_staging;
create trigger trg_rd_ai_eval_staging_updated_at
  before update on public.related_diagram_ai_evaluation_staging
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 3. related_diagram_ai_evaluation_adoptions
-- =====================================================================

create table if not exists public.related_diagram_ai_evaluation_adoptions (
  id                              uuid primary key default gen_random_uuid(),
  organization_id                 uuid not null
    references public.organizations(id),
  staging_id                      uuid not null
    references public.related_diagram_ai_evaluation_staging(id),
  related_diagram_review_id       uuid not null
    references public.related_diagram_reviews(id),
  related_diagram_submission_id   uuid not null
    references public.related_diagram_submissions(id),
  adopted_by                      uuid not null
    references auth.users(id),
  adopted_at                      timestamptz not null default now(),
  client_operation_id             uuid not null,
  adoption_sequence               integer not null,
  adopted_keys                    jsonb not null,
  operation_selection_json        jsonb not null,
  changes_json                    jsonb not null,
  before_snapshot                 jsonb not null,
  after_snapshot                  jsonb not null,
  is_verification_account         boolean not null,
  evaluation_channel              text not null,
  created_at                      timestamptz not null default now(),

  constraint rd_ai_eval_adoptions_staging_seq_unique
    unique (staging_id, adoption_sequence),

  constraint rd_ai_eval_adoptions_operation_unique
    unique (client_operation_id),

  constraint rd_ai_eval_adoptions_keys_array
    check (jsonb_typeof(adopted_keys) = 'array'),

  constraint rd_ai_eval_adoptions_selection_object
    check (jsonb_typeof(operation_selection_json) = 'object'),

  constraint rd_ai_eval_adoptions_changes_array
    check (jsonb_typeof(changes_json) = 'array'),

  constraint rd_ai_eval_adoptions_before_object
    check (jsonb_typeof(before_snapshot) = 'object'),

  constraint rd_ai_eval_adoptions_after_object
    check (jsonb_typeof(after_snapshot) = 'object'),

  constraint rd_ai_eval_adoptions_channel_check
    check (evaluation_channel in ('production', 'verification')),

  constraint rd_ai_eval_adoptions_channel_matches_flag
    check (
      (evaluation_channel = 'verification' and is_verification_account = true)
      or (evaluation_channel = 'production' and is_verification_account = false)
    ),

  constraint rd_ai_eval_adoptions_sequence_positive
    check (adoption_sequence >= 1)
);

comment on table public.related_diagram_ai_evaluation_adoptions is
  '関連図AI採用履歴。再取込で superseded しても残す。学生非公開。client_operation_id で再送冪等。';

create index if not exists rd_ai_eval_adoptions_review_idx
  on public.related_diagram_ai_evaluation_adoptions (
    organization_id, related_diagram_review_id, adopted_at desc
  );
create index if not exists rd_ai_eval_adoptions_submission_idx
  on public.related_diagram_ai_evaluation_adoptions (
    organization_id, related_diagram_submission_id, adopted_at desc
  );

-- =====================================================================
-- 4. related_diagram_ai_evaluation_audit_logs
-- =====================================================================

create table if not exists public.related_diagram_ai_evaluation_audit_logs (
  id                              uuid primary key default gen_random_uuid(),
  organization_id                 uuid not null
    references public.organizations(id),
  actor_user_id                   uuid not null,
  actor_login_id                  text,
  actor_role                      text not null,
  action                          text not null,
  related_diagram_submission_id   uuid null,
  staging_id                      uuid null,
  request_id                      uuid null,
  evaluation_request_id           uuid null,
  result_hash                     text null,
  is_verification_account         boolean null,
  evaluation_channel              text null,
  summary                         text not null,
  metadata                        jsonb not null default '{}'::jsonb,
  created_at                      timestamptz not null default now(),

  constraint rd_ai_eval_audit_action_not_blank
    check (btrim(action) <> ''),

  constraint rd_ai_eval_audit_summary_not_blank
    check (btrim(summary) <> ''),

  constraint rd_ai_eval_audit_actor_role_check
    check (actor_role in ('teacher', 'admin', 'system')),

  constraint rd_ai_eval_audit_metadata_object
    check (jsonb_typeof(metadata) = 'object')
);

comment on table public.related_diagram_ai_evaluation_audit_logs is
  '関連図AI export / import / adopt 監査。学生非公開。authenticated 直接 INSERT 不可。';

create index if not exists rd_ai_eval_audit_org_created_idx
  on public.related_diagram_ai_evaluation_audit_logs (
    organization_id, created_at desc
  );

-- =====================================================================
-- RLS
-- =====================================================================

alter table public.related_diagram_ai_evaluation_requests enable row level security;
alter table public.related_diagram_ai_evaluation_staging enable row level security;
alter table public.related_diagram_ai_evaluation_adoptions enable row level security;
alter table public.related_diagram_ai_evaluation_audit_logs enable row level security;

drop policy if exists rd_ai_eval_requests_select_staff
  on public.related_diagram_ai_evaluation_requests;
create policy rd_ai_eval_requests_select_staff
  on public.related_diagram_ai_evaluation_requests
  for select
  to authenticated
  using (
    public.is_staff()
    and organization_id = public.current_organization_id()
  );

drop policy if exists rd_ai_eval_staging_select_staff
  on public.related_diagram_ai_evaluation_staging;
create policy rd_ai_eval_staging_select_staff
  on public.related_diagram_ai_evaluation_staging
  for select
  to authenticated
  using (
    public.is_staff()
    and organization_id = public.current_organization_id()
  );

drop policy if exists rd_ai_eval_adoptions_select_staff
  on public.related_diagram_ai_evaluation_adoptions;
create policy rd_ai_eval_adoptions_select_staff
  on public.related_diagram_ai_evaluation_adoptions
  for select
  to authenticated
  using (
    public.is_staff()
    and organization_id = public.current_organization_id()
  );

-- audit: authenticated 向けポリシーなし。service_role のみ。

-- =====================================================================
-- GRANT / REVOKE
-- =====================================================================

revoke all on public.related_diagram_ai_evaluation_requests from public;
revoke all on public.related_diagram_ai_evaluation_requests from anon;
revoke all on public.related_diagram_ai_evaluation_requests from authenticated;
grant select on public.related_diagram_ai_evaluation_requests to authenticated;
grant all on public.related_diagram_ai_evaluation_requests to service_role;

revoke all on public.related_diagram_ai_evaluation_staging from public;
revoke all on public.related_diagram_ai_evaluation_staging from anon;
revoke all on public.related_diagram_ai_evaluation_staging from authenticated;
grant select on public.related_diagram_ai_evaluation_staging to authenticated;
grant all on public.related_diagram_ai_evaluation_staging to service_role;

revoke all on public.related_diagram_ai_evaluation_adoptions from public;
revoke all on public.related_diagram_ai_evaluation_adoptions from anon;
revoke all on public.related_diagram_ai_evaluation_adoptions from authenticated;
grant select on public.related_diagram_ai_evaluation_adoptions to authenticated;
grant all on public.related_diagram_ai_evaluation_adoptions to service_role;

revoke all on public.related_diagram_ai_evaluation_audit_logs from public;
revoke all on public.related_diagram_ai_evaluation_audit_logs from anon;
revoke all on public.related_diagram_ai_evaluation_audit_logs from authenticated;
grant all on public.related_diagram_ai_evaluation_audit_logs to service_role;

-- =====================================================================
-- 5. adopt_related_diagram_ai_candidate
-- ロック順: 評価行（既存 FOR UPDATE / 未作成は空下書き INSERT）
--          → 提出行 FOR UPDATE → staging FOR UPDATE
-- 0036 確定（評価行 → rd:milestone:student advisory → 提出行）と循環しない。
-- 書込は内側 BEGIN のサブトランザクション。失敗時は RAISE して下書き更新も戻す。
-- =====================================================================
create or replace function public.adopt_related_diagram_ai_candidate(
  p_staging_id uuid,
  p_related_diagram_submission_id uuid,
  p_review_id uuid,
  p_base_updated_at timestamptz,
  p_selected_keys jsonb,
  p_confirm_replacements jsonb,
  p_channel text,
  p_client_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_login text;
  v_submission public.related_diagram_submissions%rowtype;
  v_staging public.related_diagram_ai_evaluation_staging%rowtype;
  v_review public.related_diagram_reviews%rowtype;
  v_existing public.related_diagram_ai_evaluation_adoptions%rowtype;
  v_selected text[];
  v_confirmed text[];
  v_key text;
  v_norm jsonb;
  v_scores jsonb;
  v_overall text;
  v_strengths text;
  v_next text;
  v_missing text;
  v_private text;
  v_before jsonb;
  v_changes jsonb := '[]'::jsonb;
  v_adopted_keys jsonb := '[]'::jsonb;
  v_current_score int;
  v_proposed_score int;
  v_current_text text;
  v_proposed_text text;
  v_mode text;
  v_first boolean;
  v_updated int;
  v_seq int;
  v_adoption_id uuid;
  v_after timestamptz;
  v_rd3 int;
  v_rd4 int;
  v_overall_n int;
  v_selection jsonb;
  v_lock_updated_at timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id, login_id
    into v_role, v_org, v_login
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is null or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if v_role <> 'teacher' then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;

  if p_staging_id is null
     or p_related_diagram_submission_id is null
     or p_client_operation_id is null
     or p_channel is null
     or p_channel not in ('production', 'verification')
     or p_selected_keys is null
     or jsonb_typeof(p_selected_keys) <> 'array'
     or p_confirm_replacements is null
     or jsonb_typeof(p_confirm_replacements) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select coalesce(
    array(select distinct x from jsonb_array_elements_text(p_selected_keys) as t(x) order by x),
    array[]::text[]
  ) into v_selected;
  select coalesce(
    array(select distinct x from jsonb_array_elements_text(p_confirm_replacements) as t(x) order by x),
    array[]::text[]
  ) into v_confirmed;

  if coalesce(array_length(v_selected, 1), 0) = 0 then
    return jsonb_build_object('ok', false, 'error', 'empty_adoption');
  end if;

  v_selection := jsonb_build_object(
    'selected_keys', to_jsonb(v_selected),
    'confirm_replacements', to_jsonb(v_confirmed)
  );

  select * into v_existing
  from public.related_diagram_ai_evaluation_adoptions
  where client_operation_id = p_client_operation_id;

  if found then
    if v_existing.adopted_by is distinct from v_uid
       or v_existing.organization_id is distinct from v_org
       or v_existing.related_diagram_submission_id is distinct from p_related_diagram_submission_id
       or v_existing.staging_id is distinct from p_staging_id
       or v_existing.operation_selection_json is distinct from v_selection then
      return jsonb_build_object('ok', false, 'error', 'operation_mismatch');
    end if;
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'adoptionId', v_existing.id,
      'adoptionSequence', v_existing.adoption_sequence,
      'reviewId', v_existing.related_diagram_review_id,
      'reviewUpdatedAt', (
        select r.updated_at
        from public.related_diagram_reviews r
        where r.id = v_existing.related_diagram_review_id
      )
    );
  end if;

  select * into v_review
  from public.related_diagram_reviews
  where related_diagram_submission_id = p_related_diagram_submission_id
    and organization_id = v_org
  for update;

  v_first := not found;

  if v_first then
    if p_review_id is not null or p_base_updated_at is not null then
      return jsonb_build_object('ok', false, 'error', 'review_not_found');
    end if;
  else
    if p_review_id is null or p_base_updated_at is null then
      return jsonb_build_object('ok', false, 'error', 'conflict');
    end if;
    if v_review.id <> p_review_id then
      return jsonb_build_object('ok', false, 'error', 'review_mismatch');
    end if;
    if v_review.status <> 'draft' then
      return jsonb_build_object('ok', false, 'error', 'review_completed');
    end if;
    if v_review.returned_at is not null and v_review.return_revoked_at is null then
      return jsonb_build_object('ok', false, 'error', 'review_returned');
    end if;
    if v_review.updated_at <> p_base_updated_at then
      return jsonb_build_object('ok', false, 'error', 'conflict');
    end if;
  end if;

  begin
    if v_first then
      select * into v_submission
      from public.related_diagram_submissions
      where id = p_related_diagram_submission_id
        and organization_id = v_org;
      if not found
         or v_submission.assessment_cycle_id is null
         or v_submission.assessment_milestone_id is null then
        raise exception 'RD_AI_ADOPT:not_found';
      end if;
      insert into public.related_diagram_reviews (
        organization_id,
        assessment_cycle_id,
        assessment_milestone_id,
        student_user_id,
        related_diagram_submission_id,
        status,
        rubric_scores,
        overall_comment,
        strengths_comment,
        next_steps_comment,
        missing_information_comment,
        private_note,
        created_by,
        updated_by
      ) values (
        v_org,
        v_submission.assessment_cycle_id,
        v_submission.assessment_milestone_id,
        v_submission.student_user_id,
        p_related_diagram_submission_id,
        'draft',
        jsonb_build_object(
          'rd1_form3_continuity', null,
          'rd2_relation_validity', null,
          'rd3_cross_pattern_integration', null,
          'rd4_nursing_problem_focus', null,
          'overall_level', null
        ),
        '',
        '',
        '',
        '',
        '',
        v_uid,
        v_uid
      )
      on conflict (related_diagram_submission_id) do nothing
      returning * into v_review;
      if v_review.id is null then
        raise exception 'RD_AI_ADOPT:conflict';
      end if;
    end if;

    select * into v_submission
    from public.related_diagram_submissions
    where id = p_related_diagram_submission_id
      and organization_id = v_org
    for update;
    if not found then
      raise exception 'RD_AI_ADOPT:not_found';
    end if;

    select * into v_staging
    from public.related_diagram_ai_evaluation_staging
    where id = p_staging_id
      and organization_id = v_org
    for update;
    if not found then
      raise exception 'RD_AI_ADOPT:not_found';
    end if;
    if v_staging.related_diagram_submission_id is distinct from p_related_diagram_submission_id
       or v_staging.student_user_id is distinct from v_submission.student_user_id
       or v_staging.assessment_milestone_id is distinct from v_submission.assessment_milestone_id
       or v_staging.assessment_cycle_id is distinct from v_submission.assessment_cycle_id then
      raise exception 'RD_AI_ADOPT:submission_mismatch';
    end if;
    if v_review.related_diagram_submission_id is distinct from v_submission.id
       or v_review.student_user_id is distinct from v_submission.student_user_id
       or v_review.assessment_milestone_id is distinct from v_submission.assessment_milestone_id then
      raise exception 'RD_AI_ADOPT:review_mismatch';
    end if;
    if v_staging.review_status = 'superseded' then
      raise exception 'RD_AI_ADOPT:staging_superseded';
    end if;
    if v_staging.review_status <> 'needs_review' then
      raise exception 'RD_AI_ADOPT:staging_not_active';
    end if;
    if v_staging.validation_status = 'invalid'
       or v_staging.normalized_result_json is null then
      raise exception 'RD_AI_ADOPT:invalid_candidate';
    end if;
    if v_staging.evaluation_channel is distinct from p_channel then
      raise exception 'RD_AI_ADOPT:channel_mismatch';
    end if;
    if (
         p_channel = 'verification'
         and v_staging.is_verification_account is not true
       )
       or (
         p_channel = 'production'
         and v_staging.is_verification_account is not false
       ) then
      raise exception 'RD_AI_ADOPT:verification_channel_mismatch';
    end if;

    v_lock_updated_at := case
      when v_first then v_review.updated_at
      else p_base_updated_at
    end;

    v_norm := v_staging.normalized_result_json;
  if v_first then
    v_scores := jsonb_build_object(
      'rd1_form3_continuity', null,
      'rd2_relation_validity', null,
      'rd3_cross_pattern_integration', null,
      'rd4_nursing_problem_focus', null,
      'overall_level', null
    );
    v_overall := '';
    v_strengths := '';
    v_next := '';
    v_missing := '';
    v_private := '';
  else
    v_scores := coalesce(v_review.rubric_scores, '{}'::jsonb);
    v_overall := coalesce(v_review.overall_comment, '');
    v_strengths := coalesce(v_review.strengths_comment, '');
    v_next := coalesce(v_review.next_steps_comment, '');
    v_missing := coalesce(v_review.missing_information_comment, '');
    v_private := coalesce(v_review.private_note, '');
  end if;

  v_before := jsonb_build_object(
    'rubric_scores', v_scores,
    'overall_comment', v_overall,
    'strengths_comment', v_strengths,
    'next_steps_comment', v_next,
    'missing_information_comment', v_missing
  );

  foreach v_key in array v_selected
  loop
    if v_key not in (
      'rd1_form3_continuity',
      'rd2_relation_validity',
      'rd3_cross_pattern_integration',
      'rd4_nursing_problem_focus',
      'overall_level',
      'overall_comment',
      'strengths_comment',
      'next_steps_comment',
      'missing_information_comment'
    ) then
      raise exception 'RD_AI_ADOPT:invalid_rubric_key';
    end if;

    if v_key in (
      'rd1_form3_continuity',
      'rd2_relation_validity',
      'rd3_cross_pattern_integration',
      'rd4_nursing_problem_focus',
      'overall_level'
    ) then
      if v_key = 'overall_level' then
        v_proposed_score := nullif(v_norm->>'overallLevel', '')::int;
        if v_proposed_score is null then
          begin
            v_proposed_score := nullif(v_norm->'scores'->>'overall_level', '')::int;
          exception when others then
            v_proposed_score := null;
          end;
        end if;
      else
        begin
          v_proposed_score := nullif(v_norm->'scores'->>v_key, '')::int;
        exception when others then
          v_proposed_score := null;
        end;
      end if;
      if v_proposed_score is null
         or v_proposed_score <> trunc(v_proposed_score)
         or v_proposed_score < 1
         or v_proposed_score > 5 then
        raise exception 'RD_AI_ADOPT:empty_proposal';
      end if;
      begin
        v_current_score := nullif(v_scores->>v_key, '')::int;
      exception when others then
        v_current_score := null;
      end;
      if v_current_score is null then
        v_mode := 'fill_empty';
      elsif v_current_score = v_proposed_score then
        continue;
      elsif v_key = any(v_confirmed) then
        v_mode := 'replace';
      else
        raise exception 'RD_AI_ADOPT:replace_confirmation_required';
      end if;
      v_scores := jsonb_set(v_scores, array[v_key], to_jsonb(v_proposed_score), true);
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'key', v_key,
        'mode', v_mode,
        'before', to_jsonb(v_current_score),
        'after', to_jsonb(v_proposed_score)
      ));
      v_adopted_keys := v_adopted_keys || jsonb_build_array(v_key);
    else
      if v_key = 'overall_comment' then
        v_proposed_text := left(btrim(coalesce(v_norm->'studentFeedbackDraft'->>'overallComment', '')), 3000);
        v_current_text := v_overall;
      elsif v_key = 'strengths_comment' then
        v_proposed_text := left(btrim(coalesce(v_norm->'studentFeedbackDraft'->>'strengths', '')), 3000);
        v_current_text := v_strengths;
      elsif v_key = 'next_steps_comment' then
        v_proposed_text := left(btrim(coalesce(v_norm->'studentFeedbackDraft'->>'nextSteps', '')), 3000);
        v_current_text := v_next;
      else
        v_proposed_text := left(btrim(coalesce(v_norm->'studentFeedbackDraft'->>'missingInformation', '')), 3000);
        v_current_text := v_missing;
      end if;
      if v_proposed_text = '' then
        raise exception 'RD_AI_ADOPT:empty_proposal';
      end if;
      if btrim(coalesce(v_current_text, '')) = '' then
        v_mode := 'fill_empty';
      elsif btrim(v_current_text) = v_proposed_text then
        continue;
      elsif v_key = any(v_confirmed) then
        v_mode := 'replace';
      else
        raise exception 'RD_AI_ADOPT:replace_confirmation_required';
      end if;
      if v_key = 'overall_comment' then
        v_overall := v_proposed_text;
      elsif v_key = 'strengths_comment' then
        v_strengths := v_proposed_text;
      elsif v_key = 'next_steps_comment' then
        v_next := v_proposed_text;
      else
        v_missing := v_proposed_text;
      end if;
      v_changes := v_changes || jsonb_build_array(jsonb_build_object(
        'key', v_key,
        'mode', v_mode,
        'before', to_jsonb(v_current_text),
        'after', to_jsonb(v_proposed_text)
      ));
      v_adopted_keys := v_adopted_keys || jsonb_build_array(v_key);
    end if;
  end loop;

  if jsonb_array_length(v_changes) = 0 then
    raise exception 'RD_AI_ADOPT:empty_adoption';
  end if;

  begin
    v_overall_n := nullif(v_scores->>'overall_level', '')::int;
  exception when others then
    v_overall_n := null;
  end;
  begin
    v_rd3 := nullif(v_scores->>'rd3_cross_pattern_integration', '')::int;
  exception when others then
    v_rd3 := null;
  end;
  begin
    v_rd4 := nullif(v_scores->>'rd4_nursing_problem_focus', '')::int;
  exception when others then
    v_rd4 := null;
  end;
  if v_overall_n is not null
     and v_overall_n >= 4
     and (
       v_rd3 is null
       or v_rd3 < 3
       or v_rd4 is null
       or v_rd4 < 3
     ) then
    raise exception 'RD_AI_ADOPT:overall_level_gate';
  end if;

    update public.related_diagram_reviews
    set
      rubric_scores = v_scores,
      overall_comment = v_overall,
      strengths_comment = v_strengths,
      next_steps_comment = v_next,
      missing_information_comment = v_missing,
      private_note = v_private,
      updated_by = v_uid
    where id = v_review.id
      and organization_id = v_org
      and updated_at = v_lock_updated_at
      and status = 'draft'
      and (
        returned_at is null
        or return_revoked_at is not null
      );

    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'RD_AI_ADOPT:conflict';
    end if;

    select updated_at into v_after
    from public.related_diagram_reviews
    where id = v_review.id;

    select coalesce(max(adoption_sequence), 0) + 1 into v_seq
    from public.related_diagram_ai_evaluation_adoptions
    where staging_id = v_staging.id;

    insert into public.related_diagram_ai_evaluation_adoptions (
      organization_id,
      staging_id,
      related_diagram_review_id,
      related_diagram_submission_id,
      adopted_by,
      client_operation_id,
      adoption_sequence,
      adopted_keys,
      operation_selection_json,
      changes_json,
      before_snapshot,
      after_snapshot,
      is_verification_account,
      evaluation_channel
    ) values (
      v_org,
      v_staging.id,
      v_review.id,
      p_related_diagram_submission_id,
      v_uid,
      p_client_operation_id,
      v_seq,
      v_adopted_keys,
      v_selection,
      v_changes,
      v_before,
      jsonb_build_object(
        'rubric_scores', v_scores,
        'overall_comment', v_overall,
        'strengths_comment', v_strengths,
        'next_steps_comment', v_next,
        'missing_information_comment', v_missing
      ),
      v_staging.is_verification_account,
      v_staging.evaluation_channel
    )
    returning id into v_adoption_id;

    insert into public.related_diagram_ai_evaluation_audit_logs (
      organization_id,
      actor_user_id,
      actor_login_id,
      actor_role,
      action,
      related_diagram_submission_id,
      staging_id,
      request_id,
      evaluation_request_id,
      is_verification_account,
      evaluation_channel,
      summary,
      metadata
    ) values (
      v_org,
      v_uid,
      v_login,
      'teacher',
      'related_diagram.ai_eval.adopt',
      p_related_diagram_submission_id,
      v_staging.id,
      v_staging.request_id,
      v_staging.evaluation_request_id,
      v_staging.is_verification_account,
      v_staging.evaluation_channel,
      '関連図AI案を下書きへ反映',
      jsonb_build_object(
        'adoption_id', v_adoption_id,
        'adopted_keys', v_adopted_keys,
        'client_operation_id', p_client_operation_id,
        'first_review', v_first
      )
    );

    return jsonb_build_object(
      'ok', true,
      'replayed', false,
      'adoptionId', v_adoption_id,
      'adoptionSequence', v_seq,
      'reviewId', v_review.id,
      'reviewUpdatedAt', v_after
    );
  exception
    when unique_violation then
      if position('rd_ai_eval_adoptions_operation_unique' in SQLERRM) > 0 then
        select * into v_existing
        from public.related_diagram_ai_evaluation_adoptions
        where client_operation_id = p_client_operation_id;
        if found
           and v_existing.adopted_by is not distinct from v_uid
           and v_existing.organization_id is not distinct from v_org
           and v_existing.related_diagram_submission_id is not distinct from p_related_diagram_submission_id
           and v_existing.staging_id is not distinct from p_staging_id
           and v_existing.operation_selection_json is not distinct from v_selection then
          return jsonb_build_object(
            'ok', true,
            'replayed', true,
            'adoptionId', v_existing.id,
            'adoptionSequence', v_existing.adoption_sequence,
            'reviewId', v_existing.related_diagram_review_id,
            'reviewUpdatedAt', (
              select r.updated_at
              from public.related_diagram_reviews r
              where r.id = v_existing.related_diagram_review_id
            )
          );
        end if;
        return jsonb_build_object('ok', false, 'error', 'operation_mismatch');
      end if;
      return jsonb_build_object('ok', false, 'error', 'conflict');
    when others then
      if SQLERRM like 'RD_AI_ADOPT:%' then
        return jsonb_build_object(
          'ok', false,
          'error', split_part(SQLERRM, ':', 2)
        );
      end if;
      return jsonb_build_object('ok', false, 'error', 'db_error', 'message', SQLERRM);
  end;
end;
$$;

revoke all on function public.adopt_related_diagram_ai_candidate(uuid, uuid, uuid, timestamptz, jsonb, jsonb, text, uuid)
  from public;
revoke all on function public.adopt_related_diagram_ai_candidate(uuid, uuid, uuid, timestamptz, jsonb, jsonb, text, uuid)
  from anon;
grant execute on function public.adopt_related_diagram_ai_candidate(uuid, uuid, uuid, timestamptz, jsonb, jsonb, text, uuid)
  to authenticated;

comment on function public.adopt_related_diagram_ai_candidate(uuid, uuid, uuid, timestamptz, jsonb, jsonb, text, uuid) is
  'teacher のみ。ロックは評価行→提出行→staging。0036確定（評価行→advisory→提出行）と循環しない。client_operation_id は本人・組織・提出・staging・選択内容が一致するときだけ冪等。';

-- =====================================================================
-- 6. import_related_diagram_ai_result
-- ロック順: request 特定 → advisory_xact_lock(org, submission) → request FOR UPDATE
-- 同一結果は既存を返す。別結果は invalid INSERT → 旧active superseded → 新行 needs_review。
-- =====================================================================
create or replace function public.import_related_diagram_ai_result(
  p_evaluation_request_id uuid,
  p_channel text,
  p_raw_result_json jsonb,
  p_normalized_result_json jsonb,
  p_result_hash text,
  p_validation_status text,
  p_validation_errors jsonb,
  p_validation_warnings jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_login text;
  v_request public.related_diagram_ai_evaluation_requests%rowtype;
  v_submission public.related_diagram_submissions%rowtype;
  v_existing public.related_diagram_ai_evaluation_staging%rowtype;
  v_new public.related_diagram_ai_evaluation_staging%rowtype;
  v_old_ids uuid[] := array[]::uuid[];
  v_now timestamptz := now();
  v_updated int;
  v_raw_meta jsonb;
  v_norm_meta jsonb;
  v_item jsonb;
  v_key text;
  v_score int;
  v_seen text[] := array[]::text[];
  v_overall int;
  v_rd3 int;
  v_rd4 int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id, login_id
    into v_role, v_org, v_login
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is null or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if v_role not in ('teacher', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_evaluation_request_id is null
     or p_channel is null
     or p_channel not in ('production', 'verification')
     or p_raw_result_json is null
     or jsonb_typeof(p_raw_result_json) <> 'object'
     or p_normalized_result_json is null
     or jsonb_typeof(p_normalized_result_json) <> 'object'
     or btrim(coalesce(p_result_hash, '')) = ''
     or p_validation_status is null
     or p_validation_status not in ('ok', 'warning') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select * into v_request
  from public.related_diagram_ai_evaluation_requests
  where evaluation_request_id = p_evaluation_request_id
    and organization_id = v_org;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'request_not_found');
  end if;

  perform pg_advisory_xact_lock(
    370037,
    hashtext(v_org::text || ':' || v_request.related_diagram_submission_id::text)
  );

  select * into v_request
  from public.related_diagram_ai_evaluation_requests
  where id = v_request.id
    and organization_id = v_org
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'request_not_found');
  end if;

  if v_request.status = 'expired'
     or v_request.expires_at <= v_now then
    return jsonb_build_object('ok', false, 'error', 'request_expired');
  end if;

  if v_request.evaluation_channel <> p_channel then
    return jsonb_build_object('ok', false, 'error', 'channel_mismatch');
  end if;

  if (
       p_channel = 'verification'
       and v_request.is_verification_account is not true
     )
     or (
       p_channel = 'production'
       and v_request.is_verification_account is not false
     ) then
    return jsonb_build_object('ok', false, 'error', 'verification_channel_mismatch');
  end if;

  select * into v_submission
  from public.related_diagram_submissions
  where id = v_request.related_diagram_submission_id
    and organization_id = v_org
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'submission_not_found');
  end if;

  if v_submission.student_user_id is distinct from v_request.student_user_id
     or v_submission.assessment_milestone_id is distinct from v_request.assessment_milestone_id
     or v_submission.assessment_cycle_id is distinct from v_request.assessment_cycle_id
     or v_submission.submission_number is distinct from v_request.submission_number then
    return jsonb_build_object('ok', false, 'error', 'submission_mismatch');
  end if;

  v_raw_meta := p_raw_result_json->'metadata';
  v_norm_meta := p_normalized_result_json->'metadata';
  if jsonb_typeof(v_raw_meta) <> 'object'
     or jsonb_typeof(v_norm_meta) <> 'object'
     or coalesce(v_raw_meta->>'evaluation_kind', '') <> 'related_diagram'
     or coalesce(v_norm_meta->>'evaluationKind', v_norm_meta->>'evaluation_kind', '')
        <> 'related_diagram'
     or coalesce(v_raw_meta->>'evaluation_request_id', '')
        <> v_request.evaluation_request_id::text
     or coalesce(v_norm_meta->>'evaluationRequestId', v_norm_meta->>'evaluation_request_id', '')
        <> v_request.evaluation_request_id::text
     or coalesce(v_raw_meta->>'related_diagram_submission_id', '')
        <> v_request.related_diagram_submission_id::text
     or coalesce(
          v_norm_meta->>'relatedDiagramSubmissionId',
          v_norm_meta->>'related_diagram_submission_id',
          ''
        ) <> v_request.related_diagram_submission_id::text
     or coalesce(v_raw_meta->>'assessment_milestone_id', '')
        <> v_request.assessment_milestone_id::text
     or coalesce(
          v_norm_meta->>'assessmentMilestoneId',
          v_norm_meta->>'assessment_milestone_id',
          ''
        ) <> v_request.assessment_milestone_id::text
     or coalesce(v_raw_meta->>'submission_number', '')
        <> v_request.submission_number::text
     or coalesce(v_norm_meta->>'submissionNumber', v_norm_meta->>'submission_number', '')
        <> v_request.submission_number::text
     or coalesce((v_raw_meta->>'package_schema_version')::int, -1)
        <> v_request.package_schema_version
     or coalesce(
          (v_norm_meta->>'packageSchemaVersion')::int,
          (v_norm_meta->>'package_schema_version')::int,
          -1
        ) <> v_request.package_schema_version
     or coalesce((v_raw_meta->>'result_schema_version')::int, -1)
        <> v_request.result_schema_version
     or coalesce(v_raw_meta->>'compass_policy_version', '')
        <> v_request.compass_policy_version
     or coalesce(
          v_norm_meta->>'compassPolicyVersion',
          v_norm_meta->>'compass_policy_version',
          ''
        ) <> v_request.compass_policy_version
     or coalesce(v_raw_meta->>'rubric_version', '') <> v_request.rubric_version
     or coalesce(v_norm_meta->>'rubricVersion', v_norm_meta->>'rubric_version', '')
        <> v_request.rubric_version
     or (v_raw_meta->>'gold_standard_version')
        is distinct from v_request.gold_standard_version then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if v_raw_meta ? 'evaluation_channel'
     and coalesce(v_raw_meta->>'evaluation_channel', '')
       is distinct from v_request.evaluation_channel then
    return jsonb_build_object('ok', false, 'error', 'channel_mismatch');
  end if;

  if p_raw_result_json ? 'private_note'
     or p_normalized_result_json ? 'private_note'
     or p_normalized_result_json ? 'privateNote' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if coalesce(
       (p_raw_result_json->'staging_hint'->>'auto_apply_forbidden')::boolean,
       false
     ) is not true then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if jsonb_typeof(p_raw_result_json->'item_evaluations') <> 'array'
     or jsonb_array_length(p_raw_result_json->'item_evaluations') <> 4 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  for v_item in
    select value from jsonb_array_elements(p_raw_result_json->'item_evaluations')
  loop
    v_key := v_item->>'rubric_key';
    if v_key not in (
      'rd1_form3_continuity',
      'rd2_relation_validity',
      'rd3_cross_pattern_integration',
      'rd4_nursing_problem_focus'
    ) or v_key = any(v_seen) then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    begin
      v_score := (v_item->>'score')::int;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end;
    if v_score is null or v_score < 1 or v_score > 5
       or coalesce((p_normalized_result_json->'scores'->>v_key)::int, -1) <> v_score then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    v_seen := array_append(v_seen, v_key);
  end loop;

  if coalesce(array_length(v_seen, 1), 0) <> 4 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  begin
    v_overall := coalesce(
      (p_raw_result_json->'overall_level'->>'score')::int,
      (p_normalized_result_json->>'overallLevel')::int,
      (p_normalized_result_json->'scores'->>'overall_level')::int
    );
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end;
  if v_overall is null or v_overall < 1 or v_overall > 5
     or (
       coalesce((p_normalized_result_json->>'overallLevel')::int, v_overall) <> v_overall
     ) then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  begin
    v_rd3 := (p_normalized_result_json->'scores'->>'rd3_cross_pattern_integration')::int;
    v_rd4 := (p_normalized_result_json->'scores'->>'rd4_nursing_problem_focus')::int;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end;
  if v_overall >= 4 and (v_rd3 is null or v_rd3 < 3 or v_rd4 is null or v_rd4 < 3) then
    return jsonb_build_object('ok', false, 'error', 'overall_level_gate');
  end if;

  select * into v_existing
  from public.related_diagram_ai_evaluation_staging
  where organization_id = v_org
    and result_hash = p_result_hash;

  if found then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'kind', 'duplicate_result',
      'stagingId', v_existing.id,
      'reviewStatus', v_existing.review_status,
      'validationStatus', v_existing.validation_status,
      'evaluationRequestId', v_existing.evaluation_request_id,
      'relatedDiagramSubmissionId', v_existing.related_diagram_submission_id,
      'supersededCount', 0,
      'isVerificationAccount', v_existing.is_verification_account,
      'channel', v_existing.evaluation_channel
    );
  end if;

  begin
    insert into public.related_diagram_ai_evaluation_staging (
      organization_id,
      request_id,
      evaluation_request_id,
      related_diagram_submission_id,
      assessment_cycle_id,
      assessment_milestone_id,
      student_user_id,
      submission_number,
      package_schema_version,
      result_schema_version,
      compass_policy_version,
      rubric_version,
      gold_standard_version,
      case_version,
      export_schema_version,
      raw_result_json,
      normalized_result_json,
      result_hash,
      validation_status,
      validation_errors,
      validation_warnings,
      review_status,
      imported_by,
      imported_at,
      is_verification_account,
      evaluation_channel
    ) values (
      v_org,
      v_request.id,
      v_request.evaluation_request_id,
      v_request.related_diagram_submission_id,
      v_request.assessment_cycle_id,
      v_request.assessment_milestone_id,
      v_request.student_user_id,
      v_request.submission_number,
      v_request.package_schema_version,
      v_request.result_schema_version,
      v_request.compass_policy_version,
      v_request.rubric_version,
      v_request.gold_standard_version,
      v_request.case_version,
      v_request.export_schema_version,
      p_raw_result_json,
      p_normalized_result_json,
      p_result_hash,
      p_validation_status,
      coalesce(p_validation_errors, '[]'::jsonb),
      coalesce(p_validation_warnings, '[]'::jsonb),
      'invalid',
      v_uid,
      v_now,
      v_request.is_verification_account,
      v_request.evaluation_channel
    )
    returning * into v_new;

    select coalesce(array_agg(id), array[]::uuid[])
      into v_old_ids
    from public.related_diagram_ai_evaluation_staging
    where organization_id = v_org
      and related_diagram_submission_id = v_request.related_diagram_submission_id
      and review_status = 'needs_review'
      and id <> v_new.id;

    if coalesce(array_length(v_old_ids, 1), 0) > 0 then
      update public.related_diagram_ai_evaluation_staging
      set
        review_status = 'superseded',
        superseded_by = v_new.id
      where id = any(v_old_ids)
        and review_status = 'needs_review';
    end if;

    update public.related_diagram_ai_evaluation_staging
    set review_status = 'needs_review'
    where id = v_new.id
      and review_status = 'invalid';

    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'RD_AI_IMPORT:one_active_conflict';
    end if;

    update public.related_diagram_ai_evaluation_requests
    set
      status = 'used',
      used_at = coalesce(used_at, v_now)
    where id = v_request.id
      and status in ('generated', 'used')
      and expires_at > v_now;

    insert into public.related_diagram_ai_evaluation_audit_logs (
      organization_id,
      actor_user_id,
      actor_login_id,
      actor_role,
      action,
      related_diagram_submission_id,
      staging_id,
      request_id,
      evaluation_request_id,
      result_hash,
      is_verification_account,
      evaluation_channel,
      summary,
      metadata
    ) values (
      v_org,
      v_uid,
      v_login,
      v_role,
      'related_diagram.ai_eval.import',
      v_request.related_diagram_submission_id,
      v_new.id,
      v_request.id,
      v_request.evaluation_request_id,
      p_result_hash,
      v_request.is_verification_account,
      v_request.evaluation_channel,
      '関連図AI結果取込（stagingのみ）',
      jsonb_build_object(
        'superseded_count', coalesce(array_length(v_old_ids, 1), 0),
        'replayed', false
      )
    );

    return jsonb_build_object(
      'ok', true,
      'replayed', false,
      'stagingId', v_new.id,
      'reviewStatus', 'needs_review',
      'validationStatus', p_validation_status,
      'evaluationRequestId', v_request.evaluation_request_id,
      'relatedDiagramSubmissionId', v_request.related_diagram_submission_id,
      'supersededCount', coalesce(array_length(v_old_ids, 1), 0),
      'isVerificationAccount', v_request.is_verification_account,
      'channel', v_request.evaluation_channel
    );
  exception
    when unique_violation then
      if position('rd_ai_eval_staging_org_result_hash_unique' in SQLERRM) > 0 then
        select * into v_existing
        from public.related_diagram_ai_evaluation_staging
        where organization_id = v_org
          and result_hash = p_result_hash;
        if found then
          return jsonb_build_object(
            'ok', true,
            'replayed', true,
            'kind', 'duplicate_result',
            'stagingId', v_existing.id,
            'reviewStatus', v_existing.review_status,
            'validationStatus', v_existing.validation_status,
            'evaluationRequestId', v_existing.evaluation_request_id,
            'relatedDiagramSubmissionId', v_existing.related_diagram_submission_id,
            'supersededCount', 0,
            'isVerificationAccount', v_existing.is_verification_account,
            'channel', v_existing.evaluation_channel
          );
        end if;
        return jsonb_build_object('ok', false, 'error', 'duplicate_result');
      end if;
      if position('rd_ai_eval_staging_one_active_per_submission' in SQLERRM) > 0 then
        return jsonb_build_object('ok', false, 'error', 'one_active_conflict');
      end if;
      return jsonb_build_object('ok', false, 'error', 'db_error', 'message', SQLERRM);
    when others then
      if SQLERRM like 'RD_AI_IMPORT:%' then
        return jsonb_build_object(
          'ok', false,
          'error', split_part(SQLERRM, ':', 2)
        );
      end if;
      return jsonb_build_object('ok', false, 'error', 'db_error', 'message', SQLERRM);
  end;
end;
$$;

revoke all on function public.import_related_diagram_ai_result(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  from public;
revoke all on function public.import_related_diagram_ai_result(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  from anon;
grant execute on function public.import_related_diagram_ai_result(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  to authenticated;

comment on function public.import_related_diagram_ai_result(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb) is
  'teacher/admin。同一提出の取込を直列化。invalid挿入→旧active superseded→needs_review を同一TX。used は一度きり消費ではない。search_path=public。';
