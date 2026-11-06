-- =====================================================================
-- Compass Version 2.2
-- 0036_related_diagram_submit_and_review.sql
-- 患者A関連図の提出・教員評価（人間評価のみ。AI / 自由キャンバスは対象外）
-- =====================================================================
-- 方針:
--   ・既存 cycle に milestone_type = related_diagram を追加できる。
--   ・受付ルールは様式提出と同じ（open / opens_at / deadline late pending）。
--   ・提出正本は related_diagram_submissions。様式 assessment_submissions には載せない。
--   ・旧 related_diagram_submissions 行があっても milestone を推測割当しない。
--   ・submit_assessment_submission は related_diagram milestone を DB 側で拒否する。
--   ・本ファイルは作成のみ。Production 適用は行わない。
-- ---------------------------------------------------------------------

-- =====================================================================
-- 1. milestone_type に related_diagram を追加
-- =====================================================================
alter table public.assessment_milestones
  drop constraint if exists assessment_milestones_type_check;
alter table public.assessment_milestones
  add constraint assessment_milestones_type_check check (
    milestone_type in (
      'form2',
      'form3_progress',
      'form3_complete',
      'final',
      'custom',
      'related_diagram'
    )
  );

-- =====================================================================
-- 2. related_diagram_submissions を milestone / timing 対応へ
--    既存行があれば残す。assessment_milestone_id は NULL のまま（推測しない）。
-- =====================================================================
alter table public.related_diagram_submissions
  add column if not exists assessment_milestone_id uuid null
    references public.assessment_milestones(id);

alter table public.related_diagram_submissions
  add column if not exists timing_status text null;

alter table public.related_diagram_submissions
  add column if not exists late_review_status text null;

alter table public.related_diagram_submissions
  add column if not exists late_reviewed_by uuid null
    references auth.users(id);

alter table public.related_diagram_submissions
  add column if not exists late_reviewed_at timestamptz null;

alter table public.related_diagram_submissions
  add column if not exists late_review_note text null;

alter table public.related_diagram_submissions
  drop constraint if exists related_diagram_submissions_related_diagram_id_submission_n_key;

drop index if exists uq_rd_submissions_client_request;

alter table public.related_diagram_submissions
  drop constraint if exists related_diagram_submissions_timing_check;
alter table public.related_diagram_submissions
  add constraint related_diagram_submissions_timing_check check (
    assessment_milestone_id is null
    or (
      timing_status in ('on_time', 'late')
      and (
        (timing_status = 'on_time' and late_review_status is null)
        or (
          timing_status = 'late'
          and late_review_status in ('pending', 'approved', 'rejected')
        )
      )
    )
  );

create unique index if not exists uq_rd_submissions_milestone_student_number
  on public.related_diagram_submissions (
    assessment_milestone_id, student_user_id, submission_number
  )
  where assessment_milestone_id is not null;

create unique index if not exists uq_rd_submissions_milestone_client_request
  on public.related_diagram_submissions (
    assessment_milestone_id, student_user_id, client_request_id
  )
  where assessment_milestone_id is not null
    and client_request_id is not null;

create index if not exists idx_rd_submissions_milestone_student
  on public.related_diagram_submissions (
    assessment_milestone_id, student_user_id, submitted_at desc
  )
  where assessment_milestone_id is not null;

comment on column public.related_diagram_submissions.assessment_milestone_id is
  '提出先 milestone。0036 以降の新規行は必須。既存行は推測で埋めない。';
comment on column public.related_diagram_submissions.timing_status is
  'on_time: submitted_at < deadline_at / late: submitted_at >= deadline_at。新規行のみ。';

-- snapshot 不変。期限後レビュー列だけ更新可。
create or replace function public.reject_related_diagram_submission_snapshot_mutation()
returns trigger
language plpgsql
as $$
begin
  if new.related_diagram_id is distinct from old.related_diagram_id
     or new.organization_id is distinct from old.organization_id
     or new.student_user_id is distinct from old.student_user_id
     or new.academic_year is distinct from old.academic_year
     or new.case_id is distinct from old.case_id
     or new.assessment_cycle_id is distinct from old.assessment_cycle_id
     or new.assessment_milestone_id is distinct from old.assessment_milestone_id
     or new.submission_number is distinct from old.submission_number
     or new.submitted_at is distinct from old.submitted_at
     or new.diagram_snapshot is distinct from old.diagram_snapshot
     or new.form3_snapshot_ref is distinct from old.form3_snapshot_ref
     or new.form3_snapshot is distinct from old.form3_snapshot
     or new.knowledge_snapshot is distinct from old.knowledge_snapshot
     or new.semantic_schema_version is distinct from old.semantic_schema_version
     or new.source_versions is distinct from old.source_versions
     or new.client_request_id is distinct from old.client_request_id
     or new.timing_status is distinct from old.timing_status
  then
    raise exception 'related_diagram_submission_immutable'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_rd_submissions_immutable_snapshot
  on public.related_diagram_submissions;
