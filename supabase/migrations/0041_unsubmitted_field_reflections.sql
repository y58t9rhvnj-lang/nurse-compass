-- =====================================================================
-- 0041_unsubmitted_field_reflections.sql
-- 未提出者の教員取得に、様式2各項目の考察を含める。
-- 適用済みの 0039 / 0040 は書き換えない。
-- 既存の取得済み資料は上書きしない。既存行の考察は追加取得表へ保存する。
-- =====================================================================

alter table public.assessment_unsubmitted_evaluation_materials
  add column if not exists field_reflections jsonb null,
  add column if not exists field_reflections_saved_at timestamptz null;

comment on column public.assessment_unsubmitted_evaluation_materials.field_reflections is
  '新規の教員取得時点の form2_field_reflections。NULL は未取得。空配列は取得成功かつ保存行なし。既存取得行は追加取得まで NULL のままにする。';

create table if not exists public.assessment_unsubmitted_field_reflection_addons (
  id                         uuid primary key default gen_random_uuid(),
  organization_id            uuid not null references public.organizations(id),
  material_id                uuid not null unique references public.assessment_unsubmitted_evaluation_materials(id),
  assessment_milestone_id    uuid not null references public.assessment_milestones(id),
  student_user_id            uuid not null references auth.users(id),
  academic_year              integer not null,
  case_id                    text not null,
  captured_at                timestamptz not null default now(),
  captured_by                uuid not null references auth.users(id),
  source                     text not null default 'form2_field_reflections',
  source_saved_at            timestamptz null,
  field_reflections          jsonb not null,
  audit                      jsonb not null,
  constraint unsubmitted_reflection_addon_source_check
    check (source = 'form2_field_reflections'),
  constraint unsubmitted_reflection_addon_case_not_blank
    check (btrim(case_id) <> '')
);

alter table public.assessment_unsubmitted_field_reflection_addons enable row level security;

drop policy if exists unsubmitted_reflection_addons_select_staff
  on public.assessment_unsubmitted_field_reflection_addons;
create policy unsubmitted_reflection_addons_select_staff
  on public.assessment_unsubmitted_field_reflection_addons
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());

revoke all on public.assessment_unsubmitted_field_reflection_addons from public, anon;
grant select on public.assessment_unsubmitted_field_reflection_addons to authenticated;

create or replace function public.load_form2_field_reflections_for_capture(
  p_student_id uuid,
  p_org uuid,
  p_year integer,
  p_case text
)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'form2_field_key', r.form2_field_key,
    'reflection_text', r.reflection_text,
    'updated_at', r.updated_at
  ) order by r.form2_field_key), '[]'::jsonb)
  from public.form2_field_reflections r
  where r.user_id = p_student_id
    and r.organization_id = p_org
    and r.academic_year = p_year
    and r.case_id = p_case;
$$;

