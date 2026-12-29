-- =====================================================================
-- 0040_unsubmitted_final_evaluation_material.sql
-- 未提出の学生について、保存済みの学習資料を教員取得の評価資料として固定する。
-- 学生の提出記録は作らない。既存の提出・関連図固定・様式評価は変更しない。
-- =====================================================================

create table if not exists public.assessment_unsubmitted_evaluation_materials (
  id                         uuid primary key default gen_random_uuid(),
  organization_id            uuid not null references public.organizations(id),
  assessment_milestone_id    uuid not null references public.assessment_milestones(id),
  assessment_cycle_id        uuid not null references public.assessment_cycles(id),
  student_user_id            uuid not null references auth.users(id),
  academic_year              integer not null,
  case_id                    text not null,
  capture_kind               text not null default 'teacher_capture_unsubmitted',
  captured_at                timestamptz not null default now(),
  captured_by                uuid not null references auth.users(id),
  form2_version              integer null,
  form2_saved_at             timestamptz null,
  form2_snapshot             jsonb null,
  form3_version              integer null,
  form3_saved_at             timestamptz null,
  form3_snapshot             jsonb null,
  information_cards          jsonb not null default '[]'::jsonb,
  evidence_links             jsonb not null default '[]'::jsonb,
  patient_understanding      jsonb null,
  patient_understanding_saved_at timestamptz null,
  related_diagram_id         uuid null,
  related_diagram_version    integer null,
  diagram_saved_at           timestamptz null,
  diagram_snapshot           jsonb null,
  knowledge_snapshot         jsonb null,
  artifact_status            jsonb not null,
  created_at                 timestamptz not null default now(),
  unique (assessment_milestone_id, student_user_id),
  constraint unsubmitted_material_kind_check
    check (capture_kind = 'teacher_capture_unsubmitted')
);

create table if not exists public.assessment_final_combined_ai_exports (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id),
  assessment_milestone_id  uuid not null references public.assessment_milestones(id),
  exported_by              uuid not null references auth.users(id),
  exported_at              timestamptz not null default now(),
  target_count             integer not null,
  manifest                 jsonb not null
);

create table if not exists public.assessment_final_combined_ai_staging (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id),
  assessment_milestone_id  uuid not null references public.assessment_milestones(id),
  export_id                uuid not null references public.assessment_final_combined_ai_exports(id),
  anonymous_eval_id        text not null,
  assessment_submission_id uuid null references public.assessment_submissions(id),
  unsubmitted_material_id  uuid null references public.assessment_unsubmitted_evaluation_materials(id),
  normalized_result        jsonb not null,
  result_hash              text not null,
  status                   text not null default 'candidate',
  disposition              text not null default 'pending',
  teacher_note             text not null default '',
  imported_by              uuid not null references auth.users(id),
  imported_at              timestamptz not null default now(),
  unique (export_id, anonymous_eval_id),
  constraint combined_ai_status_check check (status = 'candidate'),
  constraint combined_ai_disposition_check
    check (disposition in ('pending', 'accepted', 'declined')),
  constraint combined_ai_target_check check (
    (assessment_submission_id is not null and unsubmitted_material_id is null)
    or (assessment_submission_id is null and unsubmitted_material_id is not null)
  )
);

alter table public.assessment_unsubmitted_evaluation_materials enable row level security;
alter table public.assessment_final_combined_ai_exports enable row level security;
alter table public.assessment_final_combined_ai_staging enable row level security;

drop policy if exists unsubmitted_materials_select_staff
  on public.assessment_unsubmitted_evaluation_materials;
create policy unsubmitted_materials_select_staff
  on public.assessment_unsubmitted_evaluation_materials
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());

drop policy if exists combined_ai_staging_select_staff
  on public.assessment_final_combined_ai_staging;
create policy combined_ai_staging_select_staff
  on public.assessment_final_combined_ai_staging
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());

revoke all on public.assessment_unsubmitted_evaluation_materials from public, anon;
revoke all on public.assessment_final_combined_ai_exports from public, anon;
revoke all on public.assessment_final_combined_ai_staging from public, anon;
grant select on public.assessment_final_combined_ai_exports to authenticated;

