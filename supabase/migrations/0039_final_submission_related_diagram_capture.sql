-- =====================================================================
-- 0039_final_submission_related_diagram_capture.sql
-- 最終提出へ、保存済み関連図の評価用 snapshot を別テーブルで固定する。
-- =====================================================================
-- ・assessment_submissions の行、snapshot、提出日時、提出番号、期限判定は変えない。
-- ・related_diagram_records の下書きは変えない。
-- ・related_diagram_submissions / related_diagram_reviews は使わない。
--   動作確認用の関連図課題へは紐付けない。
-- ・related_diagram_records に履歴は無い。期限後、または評価対象提出より後の
--   保存は最新版として記録し、提出時点の図とは呼ばない。
-- ・関連図が無いだけでは 0 点の評価行を作らない。
-- ---------------------------------------------------------------------

create table if not exists public.assessment_final_related_diagram_captures (
  id                         uuid primary key default gen_random_uuid(),
  organization_id            uuid not null references public.organizations(id),
  assessment_submission_id   uuid not null unique
    references public.assessment_submissions(id),
  assessment_milestone_id    uuid not null references public.assessment_milestones(id),
  assessment_cycle_id        uuid not null references public.assessment_cycles(id),
  student_user_id            uuid not null references auth.users(id),
  academic_year              integer not null,
  case_id                    text not null,
  related_diagram_id         uuid not null references public.related_diagram_records(id),
  related_diagram_version    integer not null,
  diagram_saved_at           timestamptz not null,
  captured_at                timestamptz not null default now(),
  captured_by                uuid not null references auth.users(id),
  capture_reason             text not null,
  diagram_state              text not null,
  fidelity                   text not null,
  cycle_match                text not null,
  saved_after_submission     boolean not null,
  saved_after_deadline       boolean not null,
  diagram_snapshot           jsonb not null,
  knowledge_snapshot         jsonb not null,
  client_operation_id        uuid null,
  created_at                 timestamptz not null default now(),
  constraint final_rd_capture_reason_check check (
    capture_reason in ('submit_final', 'teacher_backfill')
  ),
  constraint final_rd_capture_state_check check (
    diagram_state in ('empty', 'initial', 'student_edited')
  ),
  constraint final_rd_capture_fidelity_check check (
    fidelity in (
      'persisted_head_not_after_submission',
      'latest_head_after_submission',
      'latest_head_after_deadline'
    )
  ),
  constraint final_rd_capture_cycle_check check (
    cycle_match in ('unspecified', 'same_cycle')
  )
);

create index if not exists idx_final_rd_captures_milestone
  on public.assessment_final_related_diagram_captures (
    organization_id, assessment_milestone_id
  );

create table if not exists public.assessment_final_related_diagram_reviews (
  id            uuid primary key default gen_random_uuid(),
  capture_id    uuid not null unique
    references public.assessment_final_related_diagram_captures(id),
  organization_id uuid not null references public.organizations(id),
  rubric_scores jsonb not null default '{}'::jsonb,
  overall_comment text not null default '',
  strengths_comment text not null default '',
  next_steps_comment text not null default '',
  missing_information_comment text not null default '',
  private_note  text not null default '',
  status        text not null default 'draft',
  updated_at    timestamptz not null default now(),
  updated_by    uuid not null references auth.users(id),
  constraint final_rd_reviews_status_check check (status in ('draft', 'completed'))
);

create table if not exists public.assessment_final_related_diagram_ai_staging (
  id              uuid primary key default gen_random_uuid(),
  capture_id      uuid not null
    references public.assessment_final_related_diagram_captures(id),
  organization_id uuid not null references public.organizations(id),
  raw_result_json jsonb not null,
  normalized_result_json jsonb not null,
  result_hash     text not null,
  imported_by     uuid not null references auth.users(id),
  imported_at     timestamptz not null default now(),
  unique (capture_id, result_hash)
);

create table if not exists public.assessment_final_related_diagram_audit_logs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  assessment_submission_id uuid null,
  capture_id      uuid null,
  actor_user_id   uuid null,
  action          text not null,
  detail          jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

alter table public.assessment_final_related_diagram_captures enable row level security;
alter table public.assessment_final_related_diagram_reviews enable row level security;
alter table public.assessment_final_related_diagram_ai_staging enable row level security;
alter table public.assessment_final_related_diagram_audit_logs enable row level security;

drop policy if exists final_rd_captures_select_staff
  on public.assessment_final_related_diagram_captures;
create policy final_rd_captures_select_staff
  on public.assessment_final_related_diagram_captures
  for select to authenticated
  using (
    is_staff()
    and organization_id = current_organization_id()
  );

drop policy if exists final_rd_reviews_select_staff
  on public.assessment_final_related_diagram_reviews;
create policy final_rd_reviews_select_staff
  on public.assessment_final_related_diagram_reviews
  for select to authenticated
  using (
    is_staff()
    and organization_id = current_organization_id()
  );

drop policy if exists final_rd_ai_select_staff
  on public.assessment_final_related_diagram_ai_staging;
create policy final_rd_ai_select_staff
  on public.assessment_final_related_diagram_ai_staging
  for select to authenticated
  using (
    is_staff()
    and organization_id = current_organization_id()
  );