create trigger trg_rd_submissions_immutable_snapshot
  before update on public.related_diagram_submissions
  for each row execute function public.reject_related_diagram_submission_snapshot_mutation();

-- =====================================================================
-- 3. 様式提出 RPC は related_diagram milestone を拒否（最小変更）
--    既存5種の受付・snapshot・採番・冪等は維持。
-- =====================================================================
create or replace function public.reject_related_diagram_on_assessment_submission()
returns trigger
language plpgsql
as $$
declare
  v_type text;
begin
  select milestone_type into v_type
  from public.assessment_milestones
  where id = new.assessment_milestone_id;

  if v_type = 'related_diagram' then
    raise exception 'related_diagram_milestone_not_allowed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assessment_submissions_reject_related_diagram
  on public.assessment_submissions;
create trigger trg_assessment_submissions_reject_related_diagram
  before insert on public.assessment_submissions
  for each row execute function public.reject_related_diagram_on_assessment_submission();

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

-- =====================================================================
-- 4. 関連図提出 RPC（version 照合・様式3・snapshot・INSERT を同一トランザクション）
-- =====================================================================
create or replace function public.submit_related_diagram_submission(
  p_assessment_milestone_id uuid,
  p_case_id text,
  p_expected_related_diagram_version integer,
  p_expected_form3_version integer default null,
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
  v_year integer;
  v_m public.assessment_milestones%rowtype;
  v_cycle public.assessment_cycles%rowtype;
  v_now timestamptz;
  v_timing text;
  v_late_review text;
  v_next_number integer;
  v_existing public.related_diagram_submissions%rowtype;
  v_row public.related_diagram_submissions%rowtype;
  v_rd public.related_diagram_records%rowtype;
  v_form3 public.form3_records%rowtype;
  v_kg public.related_diagram_knowledge_groups%rowtype;
  v_diagram jsonb;
  v_knowledge jsonb;
  v_used_cards jsonb;
  v_used_conns jsonb;
  v_used_ids jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id, academic_year
    into v_role, v_org, v_year
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is distinct from 'student' or v_org is null or v_year is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_assessment_milestone_id is null
     or p_case_id is null or btrim(p_case_id) = ''
     or p_expected_related_diagram_version is null
     or p_expected_related_diagram_version < 1 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if p_expected_form3_version is not null and p_expected_form3_version < 1 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select * into v_m
  from public.assessment_milestones
  where id = p_assessment_milestone_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', '提出課題が見つかりません');
  end if;

  if v_m.milestone_type is distinct from 'related_diagram' then
    return jsonb_build_object(
      'ok', false,
      'error', 'wrong_milestone_type',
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
    hashtext('rd:' || v_m.id::text || ':' || v_uid::text)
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
    from public.related_diagram_submissions s
    where s.assessment_milestone_id = v_m.id
      and s.student_user_id = v_uid
      and s.organization_id = v_org
      and s.client_request_id = p_client_request_id
    limit 1;

    if found then
      if v_existing.organization_id is distinct from v_org
         or v_existing.student_user_id is distinct from v_uid then
        return jsonb_build_object('ok', false, 'error', 'unauthorized');
      end if;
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

  select * into v_rd
  from public.related_diagram_records
  where user_id = v_uid
    and organization_id = v_org
    and academic_year = v_year
    and case_id = p_case_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'no_related_diagram',
      'message', '関連図が保存されていません。先に保存してください。'
    );
  end if;

  if v_rd.version is distinct from p_expected_related_diagram_version then
    return jsonb_build_object(
      'ok', false,
      'error', 'stale_related_diagram',
      'message', '関連図が更新されています。内容を保存し、提出内容を再確認してください。'
    );
  end if;

  select * into v_form3
  from public.form3_records
  where user_id = v_uid
    and organization_id = v_org
    and case_id = p_case_id
  for update;

  -- 0036 以降の新規提出は保存済み様式3必須。既存の form3_snapshot null 行は削除・補完しない。
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'no_form3',
      'message', '様式3を保存してから、関連図を提出してください。'
    );
  end if;

  if p_expected_form3_version is null
     or p_expected_form3_version is distinct from v_form3.version then
    return jsonb_build_object(
      'ok', false,
      'error', 'stale_form3',
      'message', '様式3が更新されています。提出内容を再確認してください。'
    );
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
  from public.related_diagram_submissions s
  where s.assessment_milestone_id = v_m.id
    and s.student_user_id = v_uid;

  v_kg := null;
  if v_rd.knowledge_group_id is not null and v_rd.knowledge_version is not null then
    select * into v_kg
    from public.related_diagram_knowledge_groups
    where id = v_rd.knowledge_group_id
      and version = v_rd.knowledge_version;
    if not found then
      v_kg := null;
    end if;
  end if;

  select coalesce(jsonb_agg(c), '[]'::jsonb)
    into v_used_cards
  from jsonb_array_elements(coalesce(v_rd.semantic_graph->'cards', '[]'::jsonb)) c
  where c->>'origin' = 'knowledge_library';

  select coalesce(
    jsonb_agg(to_jsonb(c->>'id')),
    '[]'::jsonb
  )
    into v_used_ids
  from jsonb_array_elements(v_used_cards) c;

  select coalesce(jsonb_agg(c), '[]'::jsonb)
    into v_used_conns
  from jsonb_array_elements(coalesce(v_rd.semantic_graph->'connections', '[]'::jsonb)) c
  where c->>'origin' = 'knowledge_library'
    and v_used_ids ? (c->>'sourceCardId')
    and v_used_ids ? (c->>'targetCardId');

  v_knowledge := jsonb_build_object(
    'schema', 'rd.knowledgeSnapshot.v1',
    'knowledgeGroupId', to_jsonb(v_rd.knowledge_group_id),
    'knowledgeVersion', to_jsonb(v_rd.knowledge_version),
    'topicKey', to_jsonb(v_kg.topic_key),
    'title', to_jsonb(v_kg.title),
    'usedCardIds', v_used_ids,
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c->>'id',
        'text', c->>'text',
        'x', coalesce((c->'layout'->>'x')::numeric, 0),
        'y', coalesce((c->'layout'->>'y')::numeric, 0),
        'width', coalesce((c->'layout'->>'width')::numeric, 0),
        'height', coalesce((c->'layout'->>'height')::numeric, 0),
        'zIndex', coalesce((c->'layout'->>'zIndex')::integer, 0)
      ))
      from jsonb_array_elements(v_used_cards) c
    ), '[]'::jsonb),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c->>'id',
        'sourceKnowledgeCardId', c->>'sourceCardId',
        'targetKnowledgeCardId', c->>'targetCardId',
        'relationType', c->>'relationType'
      ))
      from jsonb_array_elements(v_used_conns) c
    ), '[]'::jsonb)
  );

  v_diagram := jsonb_build_object(
    'semanticSchemaVersion', coalesce(v_rd.semantic_graph->>'semanticSchemaVersion', '1'),
    'relatedDiagramId', v_rd.id,
    'caseId', v_rd.case_id,
    'studentRef', v_uid::text,
    'submittedAt', v_now,
    'assessmentCycleId', v_cycle.id,
    'assessmentMilestoneId', v_m.id,
    'knowledgeGroupId', to_jsonb(v_rd.knowledge_group_id),
    'knowledgeVersion', to_jsonb(v_rd.knowledge_version),
    'statusAtSubmit', v_rd.status,
    'relatedDiagramVersion', v_rd.version,
    'canvasSchemaVersion', v_rd.canvas_schema_version,
    'graph', v_rd.semantic_graph,
    'routeScene', to_jsonb(v_rd.route_scene)
  );

  insert into public.related_diagram_submissions (
    related_diagram_id,
    organization_id,
    student_user_id,
    academic_year,
    case_id,
    assessment_cycle_id,
    assessment_milestone_id,
    submission_number,
    submitted_at,
    timing_status,
    late_review_status,
    diagram_snapshot,
    form3_snapshot_ref,
    form3_snapshot,
    knowledge_snapshot,
    semantic_schema_version,
    source_versions,
    client_request_id
  ) values (
    v_rd.id,
    v_org,
    v_uid,
    v_year,
    p_case_id,
    v_cycle.id,
    v_m.id,
    v_next_number,
    v_now,
    v_timing,
    v_late_review,
    v_diagram,
    case when v_form3.id is null then null
         else v_form3.id::text || ':v' || v_form3.version::text
    end,
    v_form3.payload,
    v_knowledge,
    coalesce(v_rd.semantic_graph->>'semanticSchemaVersion', '1'),
    jsonb_build_object(
      'relatedDiagram', v_rd.version,
      'form3', to_jsonb(v_form3.version),
      'knowledgeVersion', to_jsonb(v_rd.knowledge_version)
    ),
    nullif(btrim(coalesce(p_client_request_id, '')), '')
  )
  returning * into v_row;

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
    'deadlineAt', v_m.deadline_at,
    'sourceVersions', v_row.source_versions
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
end;
$$;