revoke all on function public.load_form2_field_reflections_for_capture(uuid, uuid, integer, text) from public, anon;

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
  v_reflections jsonb;
  v_reflections_at timestamptz;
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

  v_reflections := public.load_form2_field_reflections_for_capture(p_student_id, v_org, v_year, v_case);
  select max(r.updated_at) into v_reflections_at
  from public.form2_field_reflections r
  where r.user_id = p_student_id and r.organization_id = v_org
    and r.academic_year = v_year and r.case_id = v_case;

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
    'fieldReflections', case
      when exists (
        select 1 from jsonb_array_elements(v_reflections) item
        where btrim(coalesce(item->>'reflection_text', '')) <> ''
      ) then 'saved'
      else 'not_saved'
    end,
    'patientUnderstanding', case when v_understanding is null then 'not_saved' else 'saved' end,
    'relatedDiagram', v_diagram_status
  );

  insert into public.assessment_unsubmitted_evaluation_materials (
    organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id,
    academic_year, case_id, captured_by,
    form2_version, form2_saved_at, form2_snapshot,
    form3_version, form3_saved_at, form3_snapshot,
    information_cards, evidence_links,
    field_reflections, field_reflections_saved_at,
    patient_understanding, patient_understanding_saved_at,
    related_diagram_id, related_diagram_version, diagram_saved_at, diagram_snapshot,
    knowledge_snapshot, artifact_status
  ) values (
    v_org, v_m.id, v_m.assessment_cycle_id, p_student_id, v_year, v_case, v_uid,
    v_form2.version, v_form2.updated_at, v_form2.payload,
    v_form3.version, v_form3.updated_at, v_form3.payload,
    v_cards, v_evidence,
    v_reflections, v_reflections_at,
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

create or replace function public.capture_unsubmitted_field_reflection_addon(
  p_material_id uuid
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
  v_material public.assessment_unsubmitted_evaluation_materials%rowtype;
  v_existing uuid;
  v_reflections jsonb;
  v_reflections_at timestamptz;
  v_mismatch integer := 0;
  v_id uuid;
  v_audit jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  select role, organization_id into v_role, v_org
  from public.profiles where id = v_uid and is_active = true;
  if v_role not in ('teacher', 'admin') or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select * into v_material
  from public.assessment_unsubmitted_evaluation_materials
  where id = p_material_id and organization_id = v_org;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_material.field_reflections is not null then
    return jsonb_build_object('ok', true, 'alreadyCaptured', true, 'materialId', v_material.id);
  end if;

  select id into v_existing
  from public.assessment_unsubmitted_field_reflection_addons
  where material_id = v_material.id;
  if found then
    return jsonb_build_object('ok', true, 'alreadyCaptured', true, 'addonId', v_existing, 'materialId', v_material.id);
  end if;

  v_reflections := public.load_form2_field_reflections_for_capture(
    v_material.student_user_id, v_org, v_material.academic_year, v_material.case_id
  );
  select max(r.updated_at) into v_reflections_at
  from public.form2_field_reflections r
  where r.user_id = v_material.student_user_id
    and r.organization_id = v_org
    and r.academic_year = v_material.academic_year
    and r.case_id = v_material.case_id;
  select count(*)::int into v_mismatch
  from public.form2_field_reflections r
  where r.user_id = v_material.student_user_id
    and r.organization_id = v_org
    and (r.academic_year is distinct from v_material.academic_year or r.case_id is distinct from v_material.case_id);

  v_audit := jsonb_build_object(
    'action', 'unsubmitted_field_reflection_addon',
    'materialId', v_material.id,
    'source', 'form2_field_reflections',
    'academicYear', v_material.academic_year,
    'caseId', v_material.case_id,
    'captureSucceeded', true,
    'captureFailed', false,
    'reflectionCount', jsonb_array_length(v_reflections),
    'emptyMeansNoSavedRows', jsonb_array_length(v_reflections) = 0,
    'mismatchedYearOrCaseCount', v_mismatch,
    'originalMaterialUnchanged', true,
    'originalMaterialCapturedAt', v_material.captured_at,
    'addonCapturedAt', now(),
    'sourceSavedAt', v_reflections_at,
    'timingKind', 'addon_after_original_capture',
    'notOriginalCaptureTime', true,
    'notSubmissionTime', true
  );

  insert into public.assessment_unsubmitted_field_reflection_addons (
    organization_id, material_id, assessment_milestone_id, student_user_id,
    academic_year, case_id, captured_by, source, source_saved_at,
    field_reflections, audit
  ) values (
    v_org, v_material.id, v_material.assessment_milestone_id, v_material.student_user_id,
    v_material.academic_year, v_material.case_id, v_uid, 'form2_field_reflections', v_reflections_at,
    v_reflections, v_audit
  ) returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'alreadyCaptured', false,
    'addonId', v_id,
    'materialId', v_material.id,
    'captureSucceeded', true,
    'reflectionCount', jsonb_array_length(v_reflections),
    'emptyMeansNoSavedRows', jsonb_array_length(v_reflections) = 0,
    'capturedAt', now(),
    'originalMaterialCapturedAt', v_material.captured_at,
    'sourceSavedAt', v_reflections_at,
    'source', 'form2_field_reflections',
    'timingKind', 'addon_after_original_capture',
    'audit', v_audit
  );
end;
$$;

revoke all on function public.capture_unsubmitted_field_reflection_addon(uuid) from public, anon;
grant execute on function public.capture_unsubmitted_field_reflection_addon(uuid) to authenticated;