revoke all on public.assessment_final_related_diagram_captures from public, anon;
revoke all on public.assessment_final_related_diagram_reviews from public, anon;
revoke all on public.assessment_final_related_diagram_ai_staging from public, anon;
revoke all on public.assessment_final_related_diagram_audit_logs from public, anon;
grant select on public.assessment_final_related_diagram_captures to authenticated;
grant select on public.assessment_final_related_diagram_reviews to authenticated;
grant select on public.assessment_final_related_diagram_ai_staging to authenticated;

-- ---------------------------------------------------------------------
-- 固定。呼び出し元が権限を確認する。authenticated には直接付与しない。
-- ---------------------------------------------------------------------
create or replace function public.capture_final_related_diagram_head(
  p_submission_id uuid,
  p_actor uuid,
  p_reason text,
  p_client_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.assessment_submissions%rowtype;
  v_m public.assessment_milestones%rowtype;
  v_year integer;
  v_excluded boolean;
  v_match_count integer;
  v_rd public.related_diagram_records%rowtype;
  v_state text;
  v_fidelity text;
  v_cycle text;
  v_after_submission boolean;
  v_after_deadline boolean;
  v_cards jsonb;
  v_conns jsonb;
  v_nps jsonb;
  v_existing public.assessment_final_related_diagram_captures%rowtype;
  v_snapshot jsonb;
  v_knowledge jsonb;
  v_id uuid;
begin
  if p_reason is distinct from 'submit_final'
     and p_reason is distinct from 'teacher_backfill' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select * into v_sub
  from public.assessment_submissions
  where id = p_submission_id;

  if not found or v_sub.is_withdrawn then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select * into v_m
  from public.assessment_milestones
  where id = v_sub.assessment_milestone_id;

  if not found or v_m.milestone_type is distinct from 'final' then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;

  if p_reason = 'submit_final' and p_actor is distinct from v_sub.student_user_id then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into v_existing
  from public.assessment_final_related_diagram_captures
  where assessment_submission_id = v_sub.id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'replayed', v_existing.client_operation_id is not distinct from p_client_operation_id,
      'alreadyCaptured', true,
      'captureId', v_existing.id,
      'fidelity', v_existing.fidelity,
      'diagramState', v_existing.diagram_state
    );
  end if;

  select academic_year, exclude_from_assessment
    into v_year, v_excluded
  from public.profiles
  where id = v_sub.student_user_id;

  if v_year is null then
    return jsonb_build_object('ok', false, 'error', 'ambiguous');
  end if;

  select count(*) into v_match_count
  from public.related_diagram_records r
  where r.user_id = v_sub.student_user_id
    and r.organization_id = v_sub.organization_id
    and r.case_id = v_sub.case_id
    and r.academic_year = v_year;

  if v_match_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'diagram_not_saved');
  end if;
  if v_match_count > 1 then
    return jsonb_build_object('ok', false, 'error', 'ambiguous');
  end if;

  select * into v_rd
  from public.related_diagram_records r
  where r.user_id = v_sub.student_user_id
    and r.organization_id = v_sub.organization_id
    and r.case_id = v_sub.case_id
    and r.academic_year = v_year;

  if v_rd.assessment_cycle_id is not null
     and v_rd.assessment_cycle_id is distinct from v_sub.assessment_cycle_id then
    return jsonb_build_object('ok', false, 'error', 'cycle_conflict');
  end if;

  v_cycle := case
    when v_rd.assessment_cycle_id is null then 'unspecified'
    else 'same_cycle'
  end;

  v_after_submission := v_rd.updated_at > v_sub.submitted_at;
  v_after_deadline := v_rd.updated_at >= v_m.deadline_at;
  if v_after_deadline then
    v_fidelity := 'latest_head_after_deadline';
  elsif v_after_submission then
    v_fidelity := 'latest_head_after_submission';
  else
    v_fidelity := 'persisted_head_not_after_submission';
  end if;

  v_cards := case
    when jsonb_typeof(v_rd.semantic_graph->'cards') = 'array'
      then v_rd.semantic_graph->'cards'
    else '[]'::jsonb
  end;
  v_conns := case
    when jsonb_typeof(v_rd.semantic_graph->'connections') = 'array'
      then v_rd.semantic_graph->'connections'
    else '[]'::jsonb
  end;
  v_nps := case
    when jsonb_typeof(v_rd.semantic_graph->'nursingProblems') = 'array'
      then v_rd.semantic_graph->'nursingProblems'
    else '[]'::jsonb
  end;

  if jsonb_array_length(v_cards) = 0 and jsonb_array_length(v_conns) = 0 then
    v_state := 'empty';
  elsif not exists (
      select 1 from jsonb_array_elements(v_cards) c
      where c->>'origin' is distinct from 'knowledge_library'
    )
    and not exists (
      select 1 from jsonb_array_elements(v_conns) c
      where c->>'origin' is distinct from 'knowledge_library'
    )
    and jsonb_array_length(v_nps) = 0 then
    v_state := 'initial';
  else
    v_state := 'student_edited';
  end if;

  v_snapshot := jsonb_build_object(
    'graph', v_rd.semantic_graph,
    'routeScene', v_rd.route_scene,
    'relatedDiagramVersion', v_rd.version,
    'knowledgeVersion', v_rd.knowledge_version,
    'savedAt', v_rd.updated_at,
    'fidelity', v_fidelity
  );
  v_knowledge := jsonb_build_object(
    'schema', 'related-diagram-knowledge-snapshot',
    'knowledgeGroupId', v_rd.knowledge_group_id,
    'knowledgeVersion', v_rd.knowledge_version,
    'source', 'record_head'
  );

  insert into public.assessment_final_related_diagram_captures (
    organization_id,
    assessment_submission_id,
    assessment_milestone_id,
    assessment_cycle_id,
    student_user_id,
    academic_year,
    case_id,
    related_diagram_id,
    related_diagram_version,
    diagram_saved_at,
    captured_by,
    capture_reason,
    diagram_state,
    fidelity,
    cycle_match,
    saved_after_submission,
    saved_after_deadline,
    diagram_snapshot,
    knowledge_snapshot,
    client_operation_id
  ) values (
    v_sub.organization_id,
    v_sub.id,
    v_sub.assessment_milestone_id,
    v_sub.assessment_cycle_id,
    v_sub.student_user_id,
    v_year,
    v_sub.case_id,
    v_rd.id,
    v_rd.version,
    v_rd.updated_at,
    p_actor,
    p_reason,
    v_state,
    v_fidelity,
    v_cycle,
    v_after_submission,
    v_after_deadline,
    v_snapshot,
    v_knowledge,
    p_client_operation_id
  )
  returning id into v_id;

  insert into public.assessment_final_related_diagram_audit_logs (
    organization_id, assessment_submission_id, capture_id, actor_user_id, action, detail
  ) values (
    v_sub.organization_id,
    v_sub.id,
    v_id,
    p_actor,
    'capture',
    jsonb_build_object(
      'reason', p_reason,
      'fidelity', v_fidelity,
      'diagramState', v_state,
      'cycleMatch', v_cycle,
      'savedAfterSubmission', v_after_submission,
      'savedAfterDeadline', v_after_deadline,
      'excludedFromAssessment', coalesce(v_excluded, false)
    )
  );

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'alreadyCaptured', false,
    'captureId', v_id,
    'fidelity', v_fidelity,
    'diagramState', v_state,
    'savedAfterSubmission', v_after_submission,
    'savedAfterDeadline', v_after_deadline
  );