drop policy if exists combined_ai_exports_select_staff
  on public.assessment_final_combined_ai_exports;
create policy combined_ai_exports_select_staff
  on public.assessment_final_combined_ai_exports
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());
grant select on public.assessment_unsubmitted_evaluation_materials to authenticated;
grant select on public.assessment_final_combined_ai_staging to authenticated;

create or replace function public.capture_unsubmitted_evaluation_material(
  p_milestone_id uuid,
  p_student_id uuid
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
  v_case text;
  v_year integer;
  v_student_role text;
  v_active boolean;
  v_excluded boolean;
  v_student_org uuid;
  v_existing uuid;
  v_form2 public.form2_records%rowtype;
  v_form3 public.form3_records%rowtype;
  v_rd public.related_diagram_records%rowtype;
  v_cards jsonb;
  v_evidence jsonb;
  v_understanding jsonb;
  v_understanding_at timestamptz;
  v_status jsonb;
  v_id uuid;
  v_diagram_ok boolean := false;
  v_diagram_status text := 'not_saved';
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into v_m from public.assessment_milestones
  where id = p_milestone_id and organization_id = v_org;
  if not found or v_m.milestone_type is distinct from 'final' then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;
  select case_id into v_case from public.assessment_cycles
  where id = v_m.assessment_cycle_id and organization_id = v_org;

  select role, is_active, exclude_from_assessment, organization_id, academic_year
    into v_student_role, v_active, v_excluded, v_student_org, v_year
  from public.profiles where id = p_student_id;
  if v_student_role is distinct from 'student' or v_active is distinct from true
     or v_student_org is distinct from v_org or v_year is null then
    return jsonb_build_object('ok', false, 'error', 'student_mismatch');
  end if;
  if v_excluded then
    return jsonb_build_object('ok', false, 'error', 'excluded');
  end if;
  if exists (
    select 1 from public.assessment_submissions s
    where s.assessment_milestone_id = v_m.id
      and s.student_user_id = p_student_id
      and s.is_withdrawn = false
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end if;

  select id into v_existing
  from public.assessment_unsubmitted_evaluation_materials
  where assessment_milestone_id = v_m.id and student_user_id = p_student_id;
  if found then
    return jsonb_build_object('ok', true, 'alreadyCaptured', true, 'materialId', v_existing);
  end if;

  select * into v_form2 from public.form2_records
  where user_id = p_student_id and organization_id = v_org
    and academic_year = v_year and case_id = v_case;
  select * into v_form3 from public.form3_records
  where user_id = p_student_id and organization_id = v_org
    and academic_year = v_year and case_id = v_case;
  select * into v_rd from public.related_diagram_records
  where user_id = p_student_id and organization_id = v_org
    and academic_year = v_year and case_id = v_case;
  if found then
    if v_rd.assessment_cycle_id is null
       or v_rd.assessment_cycle_id = v_m.assessment_cycle_id then
      v_diagram_ok := true;
      v_diagram_status := 'saved';
    else
      v_diagram_status := 'cycle_conflict';
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'content', c.content, 'sourceType', c.source_type,
    'sourceLabel', c.source_label, 'category', c.category,
    'note', c.note, 'updatedAt', c.updated_at
  ) order by c.sort_order, c.created_at), '[]'::jsonb)
  into v_cards
  from public.information_cards c
  where c.user_id = p_student_id and c.organization_id = v_org
    and c.academic_year = v_year and c.case_id = v_case and c.deleted_at is null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'fieldKey', e.form2_field_key, 'cardId', e.evidence_id, 'createdAt', e.created_at
  )), '[]'::jsonb)
  into v_evidence
  from public.form2_evidence_links e
  where e.user_id = p_student_id and e.organization_id = v_org
    and e.academic_year = v_year and e.case_id = v_case;

  select jsonb_build_object('overviewText', p.overview_text, 'patientId', p.patient_id), p.updated_at
    into v_understanding, v_understanding_at
  from public.patient_understanding_records p
  where p.user_id = p_student_id and p.organization_id = v_org
    and p.academic_year = v_year and p.case_id = v_case;

  v_status := jsonb_build_object(
    'label', '教員取得・未提出者評価資料',
    'submitted', false,
    'form2', case when v_form2.id is null then 'not_saved' else 'saved' end,
    'form3', case when v_form3.id is null then 'not_saved' else 'saved' end,
    'informationCards', case when jsonb_array_length(v_cards) = 0 then 'not_saved' else 'saved' end,
    'evidence', case when jsonb_array_length(v_evidence) = 0 then 'not_saved' else 'saved' end,
    'patientUnderstanding', case when v_understanding is null then 'not_saved' else 'saved' end,
    'relatedDiagram', v_diagram_status
  );

  insert into public.assessment_unsubmitted_evaluation_materials (
    organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id,
    academic_year, case_id, captured_by,
    form2_version, form2_saved_at, form2_snapshot,
    form3_version, form3_saved_at, form3_snapshot,
    information_cards, evidence_links,
    patient_understanding, patient_understanding_saved_at,
    related_diagram_id, related_diagram_version, diagram_saved_at, diagram_snapshot,
    knowledge_snapshot, artifact_status
  ) values (
    v_org, v_m.id, v_m.assessment_cycle_id, p_student_id, v_year, v_case, v_uid,
    v_form2.version, v_form2.updated_at, v_form2.payload,
    v_form3.version, v_form3.updated_at, v_form3.payload,
    v_cards, v_evidence,
    v_understanding, v_understanding_at,
    case when v_diagram_ok then v_rd.id else null end,
    case when v_diagram_ok then v_rd.version else null end,
    case when v_diagram_ok then v_rd.updated_at else null end,
    case when v_diagram_ok then jsonb_build_object(
      'graph', v_rd.semantic_graph, 'routeScene', v_rd.route_scene,
      'relatedDiagramVersion', v_rd.version, 'savedAt', v_rd.updated_at
    ) else null end,
    case when v_diagram_ok then jsonb_build_object(
      'knowledgeGroupId', v_rd.knowledge_group_id,
      'knowledgeVersion', v_rd.knowledge_version
    ) else null end,
    v_status
  ) returning id into v_id;

  return jsonb_build_object(
    'ok', true, 'alreadyCaptured', false, 'materialId', v_id, 'artifactStatus', v_status
  );