revoke all on function public.submit_related_diagram_submission(uuid, text, integer, integer, text)
  from public;
revoke all on function public.submit_related_diagram_submission(uuid, text, integer, integer, text)
  from anon;
grant execute on function public.submit_related_diagram_submission(uuid, text, integer, integer, text)
  to authenticated;

comment on function public.submit_related_diagram_submission(uuid, text, integer, integer, text) is
  '関連図提出。draft/form3 を FOR UPDATE し version 照合と snapshot INSERT を同一トランザクションで行う。';

-- =====================================================================
-- 5. 評価候補 VIEW・期限後レビュー
-- =====================================================================
create or replace view public.related_diagram_evaluation_candidates
with (security_invoker = true)
as
select distinct on (s.assessment_milestone_id, s.student_user_id)
  s.assessment_milestone_id,
  s.assessment_cycle_id,
  s.student_user_id,
  s.organization_id,
  s.case_id,
  s.id as submission_id,
  s.submission_number,
  s.submitted_at,
  s.timing_status,
  s.late_review_status
from public.related_diagram_submissions s
where s.assessment_milestone_id is not null
  and (
    (s.timing_status = 'late' and s.late_review_status = 'approved')
    or s.timing_status = 'on_time'
  )
order by
  s.assessment_milestone_id,
  s.student_user_id,
  case
    when s.timing_status = 'late' and s.late_review_status = 'approved' then 0
    when s.timing_status = 'on_time' then 1
    else 2
  end,
  s.submission_number desc,
  s.submitted_at desc,
  s.id desc;