end;
$$;

revoke all on function public.capture_final_related_diagram_head(uuid, uuid, text, uuid)
  from public, anon, authenticated;

create or replace function public.capture_final_related_diagram_for_submission(
  p_submission_id uuid,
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
  v_sub_org uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select organization_id into v_sub_org
  from public.assessment_submissions
  where id = p_submission_id;
  if v_sub_org is distinct from v_org then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  return public.capture_final_related_diagram_head(
    p_submission_id, v_uid, 'teacher_backfill', p_client_operation_id
  );
end;
$$;

revoke all on function public.capture_final_related_diagram_for_submission(uuid, uuid)
  from public, anon;
grant execute on function public.capture_final_related_diagram_for_submission(uuid, uuid)
  to authenticated;

-- 読み取り専用の対象一覧。authenticated には渡さない。
create or replace function public.final_related_diagram_capture_plan(
  p_milestone_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m public.assessment_milestones%rowtype;
  v_case text;
  v_row record;
  v_year integer;
  v_count integer;
  v_rd public.related_diagram_records%rowtype;
  v_segments text[] := array[]::text[];
  v_candidates integer := 0;
  v_saved integer := 0;
  v_missing integer := 0;
  v_ambiguous integer := 0;
  v_cycle integer := 0;
  v_after_submission integer := 0;
  v_after_deadline integer := 0;
  v_both integer := 0;
  v_blocked boolean := false;
begin
  select * into v_m
  from public.assessment_milestones
  where id = p_milestone_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_m.milestone_type is distinct from 'final' then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;
  select case_id into v_case
  from public.assessment_cycles
  where id = v_m.assessment_cycle_id;

  for v_row in
    select c.submission_id, c.student_user_id, c.submitted_at, c.case_id, c.organization_id
    from public.assessment_evaluation_candidates c
    join public.profiles p on p.id = c.student_user_id
    where c.assessment_milestone_id = p_milestone_id
      and p.exclude_from_assessment = false
      and p.role = 'student'
      and p.is_active = true
    order by c.submission_id
  loop
    v_candidates := v_candidates + 1;
    if v_row.organization_id is distinct from v_m.organization_id
       or v_row.case_id is distinct from v_case then
      v_blocked := true;
      v_segments := v_segments || (v_row.submission_id::text || '|scope_mismatch');
      continue;
    end if;
    select academic_year into v_year
    from public.profiles
    where id = v_row.student_user_id;
    select count(*) into v_count
    from public.related_diagram_records r
    where r.user_id = v_row.student_user_id
      and r.organization_id = v_row.organization_id
      and r.case_id = v_row.case_id
      and r.academic_year = v_year;
    if v_count = 0 then
      v_missing := v_missing + 1;
      v_blocked := true;
      v_segments := v_segments || (v_row.submission_id::text || '|missing');
      continue;
    elsif v_count > 1 then
      v_ambiguous := v_ambiguous + 1;
      v_blocked := true;
      v_segments := v_segments || (v_row.submission_id::text || '|ambiguous|' || v_count::text);
      continue;
    end if;
    select * into v_rd
    from public.related_diagram_records r
    where r.user_id = v_row.student_user_id
      and r.organization_id = v_row.organization_id
      and r.case_id = v_row.case_id
      and r.academic_year = v_year;
    if v_rd.assessment_cycle_id is not null
       and v_rd.assessment_cycle_id is distinct from v_m.assessment_cycle_id then
      v_cycle := v_cycle + 1;
      v_blocked := true;
      v_segments := v_segments || (
        v_row.submission_id::text || '|cycle_conflict|' || v_rd.id::text || '|' || v_rd.version::text
      );
      continue;
    end if;
    v_saved := v_saved + 1;
    if v_rd.updated_at > v_row.submitted_at then
      v_after_submission := v_after_submission + 1;
    end if;
    if v_rd.updated_at >= v_m.deadline_at then
      v_after_deadline := v_after_deadline + 1;
    end if;
    if v_rd.updated_at > v_row.submitted_at and v_rd.updated_at >= v_m.deadline_at then
      v_both := v_both + 1;
    end if;
    v_segments := v_segments || (
      v_row.submission_id::text || '|' || v_rd.id::text || '|' || v_rd.version::text || '|' ||
      v_rd.updated_at::text || '|' || v_year::text || '|' || v_row.case_id || '|' ||
      v_row.organization_id::text
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'milestoneId', v_m.id,
    'organizationId', v_m.organization_id,
    'caseId', v_case,
    'deadlineAt', v_m.deadline_at,
    'candidateCount', v_candidates,
    'saved', v_saved,
    'missing', v_missing,
    'ambiguous', v_ambiguous,
    'cycleConflict', v_cycle,
    'updatedAfterSubmission', v_after_submission,
    'updatedAfterDeadline', v_after_deadline,
    'updatedAfterBoth', v_both,
    'ready', (not v_blocked) and v_candidates = v_saved,
    'fingerprint', md5(
      v_m.id::text || '|' || v_m.organization_id::text || '|' || coalesce(v_case, '') || '|' ||
      v_m.deadline_at::text || '|' || array_to_string(v_segments, ',')
    )
  );
end;
$$;

revoke all on function public.final_related_diagram_capture_plan(uuid)
  from public, anon, authenticated;

-- 不一致・途中失敗は例外にして、呼び出し元のトランザクションごと戻す。
create or replace function public.apply_final_related_diagram_captures(
  p_milestone_id uuid,
  p_actor uuid,
  p_expected_organization_id uuid,
  p_expected_case_id text,
  p_expected_count integer,
  p_expected_fingerprint text,
  p_client_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan jsonb;
  v_role text;
  v_org uuid;
  v_active boolean;
  v_row record;
  v_result jsonb;
  v_captured integer := 0;
  v_already integer := 0;
begin
  if p_expected_fingerprint is null or btrim(p_expected_fingerprint) = ''
     or p_expected_count is null or p_actor is null
     or p_expected_organization_id is null
     or p_expected_case_id is null or btrim(p_expected_case_id) = '' then
    raise exception 'final_related_diagram_capture_aborted: preview_required';
  end if;

  select role, organization_id, is_active
    into v_role, v_org, v_active
  from public.profiles
  where id = p_actor;
  if v_role not in ('teacher', 'admin') or v_active is distinct from true
     or v_org is distinct from p_expected_organization_id then
    raise exception 'final_related_diagram_capture_aborted: unauthorized';
  end if;

  v_plan := public.final_related_diagram_capture_plan(p_milestone_id);
  if coalesce(v_plan->>'ok', 'false') <> 'true'
     or v_plan->>'milestoneId' is distinct from p_milestone_id::text
     or v_plan->>'organizationId' is distinct from p_expected_organization_id::text
     or v_plan->>'caseId' is distinct from p_expected_case_id
     or (v_plan->>'candidateCount')::integer is distinct from p_expected_count
     or v_plan->>'fingerprint' is distinct from p_expected_fingerprint
     or v_plan->>'ready' is distinct from 'true' then
    raise exception 'final_related_diagram_capture_aborted: preview_stale';
  end if;

  for v_row in
    select c.submission_id
    from public.assessment_evaluation_candidates c
    join public.profiles p on p.id = c.student_user_id
    where c.assessment_milestone_id = p_milestone_id
      and p.exclude_from_assessment = false
      and p.role = 'student'
      and p.is_active = true
    order by c.submission_id
  loop
    v_result := public.capture_final_related_diagram_head(
      v_row.submission_id, p_actor, 'teacher_backfill', p_client_operation_id
    );
    if coalesce(v_result->>'ok', 'false') <> 'true' then
      raise exception 'final_related_diagram_capture_aborted: %',
        coalesce(v_result->>'error', 'unknown');
    end if;
    if coalesce(v_result->>'alreadyCaptured', 'false') = 'true' then
      v_already := v_already + 1;
    else
      v_captured := v_captured + 1;
    end if;
  end loop;

  insert into public.assessment_final_related_diagram_audit_logs (
    organization_id, actor_user_id, action, detail
  ) values (
    p_expected_organization_id, p_actor, 'capture_milestone',
    jsonb_build_object(
      'milestoneId', p_milestone_id,
      'captured', v_captured,
      'already', v_already,
      'fingerprint', p_expected_fingerprint
    )
  );

  return jsonb_build_object(
    'ok', true,
    'captured', v_captured,
    'already', v_already,
    'candidateCount', p_expected_count
  );
end;
$$;

revoke all on function public.apply_final_related_diagram_captures(uuid, uuid, uuid, text, integer, text, uuid)
  from public, anon, authenticated;

drop function if exists public.capture_final_related_diagrams_for_milestone(uuid, uuid);

create or replace function public.capture_final_related_diagrams_for_milestone(
  p_milestone_id uuid,
  p_client_operation_id uuid,
  p_expected_count integer,
  p_expected_fingerprint text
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
  v_case text;
  v_type text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select m.milestone_type, c.case_id into v_type, v_case
  from public.assessment_milestones m
  join public.assessment_cycles c on c.id = m.assessment_cycle_id
  where m.id = p_milestone_id and m.organization_id = v_org;
  if v_type is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_type is distinct from 'final' then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;
  return public.apply_final_related_diagram_captures(
    p_milestone_id, v_uid, v_org, v_case,
    p_expected_count, p_expected_fingerprint, p_client_operation_id
  );
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'aborted', 'message', sqlerrm);
end;
$$;

revoke all on function public.capture_final_related_diagrams_for_milestone(uuid, uuid, integer, text)
  from public, anon;
grant execute on function public.capture_final_related_diagrams_for_milestone(uuid, uuid, integer, text)
  to authenticated;

create or replace function public.preview_final_related_diagram_capture(
  p_milestone_id uuid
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
  v_type text;
  v_deadline timestamptz;
  v_candidates int := 0;
  v_saved int := 0;
  v_missing int := 0;
  v_ambiguous int := 0;
  v_cycle int := 0;
  v_after_submission int := 0;
  v_after_deadline int := 0;
  v_both int := 0;
  v_unchanged int := 0;
  v_empty int := 0;
  v_initial int := 0;
  v_edited int := 0;
  v_captured int := 0;
  v_row record;
  v_year integer;
  v_count integer;
  v_rd public.related_diagram_records%rowtype;
  v_cards jsonb;
  v_conns jsonb;
  v_nps jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select milestone_type, deadline_at into v_type, v_deadline
  from public.assessment_milestones
  where id = p_milestone_id and organization_id = v_org;
  if v_type is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_type is distinct from 'final' then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;

  for v_row in
    select c.submission_id, c.student_user_id, c.submitted_at, c.case_id
    from public.assessment_evaluation_candidates c
    join public.profiles p on p.id = c.student_user_id
    where c.assessment_milestone_id = p_milestone_id
      and c.organization_id = v_org
      and p.exclude_from_assessment = false
      and p.role = 'student'
      and p.is_active = true
  loop
    v_candidates := v_candidates + 1;
    if exists (
      select 1 from public.assessment_final_related_diagram_captures cap
      where cap.assessment_submission_id = v_row.submission_id
    ) then
      v_captured := v_captured + 1;
    end if;
    select academic_year into v_year
    from public.profiles where id = v_row.student_user_id;
    select count(*) into v_count
    from public.related_diagram_records r
    where r.user_id = v_row.student_user_id
      and r.organization_id = v_org
      and r.case_id = v_row.case_id
      and r.academic_year = v_year;
    if v_count = 0 then
      v_missing := v_missing + 1;
      continue;
    elsif v_count > 1 then
      v_ambiguous := v_ambiguous + 1;
      continue;
    end if;
    select * into v_rd
    from public.related_diagram_records r
    where r.user_id = v_row.student_user_id
      and r.organization_id = v_org
      and r.case_id = v_row.case_id
      and r.academic_year = v_year;
    if v_rd.assessment_cycle_id is not null
       and v_rd.assessment_cycle_id is distinct from (
         select assessment_cycle_id from public.assessment_submissions where id = v_row.submission_id
       ) then
      v_cycle := v_cycle + 1;
      continue;
    end if;
    v_saved := v_saved + 1;
    if v_rd.updated_at > v_row.submitted_at then
      v_after_submission := v_after_submission + 1;
    end if;
    if v_rd.updated_at >= v_deadline then
      v_after_deadline := v_after_deadline + 1;
    end if;
    if v_rd.updated_at > v_row.submitted_at and v_rd.updated_at >= v_deadline then
      v_both := v_both + 1;
    end if;
    if v_rd.updated_at <= v_row.submitted_at and v_rd.updated_at < v_deadline then
      v_unchanged := v_unchanged + 1;
    end if;
    v_cards := case when jsonb_typeof(v_rd.semantic_graph->'cards') = 'array'
      then v_rd.semantic_graph->'cards' else '[]'::jsonb end;
    v_conns := case when jsonb_typeof(v_rd.semantic_graph->'connections') = 'array'
      then v_rd.semantic_graph->'connections' else '[]'::jsonb end;
    v_nps := case when jsonb_typeof(v_rd.semantic_graph->'nursingProblems') = 'array'
      then v_rd.semantic_graph->'nursingProblems' else '[]'::jsonb end;
    if jsonb_array_length(v_cards) = 0 and jsonb_array_length(v_conns) = 0 then
      v_empty := v_empty + 1;
    elsif not exists (
        select 1 from jsonb_array_elements(v_cards) c
        where c->>'origin' is distinct from 'knowledge_library'
      ) and not exists (
        select 1 from jsonb_array_elements(v_conns) c
        where c->>'origin' is distinct from 'knowledge_library'
      ) and jsonb_array_length(v_nps) = 0 then
      v_initial := v_initial + 1;
    else
      v_edited := v_edited + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'candidates', v_candidates,
    'saved', v_saved,
    'missing', v_missing,
    'ambiguous', v_ambiguous,
    'cycleConflict', v_cycle,
    'unchangedBeforeSubmission', v_unchanged,
    'updatedAfterSubmission', v_after_submission,
    'updatedAfterDeadline', v_after_deadline,
    'updatedAfterBoth', v_both,
    'fingerprint', public.final_related_diagram_capture_plan(p_milestone_id)->>'fingerprint',
    'empty', v_empty,
    'initial', v_initial,
    'studentEdited', v_edited,
    'alreadyCaptured', v_captured
  );
end;
$$;

revoke all on function public.preview_final_related_diagram_capture(uuid)
  from public, anon;
grant execute on function public.preview_final_related_diagram_capture(uuid)
  to authenticated;

create or replace function public.rollback_final_related_diagram_capture(
  p_submission_id uuid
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
  v_cap public.assessment_final_related_diagram_captures%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select * into v_cap
  from public.assessment_final_related_diagram_captures
  where assessment_submission_id = p_submission_id
    and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if exists (
       select 1 from public.assessment_final_related_diagram_reviews r
       where r.capture_id = v_cap.id
     )
     or exists (
       select 1 from public.assessment_final_related_diagram_ai_staging s
       where s.capture_id = v_cap.id
     ) then
    return jsonb_build_object('ok', false, 'error', 'review_protected');
  end if;
  delete from public.assessment_final_related_diagram_captures
    where id = v_cap.id;
  insert into public.assessment_final_related_diagram_audit_logs (
    organization_id, assessment_submission_id, capture_id, actor_user_id, action, detail
  ) values (
    v_org, p_submission_id, v_cap.id, v_uid, 'rollback_capture',
    jsonb_build_object('fidelity', v_cap.fidelity, 'diagramState', v_cap.diagram_state)
  );
  return jsonb_build_object('ok', true, 'captureId', v_cap.id);
end;
$$;

revoke all on function public.rollback_final_related_diagram_capture(uuid)
  from public, anon;
grant execute on function public.rollback_final_related_diagram_capture(uuid)
  to authenticated;

-- 今後の final 提出。関連図が無くても提出は失敗させない。
-- SUBMIT_HOOK_BELOW

create or replace function public.submit_assessment_submission(
  p_assessment_milestone_id uuid,
  p_case_id text,
  p_snapshot jsonb,
  p_source_versions jsonb,
  p_snapshot_schema_version integer,
  p_client_request_id text default null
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
  v_m public.assessment_milestones%rowtype;
  v_cycle public.assessment_cycles%rowtype;
  v_now timestamptz;
  v_timing text;
  v_late_review text;
  v_next_number integer;
  v_existing public.assessment_submissions%rowtype;
  v_row public.assessment_submissions%rowtype;
  v_snapshot jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is distinct from 'student' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_assessment_milestone_id is null
     or p_case_id is null or btrim(p_case_id) = ''
     or p_snapshot is null
     or p_source_versions is null
     or p_snapshot_schema_version is null
     or p_snapshot_schema_version < 1 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select * into v_m
  from public.assessment_milestones
  where id = p_assessment_milestone_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', '提出課題が見つかりません');
  end if;

  -- 0036: 関連図課題は related_diagram RPC 専用。既存5種の以降処理は変更しない。
  if v_m.milestone_type = 'related_diagram' then
    return jsonb_build_object(
      'ok', false,
      'error', 'validation',
      'message', 'この課題は関連図提出から提出してください。'
    );
  end if;

  if v_m.organization_id is distinct from v_org then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into v_cycle
  from public.assessment_cycles
  where id = v_m.assessment_cycle_id;

  if not found
     or v_cycle.organization_id is distinct from v_org
     or v_cycle.case_id is distinct from p_case_id then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if v_m.status is distinct from 'open' then
    return jsonb_build_object(
      'ok', false,
      'error', 'not_open',
      'message', 'この提出課題は現在受付を終了しています。'
    );
  end if;

  perform pg_advisory_xact_lock(
    hashtext(v_m.id::text || ':' || v_uid::text)
  );

  v_now := now();

  if v_m.opens_at is not null and v_now < v_m.opens_at then
    return jsonb_build_object(
      'ok', false,
      'error', 'not_open',
      'message', 'この提出課題はまだ受付開始前です。'
    );
  end if;

  if p_client_request_id is not null and btrim(p_client_request_id) <> '' then
    select * into v_existing
    from public.assessment_submissions s
    where s.assessment_milestone_id = v_m.id
      and s.student_user_id = v_uid
      and s.client_request_id = p_client_request_id
    limit 1;

    if found then
      perform public.capture_final_related_diagram_head(
        v_existing.id, v_uid, 'submit_final', null
      );
      return jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'submissionId', v_existing.id,
        'submissionNumber', v_existing.submission_number,
        'submittedAt', v_existing.submitted_at,
        'timingStatus', v_existing.timing_status,
        'lateReviewStatus', to_jsonb(v_existing.late_review_status),
        'assessmentCycleId', v_existing.assessment_cycle_id,
        'assessmentMilestoneId', v_existing.assessment_milestone_id,
        'deadlineAt', v_m.deadline_at
      );
    end if;
  end if;

  if v_now < v_m.deadline_at then
    v_timing := 'on_time';
    v_late_review := null;
  else
    v_timing := 'late';
    v_late_review := 'pending';
  end if;

  select coalesce(max(s.submission_number), 0) + 1
    into v_next_number
  from public.assessment_submissions s
  where s.assessment_milestone_id = v_m.id
    and s.student_user_id = v_uid;

  v_snapshot := p_snapshot
    || jsonb_build_object(
      'schemaVersion', p_snapshot_schema_version,
      'studentRef', v_uid::text,
      'caseId', p_case_id,
      'submittedAt', v_now,
      'assessmentCycle', jsonb_build_object(
        'id', v_cycle.id,
        'title', v_cycle.title,
        'deadlineAt', v_m.deadline_at
      ),
      'assessmentMilestone', jsonb_build_object(
        'id', v_m.id,
        'title', v_m.title,
        'milestoneType', v_m.milestone_type,
        'evaluationType', v_m.evaluation_type,
        'deadlineAt', v_m.deadline_at,
        'submissionScope', v_m.submission_scope
      )
    );

  insert into public.assessment_submissions (
    assessment_cycle_id,
    assessment_milestone_id,
    organization_id,
    student_user_id,
    case_id,
    submission_number,
    submitted_at,
    timing_status,
    late_review_status,
    snapshot_schema_version,
    snapshot,
    source_versions,
    client_request_id
  ) values (
    v_cycle.id,
    v_m.id,
    v_org,
    v_uid,
    p_case_id,
    v_next_number,
    v_now,
    v_timing,
    v_late_review,
    p_snapshot_schema_version,
    v_snapshot,
    p_source_versions,
    nullif(btrim(coalesce(p_client_request_id, '')), '')
  )
  returning * into v_row;

  perform public.capture_final_related_diagram_head(
    v_row.id, v_uid, 'submit_final', null
  );
  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'submissionId', v_row.id,
    'submissionNumber', v_row.submission_number,
    'submittedAt', v_row.submitted_at,
    'timingStatus', v_row.timing_status,
    'lateReviewStatus', to_jsonb(v_row.late_review_status),
    'assessmentCycleId', v_row.assessment_cycle_id,
    'assessmentMilestoneId', v_row.assessment_milestone_id,
    'deadlineAt', v_m.deadline_at
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
end;
$$;


revoke all on function public.submit_assessment_submission(uuid, text, jsonb, jsonb, integer, text)
  from public;
revoke all on function public.submit_assessment_submission(uuid, text, jsonb, jsonb, integer, text)
  from anon;
grant execute on function public.submit_assessment_submission(uuid, text, jsonb, jsonb, integer, text)
  to authenticated;

-- 教員の4軸評価。未入力は 0 にしない。AI結果からは書かない。
create or replace function public.save_final_related_diagram_review(
  p_capture_id uuid,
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
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_cap public.assessment_final_related_diagram_captures%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role is distinct from 'teacher' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  if p_status not in ('draft', 'completed') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  select * into v_cap
  from public.assessment_final_related_diagram_captures
  where id = p_capture_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  insert into public.assessment_final_related_diagram_reviews (
    capture_id, organization_id, rubric_scores,
    overall_comment, strengths_comment, next_steps_comment,
    missing_information_comment, private_note, status, updated_by
  ) values (
    v_cap.id, v_org, coalesce(p_rubric_scores, '{}'::jsonb),
    coalesce(p_overall_comment, ''), coalesce(p_strengths_comment, ''),
    coalesce(p_next_steps_comment, ''), coalesce(p_missing_information_comment, ''),
    coalesce(p_private_note, ''), p_status, v_uid
  )
  on conflict (capture_id) do update set
    rubric_scores = excluded.rubric_scores,
    overall_comment = excluded.overall_comment,
    strengths_comment = excluded.strengths_comment,
    next_steps_comment = excluded.next_steps_comment,
    missing_information_comment = excluded.missing_information_comment,
    private_note = excluded.private_note,
    status = excluded.status,
    updated_at = now(),
    updated_by = v_uid;
  return jsonb_build_object('ok', true, 'captureId', v_cap.id, 'status', p_status);
end;
$$;

revoke all on function public.save_final_related_diagram_review(uuid, jsonb, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.save_final_related_diagram_review(uuid, jsonb, text, text, text, text, text, text)
  to authenticated;

-- 定性AIの保管。教員の点数へは変換しない。
create or replace function public.import_final_related_diagram_ai_judgment(
  p_capture_id uuid,
  p_raw jsonb,
  p_normalized jsonb,
  p_result_hash text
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
  v_cap public.assessment_final_related_diagram_captures%rowtype;
  v_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if p_raw is null or p_normalized is null or btrim(coalesce(p_result_hash, '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  select * into v_cap
  from public.assessment_final_related_diagram_captures
  where id = p_capture_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  insert into public.assessment_final_related_diagram_ai_staging (
    capture_id, organization_id, raw_result_json, normalized_result_json, result_hash, imported_by
  ) values (
    v_cap.id, v_org, p_raw, p_normalized, p_result_hash, v_uid
  )
  on conflict (capture_id, result_hash) do update set
    imported_at = now()
  returning id into v_id;
  insert into public.assessment_final_related_diagram_audit_logs (
    organization_id, assessment_submission_id, capture_id, actor_user_id, action, detail
  ) values (
    v_org, v_cap.assessment_submission_id, v_cap.id, v_uid, 'import_ai',
    jsonb_build_object('resultHash', p_result_hash)
  );
  return jsonb_build_object('ok', true, 'stagingId', v_id);
end;
$$;

revoke all on function public.import_final_related_diagram_ai_judgment(uuid, jsonb, jsonb, text)
  from public, anon;
grant execute on function public.import_final_related_diagram_ai_judgment(uuid, jsonb, jsonb, text)
  to authenticated;

-- 固定前の読み取り。行は作らない。関連図本文は返さない。
create or replace function public.classify_final_related_diagram_for_submission(
  p_submission_id uuid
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
  v_sub public.assessment_submissions%rowtype;
  v_m public.assessment_milestones%rowtype;
  v_year integer;
  v_match_count integer;
  v_rd public.related_diagram_records%rowtype;
  v_state text;
  v_fidelity text;
  v_cycle text;
  v_after_submission boolean;
  v_after_deadline boolean;
  v_cards jsonb;
  v_conns jsonb;
  v_nps jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into v_sub
  from public.assessment_submissions
  where id = p_submission_id and organization_id = v_org;
  if not found or v_sub.is_withdrawn then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select * into v_m
  from public.assessment_milestones
  where id = v_sub.assessment_milestone_id;
  if not found or v_m.milestone_type is distinct from 'final' then
    return jsonb_build_object('ok', true, 'link', 'not_final');
  end if;

  select academic_year into v_year
  from public.profiles
  where id = v_sub.student_user_id;
  if v_year is null then
    return jsonb_build_object('ok', true, 'link', 'ambiguous');
  end if;

  select count(*) into v_match_count
  from public.related_diagram_records r
  where r.user_id = v_sub.student_user_id
    and r.organization_id = v_sub.organization_id
    and r.case_id = v_sub.case_id
    and r.academic_year = v_year;

  if v_match_count = 0 then
    return jsonb_build_object('ok', true, 'link', 'not_saved');
  end if;
  if v_match_count > 1 then
    return jsonb_build_object('ok', true, 'link', 'ambiguous');
  end if;

  select * into v_rd
  from public.related_diagram_records r
  where r.user_id = v_sub.student_user_id
    and r.organization_id = v_sub.organization_id
    and r.case_id = v_sub.case_id
    and r.academic_year = v_year;

  if v_rd.assessment_cycle_id is not null
     and v_rd.assessment_cycle_id is distinct from v_sub.assessment_cycle_id then
    return jsonb_build_object('ok', true, 'link', 'cycle_conflict');
  end if;

  v_cycle := case
    when v_rd.assessment_cycle_id is null then 'unspecified'
    else 'same_cycle'
  end;
  v_after_submission := v_rd.updated_at > v_sub.submitted_at;
  v_after_deadline := v_rd.updated_at >= v_m.deadline_at;
  if v_after_deadline then
    v_fidelity := 'latest_head_after_deadline';
  elsif v_after_submission then
    v_fidelity := 'latest_head_after_submission';
  else
    v_fidelity := 'persisted_head_not_after_submission';
  end if;

  v_cards := case
    when jsonb_typeof(v_rd.semantic_graph->'cards') = 'array'
      then v_rd.semantic_graph->'cards' else '[]'::jsonb end;
  v_conns := case
    when jsonb_typeof(v_rd.semantic_graph->'connections') = 'array'
      then v_rd.semantic_graph->'connections' else '[]'::jsonb end;
  v_nps := case
    when jsonb_typeof(v_rd.semantic_graph->'nursingProblems') = 'array'
      then v_rd.semantic_graph->'nursingProblems' else '[]'::jsonb end;

  if jsonb_array_length(v_cards) = 0 and jsonb_array_length(v_conns) = 0 then
    v_state := 'empty';
  elsif not exists (
      select 1 from jsonb_array_elements(v_cards) c
      where c->>'origin' is distinct from 'knowledge_library'
    )
    and not exists (
      select 1 from jsonb_array_elements(v_conns) c
      where c->>'origin' is distinct from 'knowledge_library'
    )
    and jsonb_array_length(v_nps) = 0 then
    v_state := 'initial';
  else
    v_state := 'student_edited';
  end if;

  return jsonb_build_object(
    'ok', true,
    'link', 'ready',
    'diagramState', v_state,
    'fidelity', v_fidelity,
    'cycleMatch', v_cycle,
    'diagramSavedAt', v_rd.updated_at,
    'savedAfterSubmission', v_after_submission,
    'savedAfterDeadline', v_after_deadline
  );
end;
$$;

revoke all on function public.classify_final_related_diagram_for_submission(uuid)
  from public, anon;
grant execute on function public.classify_final_related_diagram_for_submission(uuid)
  to authenticated;

-- エクスポートした事実だけを残す。関連図本文は書かない。
create or replace function public.note_final_related_diagram_ai_export(
  p_capture_id uuid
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
  v_cap public.assessment_final_related_diagram_captures%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select * into v_cap
  from public.assessment_final_related_diagram_captures
  where id = p_capture_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  insert into public.assessment_final_related_diagram_audit_logs (
    organization_id, assessment_submission_id, capture_id, actor_user_id, action, detail
  ) values (
    v_org, v_cap.assessment_submission_id, v_cap.id, v_uid, 'export_ai',
    jsonb_build_object('captureId', v_cap.id)
  );
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.note_final_related_diagram_ai_export(uuid)
  from public, anon;
grant execute on function public.note_final_related_diagram_ai_export(uuid)
  to authenticated;