end;
$$;

revoke all on function public.capture_unsubmitted_evaluation_material(uuid, uuid) from public, anon;
grant execute on function public.capture_unsubmitted_evaluation_material(uuid, uuid) to authenticated;

create or replace function public.final_combined_ai_section_scores_unsaved(p_section jsonb)
returns boolean
language sql
immutable
as $$
  select p_section is not null
    and p_section->>'status' = 'unevaluable'
    and (
      p_section ? 'items'
      or p_section ? 'level'
      or p_section ? 'dimensionFindings'
      or p_section ? 'score'
    );
$$;

create or replace function public.final_combined_ai_scores_unsaved(p_result jsonb, p_target jsonb)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  v_submission uuid := nullif(p_target->>'submissionId', '')::uuid;
  v_material uuid := nullif(p_target->>'materialId', '')::uuid;
  v_snapshot jsonb;
  v_status jsonb;
  v_form3_saved boolean := false;
  v_diagram_saved boolean := false;
begin
  if public.final_combined_ai_section_scores_unsaved(p_result->'form2')
     or public.final_combined_ai_section_scores_unsaved(p_result->'form3')
     or public.final_combined_ai_section_scores_unsaved(p_result->'relatedDiagram') then
    return true;
  end if;

  if v_material is not null then
    select artifact_status into v_status
    from public.assessment_unsubmitted_evaluation_materials
    where id = v_material;
    v_form3_saved := coalesce(v_status->>'form3', 'not_saved') = 'saved';
    v_diagram_saved := coalesce(v_status->>'relatedDiagram', 'not_saved') = 'saved';
  elsif v_submission is not null then
    select snapshot into v_snapshot
    from public.assessment_submissions
    where id = v_submission;
    v_form3_saved := v_snapshot ? 'form3' and jsonb_typeof(v_snapshot->'form3') = 'object';
    v_diagram_saved := exists (
      select 1 from public.assessment_final_related_diagram_captures
      where assessment_submission_id = v_submission
    );
  end if;

  if not v_form3_saved and (
    p_result->'form3'->>'status' = 'saved'
    or p_result->'form3' ? 'items'
    or p_result->'form3' ? 'score'
  ) then
    return true;
  end if;
  if not v_diagram_saved and (
    p_result->'relatedDiagram'->>'status' = 'saved'
    or p_result->'relatedDiagram' ? 'level'
    or p_result->'relatedDiagram' ? 'dimensionFindings'
    or p_result->'relatedDiagram' ? 'score'
  ) then
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public.final_combined_ai_section_scores_unsaved(jsonb) from public, anon;
revoke all on function public.final_combined_ai_scores_unsaved(jsonb, jsonb) from public, anon;