comment on view public.related_diagram_evaluation_candidates is
  '関連図 学生×milestone の評価候補。承認済み期限後最新 → 期限内最新。pending/rejected 除外。';

grant select on public.related_diagram_evaluation_candidates to authenticated;

create or replace function public.review_late_related_diagram_submission(
  p_submission_id uuid,
  p_decision text,
  p_note text default null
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
  v_note text;
  v_sub public.related_diagram_submissions%rowtype;
  v_updated int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id into v_role, v_org
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is null or v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected')
     or p_submission_id is null then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and char_length(v_note) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'validation', 'message', 'note_too_long');
  end if;

  select * into v_sub
  from public.related_diagram_submissions
  where id = p_submission_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_sub.organization_id is distinct from v_org then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  -- 提出 INSERT / 評価確定と同じキー。承認変更と確定・再提出を直列化する。
  if v_sub.assessment_milestone_id is not null then
    perform pg_advisory_xact_lock(
      hashtext('rd:' || v_sub.assessment_milestone_id::text || ':' || v_sub.student_user_id::text)
    );
    select * into v_sub
    from public.related_diagram_submissions
    where id = p_submission_id
    for update;
  end if;

  if v_sub.timing_status is distinct from 'late'
     or v_sub.late_review_status is distinct from 'pending' then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'message', 'already_reviewed');
  end if;

  update public.related_diagram_submissions
  set
    late_review_status = p_decision,
    late_reviewed_at = now(),
    late_reviewed_by = v_uid,
    late_review_note = coalesce(v_note, '')
  where id = p_submission_id
    and timing_status = 'late'
    and late_review_status = 'pending';

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'message', 'already_reviewed');
  end if;

  return jsonb_build_object(
    'ok', true,
    'submissionId', p_submission_id,
    'decision', p_decision,
    'submissionNumber', v_sub.submission_number
  );
end;
$$;