create or replace function public.record_final_combined_ai_export(
  p_milestone_id uuid,
  p_manifest jsonb,
  p_target_count integer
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
  if p_target_count is null or p_target_count < 1
     or jsonb_typeof(p_manifest) is distinct from 'array'
     or jsonb_array_length(p_manifest) is distinct from p_target_count then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if not exists (
    select 1 from public.assessment_milestones
    where id = p_milestone_id and organization_id = v_org and milestone_type = 'final'
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_final');
  end if;

  declare
    v_item jsonb;
    v_anon text;
    v_submission uuid;
    v_material uuid;
    v_student uuid;
    v_row_org uuid;
    v_row_milestone uuid;
    v_withdrawn boolean;
    v_student_org uuid;
    v_student_role text;
    v_student_active boolean;
    v_excluded boolean;
    v_seen_ids text[] := array[]::text[];
    v_seen_students uuid[] := array[]::uuid[];
  begin
    for v_item in select value from jsonb_array_elements(p_manifest)
    loop
      v_anon := v_item->>'anonymousEvalId';
      if v_anon is null or v_anon = '' or v_anon = any (v_seen_ids) then
        return jsonb_build_object('ok', false, 'error', 'duplicate_or_missing_id');
      end if;
      v_seen_ids := v_seen_ids || v_anon;
      v_submission := nullif(v_item->>'submissionId', '')::uuid;
      v_material := nullif(v_item->>'materialId', '')::uuid;
      if (v_submission is null) = (v_material is null) then
        return jsonb_build_object('ok', false, 'error', 'validation');
      end if;

      if v_submission is not null then
        select s.student_user_id, s.organization_id, s.assessment_milestone_id, s.is_withdrawn
          into v_student, v_row_org, v_row_milestone, v_withdrawn
        from public.assessment_submissions s
        where s.id = v_submission;
        if not found or v_withdrawn or v_row_org is distinct from v_org
           or v_row_milestone is distinct from p_milestone_id then
          return jsonb_build_object('ok', false, 'error', 'manifest_mismatch');
        end if;
      else
        select m.student_user_id, m.organization_id, m.assessment_milestone_id
          into v_student, v_row_org, v_row_milestone
        from public.assessment_unsubmitted_evaluation_materials m
        where m.id = v_material;
        if not found or v_row_org is distinct from v_org
           or v_row_milestone is distinct from p_milestone_id then
          return jsonb_build_object('ok', false, 'error', 'manifest_mismatch');
        end if;
        if exists (
          select 1 from public.assessment_submissions s
          where s.assessment_milestone_id = p_milestone_id
            and s.student_user_id = v_student
            and s.is_withdrawn = false
        ) then
          return jsonb_build_object('ok', false, 'error', 'overlap');
        end if;
      end if;

      select organization_id, role, is_active, exclude_from_assessment
        into v_student_org, v_student_role, v_student_active, v_excluded
      from public.profiles where id = v_student;
      if not found or v_student_org is distinct from v_org
         or v_student_role is distinct from 'student'
         or v_student_active is distinct from true then
        return jsonb_build_object('ok', false, 'error', 'manifest_mismatch');
      end if;
      if v_excluded then
        return jsonb_build_object('ok', false, 'error', 'excluded');
      end if;
      if v_student = any (v_seen_students) then
        return jsonb_build_object('ok', false, 'error', 'duplicate_student');
      end if;
      v_seen_students := v_seen_students || v_student;
    end loop;
  end;

  insert into public.assessment_final_combined_ai_exports (
    organization_id, assessment_milestone_id, exported_by, target_count, manifest
  ) values (v_org, p_milestone_id, v_uid, p_target_count, p_manifest)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'exportId', v_id);
end;
$$;

revoke all on function public.record_final_combined_ai_export(uuid, jsonb, integer) from public, anon;
grant execute on function public.record_final_combined_ai_export(uuid, jsonb, integer) to authenticated;

create or replace function public.import_final_combined_ai_results(
  p_export_id uuid,
  p_results jsonb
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
  v_export public.assessment_final_combined_ai_exports%rowtype;
  v_item jsonb;
  v_target jsonb;
  v_id text;
  v_seen text[] := array[]::text[];
  v_count integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select * into v_export from public.assessment_final_combined_ai_exports
  where id = p_export_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if jsonb_typeof(p_results) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  for v_item in select value from jsonb_array_elements(p_results)
  loop
    v_id := v_item->>'anonymousEvalId';
    if v_id is null or v_id = any (v_seen) then
      raise exception 'final_combined_ai_import_aborted: duplicate_or_missing_id';
    end if;
    v_seen := v_seen || v_id;
    select value into v_target
    from jsonb_array_elements(v_export.manifest) value
    where value->>'anonymousEvalId' = v_id;
    if v_target is null then
      raise exception 'final_combined_ai_import_aborted: unknown_id';
    end if;
    if v_item->>'autoFinalize' is distinct from 'false'
       or v_item->>'autoReturn' is distinct from 'false'
       or v_item->>'unsubmittedPenalty' is distinct from 'false' then
      raise exception 'final_combined_ai_import_aborted: forbidden_decision';
    end if;
    if public.final_combined_ai_scores_unsaved(v_item, v_target) then
      raise exception 'final_combined_ai_import_aborted: unsaved_score';
    end if;
    insert into public.assessment_final_combined_ai_staging (
      organization_id, assessment_milestone_id, export_id, anonymous_eval_id,
      assessment_submission_id, unsubmitted_material_id, normalized_result,
      result_hash, imported_by
    ) values (
      v_org, v_export.assessment_milestone_id, v_export.id, v_id,
      nullif(v_target->>'submissionId', '')::uuid,
      nullif(v_target->>'materialId', '')::uuid,
      v_item, md5(v_item::text), v_uid
    )
    on conflict (export_id, anonymous_eval_id) do update
      set normalized_result = excluded.normalized_result,
          result_hash = excluded.result_hash,
          imported_at = now(),
          imported_by = v_uid,
          disposition = 'pending';
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'imported', v_count,
    'manifestCount', v_export.target_count,
    'missing', v_export.target_count - v_count
  );
end;
$$;

revoke all on function public.import_final_combined_ai_results(uuid, jsonb) from public, anon;
grant execute on function public.import_final_combined_ai_results(uuid, jsonb) to authenticated;

create or replace function public.dispose_final_combined_ai_candidate(
  p_staging_id uuid,
  p_disposition text,
  p_note text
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
begin
  if v_uid is null or p_disposition not in ('accepted', 'declined', 'pending') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role is distinct from 'teacher' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  update public.assessment_final_combined_ai_staging
  set disposition = p_disposition,
      teacher_note = left(coalesce(p_note, ''), 3000)
  where id = p_staging_id and organization_id = v_org and status = 'candidate';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'disposition', p_disposition);
end;
$$;

revoke all on function public.dispose_final_combined_ai_candidate(uuid, text, text) from public, anon;
grant execute on function public.dispose_final_combined_ai_candidate(uuid, text, text) to authenticated;