revoke all on function public.review_late_related_diagram_submission(uuid, text, text)
  from public;
revoke all on function public.review_late_related_diagram_submission(uuid, text, text)
  from anon;
grant execute on function public.review_late_related_diagram_submission(uuid, text, text)
  to authenticated;

-- =====================================================================
-- 6. related_diagram_reviews（学生 SELECT なし。private_note は返却 RPC に出さない）
-- =====================================================================
create table if not exists public.related_diagram_reviews (
  id                          uuid primary key default gen_random_uuid(),
  organization_id             uuid not null references public.organizations(id),
  assessment_cycle_id         uuid not null references public.assessment_cycles(id),
  assessment_milestone_id     uuid not null references public.assessment_milestones(id),
  student_user_id             uuid not null references auth.users(id),
  related_diagram_submission_id uuid not null
    references public.related_diagram_submissions(id),
  status                      text not null default 'draft',
  rubric_scores               jsonb not null default '{}'::jsonb,
  overall_comment             text not null default '',
  strengths_comment           text not null default '',
  next_steps_comment          text not null default '',
  missing_information_comment text not null default '',
  private_note                text not null default '',
  created_at                  timestamptz not null default now(),
  created_by                  uuid not null references auth.users(id),
  updated_at                  timestamptz not null default now(),
  updated_by                  uuid not null references auth.users(id),
  completed_at                timestamptz null,
  completed_by                uuid null references auth.users(id),
  reopened_at                 timestamptz null,
  reopened_by                 uuid null references auth.users(id),
  returned_at                 timestamptz null,
  returned_by                 uuid null references auth.users(id),
  return_revoked_at           timestamptz null,
  return_revoked_by           uuid null references auth.users(id),
  return_revoke_reason        text null,
  constraint related_diagram_reviews_status_check check (
    status in ('draft', 'completed')
  ),
  constraint related_diagram_reviews_submission_unique
    unique (related_diagram_submission_id),
  constraint related_diagram_reviews_return_revoke_consistency check (
    (return_revoked_at is null and return_revoked_by is null)
    or (return_revoked_at is not null and returned_at is not null)
  )
);

create index if not exists idx_rd_reviews_org_milestone
  on public.related_diagram_reviews (organization_id, assessment_milestone_id);

create index if not exists idx_rd_reviews_student
  on public.related_diagram_reviews (student_user_id, assessment_milestone_id);

drop trigger if exists trg_rd_reviews_updated_at on public.related_diagram_reviews;
create trigger trg_rd_reviews_updated_at
  before update on public.related_diagram_reviews
  for each row execute function public.set_updated_at();

comment on table public.related_diagram_reviews is
  '関連図教員評価。1 submission = 1 review。学生は SELECT 不可。識別情報は作成後不変。';
comment on column public.related_diagram_reviews.private_note is
  '教員内部メモ。学生返却 RPC に含めない。Action は下書き保存と確定時のみ更新。確定後は DB でも変更不可。';

create or replace function public.enforce_related_diagram_review_complete()
returns trigger
language plpgsql
as $$
declare
  v_rd1 integer;
  v_rd2 integer;
  v_rd3 integer;
  v_rd4 integer;
  v_overall integer;
  v_sub public.related_diagram_submissions%rowtype;
  v_candidate_id uuid;
  v_old_returned boolean;
  v_new_returned boolean;
  v_is_publish boolean;
  v_is_revoke boolean;
begin
  -- 1. 提出との識別情報一致。下書きを含む INSERT/UPDATE の全状態。
  select * into v_sub
  from public.related_diagram_submissions
  where id = new.related_diagram_submission_id;

  if not found
     or v_sub.organization_id is distinct from new.organization_id
     or v_sub.student_user_id is distinct from new.student_user_id
     or v_sub.assessment_cycle_id is distinct from new.assessment_cycle_id
     or v_sub.assessment_milestone_id is distinct from new.assessment_milestone_id
  then
    raise exception 'related_diagram_review_identity_mismatch'
      using errcode = 'check_violation';
  end if;

  -- 2. 作成後の識別情報は不変。旧評価の別提出付け替えを拒否。
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.related_diagram_submission_id is distinct from old.related_diagram_submission_id
       or new.student_user_id is distinct from old.student_user_id
       or new.organization_id is distinct from old.organization_id
       or new.assessment_cycle_id is distinct from old.assessment_cycle_id
       or new.assessment_milestone_id is distinct from old.assessment_milestone_id
       or new.created_at is distinct from old.created_at
       or new.created_by is distinct from old.created_by
    then
      raise exception 'related_diagram_review_identity_immutable'
        using errcode = 'check_violation';
    end if;
  end if;

  v_new_returned := new.returned_at is not null and new.return_revoked_at is null;
  v_old_returned := tg_op = 'UPDATE'
    and old.returned_at is not null
    and old.return_revoked_at is null;

  -- 4. 下書きは公開できない。公開列のセットを拒否。
  if new.status is distinct from 'completed' then
    if new.returned_at is not null
       or new.returned_by is not null
       or new.return_revoked_at is not null
       or new.return_revoked_by is not null
       or coalesce(btrim(new.return_revoke_reason), '') <> ''
    then
      raise exception 'related_diagram_review_publish_invalid'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  -- 確定行の採点条件は常に見る（公開・取消でも確定内容が残っていること）。
  begin
    v_rd1 := (new.rubric_scores->>'rd1_form3_continuity')::integer;
    v_rd2 := (new.rubric_scores->>'rd2_relation_validity')::integer;
    v_rd3 := (new.rubric_scores->>'rd3_cross_pattern_integration')::integer;
    v_rd4 := (new.rubric_scores->>'rd4_nursing_problem_focus')::integer;
    v_overall := (new.rubric_scores->>'overall_level')::integer;
  exception
    when others then
      raise exception 'related_diagram_review_incomplete'
        using errcode = 'check_violation';
  end;

  if v_rd1 is null or v_rd1 < 1 or v_rd1 > 5
     or v_rd2 is null or v_rd2 < 1 or v_rd2 > 5
     or v_rd3 is null or v_rd3 < 1 or v_rd3 > 5
     or v_rd4 is null or v_rd4 < 1 or v_rd4 > 5
     or v_overall is null or v_overall < 1 or v_overall > 5 then
    raise exception 'related_diagram_review_incomplete'
      using errcode = 'check_violation';
  end if;

  if v_overall >= 4 and (v_rd3 < 3 or v_rd4 < 3) then
    raise exception 'related_diagram_review_level_gate'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' then
    if v_new_returned or new.returned_at is not null then
      raise exception 'related_diagram_review_publish_invalid'
        using errcode = 'check_violation';
    end if;
  else
    if old.status = 'completed' then
      -- 3. 確定済みの点数・公開コメント・内部メモは変更不可。
      --    内部メモは Action と同じく下書き保存と確定時のみ。確定後は不可。
      if new.status is distinct from 'completed'
         or new.rubric_scores is distinct from old.rubric_scores
         or new.overall_comment is distinct from old.overall_comment
         or new.strengths_comment is distinct from old.strengths_comment
         or new.next_steps_comment is distinct from old.next_steps_comment
         or new.missing_information_comment is distinct from old.missing_information_comment
         or new.private_note is distinct from old.private_note
         or new.completed_at is distinct from old.completed_at
         or new.completed_by is distinct from old.completed_by
      then
        raise exception 'related_diagram_review_completed_immutable'
          using errcode = 'check_violation';
      end if;

      v_is_publish := (not v_old_returned)
        and v_new_returned
        and new.returned_by is not null
        and new.return_revoked_at is null
        and new.return_revoked_by is null
        and coalesce(btrim(new.return_revoke_reason), '') = '';

      v_is_revoke := v_old_returned
        and new.returned_at is not null
        and new.return_revoked_at is not null
        and new.return_revoked_by is not null
        and coalesce(btrim(new.return_revoke_reason), '') <> '';

      -- 識別情報・確定内容・公開状態を検証したあと、候補の再検証だけ省略する。
      -- 再提出で旧評価を無効化しない。
      if v_is_publish or v_is_revoke then
        return new;
      end if;

      if v_old_returned then
        raise exception 'related_diagram_review_revoke_invalid'
          using errcode = 'check_violation';
      end if;

      raise exception 'related_diagram_review_publish_invalid'
        using errcode = 'check_violation';
    end if;

    -- 下書きからの確定と同時公開はしない。
    if v_new_returned or new.returned_at is not null then
      raise exception 'related_diagram_review_publish_invalid'
        using errcode = 'check_violation';
    end if;
  end if;

  -- 新規確定だけ候補を検証する。提出 INSERT と同じ advisory キー。
  perform pg_advisory_xact_lock(
    hashtext('rd:' || new.assessment_milestone_id::text || ':' || new.student_user_id::text)
  );

  select * into v_sub
  from public.related_diagram_submissions
  where id = new.related_diagram_submission_id
  for update;

  if not found
     or v_sub.organization_id is distinct from new.organization_id
     or v_sub.student_user_id is distinct from new.student_user_id
     or v_sub.assessment_cycle_id is distinct from new.assessment_cycle_id
     or v_sub.assessment_milestone_id is distinct from new.assessment_milestone_id
  then
    raise exception 'related_diagram_review_identity_mismatch'
      using errcode = 'check_violation';
  end if;

  select c.submission_id into v_candidate_id
  from public.related_diagram_evaluation_candidates c
  where c.assessment_milestone_id = new.assessment_milestone_id
    and c.student_user_id = new.student_user_id
    and c.organization_id = new.organization_id;

  if v_candidate_id is distinct from new.related_diagram_submission_id then
    raise exception 'related_diagram_review_not_candidate'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_rd_reviews_complete_gate
  on public.related_diagram_reviews;
create trigger trg_rd_reviews_complete_gate
  before insert or update on public.related_diagram_reviews
  for each row execute function public.enforce_related_diagram_review_complete();

comment on function public.enforce_related_diagram_review_complete() is
  '関連図評価の識別一致・識別不変・確定内容不変・公開/取消条件。候補再検証は新規確定時のみ。内部メモは確定後変更不可。';

alter table public.related_diagram_reviews enable row level security;

drop policy if exists related_diagram_reviews_select_staff
  on public.related_diagram_reviews;
create policy related_diagram_reviews_select_staff
  on public.related_diagram_reviews
  for select
  to authenticated
  using (
    public.is_staff()
    and organization_id = public.current_organization_id()
  );

drop policy if exists related_diagram_reviews_insert_staff
  on public.related_diagram_reviews;
create policy related_diagram_reviews_insert_staff
  on public.related_diagram_reviews
  for insert
  to authenticated
  with check (
    public.is_staff()
    and organization_id = public.current_organization_id()
    and created_by = auth.uid()
  );

drop policy if exists related_diagram_reviews_update_staff
  on public.related_diagram_reviews;
create policy related_diagram_reviews_update_staff
  on public.related_diagram_reviews
  for update
  to authenticated
  using (
    public.is_staff()
    and organization_id = public.current_organization_id()
  )
  with check (
    public.is_staff()
    and organization_id = public.current_organization_id()
  );

revoke all on public.related_diagram_reviews from public;
revoke all on public.related_diagram_reviews from anon;
grant select, insert, update on public.related_diagram_reviews to authenticated;
grant all on public.related_diagram_reviews to service_role;

-- =====================================================================
-- 7. 学生返却閲覧 RPC（private_note 非含有）
-- =====================================================================
create or replace function public.list_my_returned_related_diagram_reviews()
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
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is distinct from 'student' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'reviewId', x.review_id,
        'cycleTitle', x.cycle_title,
        'milestoneTitle', x.milestone_title,
        'evaluationType', x.evaluation_type,
        'submissionNumber', x.submission_number,
        'latestSubmissionNumber', x.latest_submission_number,
        'isLatestSubmission', x.is_latest_submission,
        'returnedAt', x.returned_at
      )
      order by x.returned_at desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select
      r.id as review_id,
      c.title as cycle_title,
      m.title as milestone_title,
      m.evaluation_type,
      s.submission_number,
      (
        select max(s2.submission_number)
        from public.related_diagram_submissions s2
        where s2.assessment_milestone_id = s.assessment_milestone_id
          and s2.student_user_id = s.student_user_id
      ) as latest_submission_number,
      (
        s.submission_number = (
          select max(s2.submission_number)
          from public.related_diagram_submissions s2
          where s2.assessment_milestone_id = s.assessment_milestone_id
            and s2.student_user_id = s.student_user_id
        )
      ) as is_latest_submission,
      r.returned_at
    from public.related_diagram_reviews r
    join public.related_diagram_submissions s
      on s.id = r.related_diagram_submission_id
    join public.assessment_milestones m
      on m.id = r.assessment_milestone_id
    join public.assessment_cycles c
      on c.id = r.assessment_cycle_id
    where r.student_user_id = v_uid
      and r.organization_id = v_org
      and s.student_user_id = v_uid
      and s.organization_id = v_org
      and r.returned_at is not null
      and r.return_revoked_at is null
      and r.status = 'completed'
  ) x;

  return jsonb_build_object('ok', true, 'items', v_items);
end;
$$;

create or replace function public.get_my_returned_related_diagram_review(
  p_review_id uuid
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
  v_row record;
  v_scores jsonb;
  v_total integer;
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

  if p_review_id is null then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select
    r.id as review_id,
    c.title as cycle_title,
    m.title as milestone_title,
    m.evaluation_type,
    s.submission_number,
    (
      select max(s2.submission_number)
      from public.related_diagram_submissions s2
      where s2.assessment_milestone_id = s.assessment_milestone_id
        and s2.student_user_id = s.student_user_id
    ) as latest_submission_number,
    (
      s.submission_number = (
        select max(s2.submission_number)
        from public.related_diagram_submissions s2
        where s2.assessment_milestone_id = s.assessment_milestone_id
          and s2.student_user_id = s.student_user_id
      )
    ) as is_latest_submission,
    r.returned_at,
    r.rubric_scores,
    r.overall_comment,
    r.strengths_comment,
    r.next_steps_comment,
    r.missing_information_comment
  into v_row
  from public.related_diagram_reviews r
  join public.related_diagram_submissions s
    on s.id = r.related_diagram_submission_id
  join public.assessment_milestones m
    on m.id = r.assessment_milestone_id
  join public.assessment_cycles c
    on c.id = r.assessment_cycle_id
  where r.id = p_review_id
    and r.student_user_id = v_uid
    and r.organization_id = v_org
    and s.student_user_id = v_uid
    and s.organization_id = v_org
    and r.returned_at is not null
    and r.return_revoked_at is null
    and r.status = 'completed';

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  v_scores := jsonb_build_object(
    'rd1_form3_continuity', v_row.rubric_scores->'rd1_form3_continuity',
    'rd2_relation_validity', v_row.rubric_scores->'rd2_relation_validity',
    'rd3_cross_pattern_integration', v_row.rubric_scores->'rd3_cross_pattern_integration',
    'rd4_nursing_problem_focus', v_row.rubric_scores->'rd4_nursing_problem_focus'
  );
  begin
    v_total :=
      (v_row.rubric_scores->>'rd1_form3_continuity')::integer
      + (v_row.rubric_scores->>'rd2_relation_validity')::integer
      + (v_row.rubric_scores->>'rd3_cross_pattern_integration')::integer
      + (v_row.rubric_scores->>'rd4_nursing_problem_focus')::integer;
  exception
    when others then
      v_total := null;
  end;

  return jsonb_build_object(
    'ok', true,
    'review', jsonb_build_object(
      'reviewId', v_row.review_id,
      'cycleTitle', v_row.cycle_title,
      'milestoneTitle', v_row.milestone_title,
      'evaluationType', v_row.evaluation_type,
      'submissionNumber', v_row.submission_number,
      'latestSubmissionNumber', v_row.latest_submission_number,
      'isLatestSubmission', to_jsonb(v_row.is_latest_submission),
      'returnedAt', v_row.returned_at,
      'rubricScores', v_scores,
      'diagnosticTotal', to_jsonb(v_total),
      'overallLevel', v_row.rubric_scores->'overall_level',
      'overallComment', v_row.overall_comment,
      'strengthsComment', v_row.strengths_comment,
      'nextStepsComment', v_row.next_steps_comment,
      'missingInformationComment', v_row.missing_information_comment
    )
  );
end;
$$;

revoke all on function public.list_my_returned_related_diagram_reviews() from public;
revoke all on function public.list_my_returned_related_diagram_reviews() from anon;
grant execute on function public.list_my_returned_related_diagram_reviews() to authenticated;

revoke all on function public.get_my_returned_related_diagram_review(uuid) from public;
revoke all on function public.get_my_returned_related_diagram_review(uuid) from anon;
grant execute on function public.get_my_returned_related_diagram_review(uuid) to authenticated;

comment on function public.list_my_returned_related_diagram_reviews() is
  '学生: 自分への返却済み関連図評価一覧。内部メモは返さない。';
comment on function public.get_my_returned_related_diagram_review(uuid) is
  '学生: 返却済み関連図評価詳細。内部メモは返さない。総合レベルは合計から算出しない。';

