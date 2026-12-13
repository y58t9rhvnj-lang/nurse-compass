-- 0038: qualitative related-diagram AI judgment.
-- Does not rewrite 0036 or 0037.
-- 0037 import_related_diagram_ai_result still requires the old per-axis scores.
-- New imports from the app use import_related_diagram_ai_judgment.
-- Teacher 1–5 reviews stay in related_diagram_reviews. This function only writes staging.

alter table public.related_diagram_ai_evaluation_staging
  add column if not exists teacher_disposition text null;

alter table public.related_diagram_ai_evaluation_staging
  drop constraint if exists rd_ai_eval_staging_teacher_disposition_check;

alter table public.related_diagram_ai_evaluation_staging
  add constraint rd_ai_eval_staging_teacher_disposition_check
  check (
    teacher_disposition is null
    or teacher_disposition in ('adopted', 'revised', 'dismissed')
  );

comment on column public.related_diagram_ai_evaluation_staging.teacher_disposition is
  '教員の扱い。adopted / revised / dismissed。null は未判断。教員評価の確定・返却はしない。';

create or replace function public.import_related_diagram_ai_judgment(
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
  v_finding jsonb;
  v_key text;
  v_status text;
  v_seen text[] := array[]::text[];
  v_level_json jsonb;
  v_level int;
  v_review text;
  v_norm_level int;
  v_card_ids text[] := array[]::text[];
  v_connection_ids text[] := array[]::text[];
  v_form3_ids text[] := array[]::text[];
  v_evidence text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id, login_id
    into v_role, v_org, v_login
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is null or v_org is null or v_role not in ('teacher', 'admin') then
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

  -- Same key as 0037 import so the two functions cannot insert two active rows at once.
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

  if v_request.status = 'expired' or v_request.expires_at <= v_now then
    return jsonb_build_object('ok', false, 'error', 'request_expired');
  end if;

  if v_request.evaluation_channel <> p_channel then
    return jsonb_build_object('ok', false, 'error', 'channel_mismatch');
  end if;

  if (
       p_channel = 'verification' and v_request.is_verification_account is not true
     ) or (
       p_channel = 'production' and v_request.is_verification_account is not false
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
     or p_normalized_result_json ? 'privateNote'
     or p_raw_result_json ? 'item_evaluations'
     or p_raw_result_json ? 'diagnostic_total'
     or jsonb_typeof(p_raw_result_json->'overall_level') = 'object' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if coalesce(
       (p_raw_result_json->'staging_hint'->>'auto_apply_forbidden')::boolean,
       false
     ) is not true then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  if jsonb_typeof(p_raw_result_json->'dimension_findings') <> 'array'
     or jsonb_array_length(p_raw_result_json->'dimension_findings') <> 4
     or jsonb_typeof(p_normalized_result_json->'dimensionFindings') <> 'array'
     or jsonb_array_length(p_normalized_result_json->'dimensionFindings') <> 4 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  for v_finding in
    select value from jsonb_array_elements(p_raw_result_json->'dimension_findings')
  loop
    v_key := v_finding->>'key';
    v_status := v_finding->>'status';
    if v_key is null or v_key = any(v_seen) or btrim(coalesce(v_finding->>'reason', '')) = '' then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    if (v_key = 'form3_visualization' and v_status not in ('established', 'partial', 'weak'))
       or (v_key = 'cross_pattern_integration' and v_status not in ('established', 'partial', 'weak'))
       or (v_key = 'understanding_update' and v_status not in ('established', 'partial', 'not_observed'))
       or (v_key = 'nursing_focus' and v_status not in ('established', 'partial', 'weak', 'not_applicable'))
       or v_key not in (
         'form3_visualization',
         'cross_pattern_integration',
         'understanding_update',
         'nursing_focus'
       ) then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    if jsonb_typeof(v_finding->'card_ids') <> 'array'
       or jsonb_typeof(v_finding->'connection_ids') <> 'array'
       or jsonb_typeof(v_finding->'form3_refs') <> 'array' then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    v_seen := array_append(v_seen, v_key);
  end loop;

  if coalesce(array_length(v_seen, 1), 0) <> 4 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  v_review := p_raw_result_json->>'review_status';
  if v_review not in ('AUTO_CLEAR', 'REVIEW', 'REQUIRED')
     or coalesce(p_normalized_result_json->>'aiReviewStatus', '') <> v_review
     or coalesce(p_raw_result_json->>'confidence', '') not in ('HIGH', 'MEDIUM', 'LOW')
     or btrim(coalesce(p_raw_result_json->>'teacher_summary', '')) = ''
     or btrim(coalesce(p_raw_result_json->>'level_rationale', '')) = '' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  v_level_json := p_raw_result_json->'level';
  if v_level_json is null or jsonb_typeof(v_level_json) not in ('number', 'null') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if jsonb_typeof(v_level_json) = 'null' then
    if v_review <> 'REQUIRED' or p_normalized_result_json->>'overallLevel' is not null then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
  else
    begin
      v_level := (v_level_json #>> '{}')::int;
      v_norm_level := (p_normalized_result_json->>'overallLevel')::int;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end;
    if v_level is null or v_level < 1 or v_level > 5 or v_norm_level is distinct from v_level then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    if (v_level_json #>> '{}') !~ '^[1-5]$' then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
  end if;

  select coalesce(array_agg(distinct btrim(elem->>'id')), array[]::text[])
    into v_card_ids
  from jsonb_array_elements(
    case
      when jsonb_typeof(v_submission.diagram_snapshot->'graph'->'cards') = 'array'
      then v_submission.diagram_snapshot->'graph'->'cards'
      else '[]'::jsonb
    end
  ) elem
  where jsonb_typeof(elem) = 'object'
    and btrim(coalesce(elem->>'id', '')) <> '';

  select coalesce(array_agg(distinct btrim(elem->>'id')), array[]::text[])
    into v_connection_ids
  from jsonb_array_elements(
    case
      when jsonb_typeof(v_submission.diagram_snapshot->'graph'->'connections') = 'array'
      then v_submission.diagram_snapshot->'graph'->'connections'
      else '[]'::jsonb
    end
  ) elem
  where jsonb_typeof(elem) = 'object'
    and btrim(coalesce(elem->>'id', '')) <> '';

  select coalesce(array_agg(distinct id), array[]::text[])
    into v_form3_ids
  from (
    select btrim(elem->>'id') as id
    from jsonb_array_elements(
      case
        when jsonb_typeof(v_submission.form3_snapshot->'informationCards') = 'array'
        then v_submission.form3_snapshot->'informationCards'
        else '[]'::jsonb
      end
    ) elem
    where jsonb_typeof(elem) = 'object'
    union
    select btrim(elem->>'id')
    from jsonb_array_elements(
      case
        when jsonb_typeof(v_submission.form3_snapshot->'assessmentCards') = 'array'
        then v_submission.form3_snapshot->'assessmentCards'
        else '[]'::jsonb
      end
    ) elem
    where jsonb_typeof(elem) = 'object'
    union
    select btrim(pattern_key)
    from jsonb_object_keys(
      case
        when jsonb_typeof(v_submission.form3_snapshot->'finalForm') = 'object'
        then v_submission.form3_snapshot->'finalForm'
        else '{}'::jsonb
      end
    ) pattern_key
  ) ids
  where coalesce(id, '') <> '';

  for v_finding in
    select value from jsonb_array_elements(p_raw_result_json->'dimension_findings')
  loop
    for v_evidence in select jsonb_array_elements_text(v_finding->'card_ids') loop
      if btrim(v_evidence) <> all(v_card_ids) then
        return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
      end if;
    end loop;
    for v_evidence in select jsonb_array_elements_text(v_finding->'connection_ids') loop
      if btrim(v_evidence) <> all(v_connection_ids) then
        return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
      end if;
    end loop;
    for v_evidence in select jsonb_array_elements_text(v_finding->'form3_refs') loop
      if btrim(v_evidence) <> all(v_form3_ids) then
        return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
      end if;
    end loop;
  end loop;

  if jsonb_typeof(p_raw_result_json->'review_points') = 'array' then
    for v_finding in
      select value from jsonb_array_elements(p_raw_result_json->'review_points')
    loop
      if jsonb_typeof(v_finding) <> 'object' then
        return jsonb_build_object('ok', false, 'error', 'validation');
      end if;
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'card_ids', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_card_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'connection_ids', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_connection_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'form3_refs', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_form3_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
    end loop;
  end if;

  if jsonb_typeof(p_normalized_result_json->'dimensionFindings') = 'array' then
    for v_finding in
      select value from jsonb_array_elements(p_normalized_result_json->'dimensionFindings')
    loop
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'cardIds', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_card_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'connectionIds', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_connection_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
      for v_evidence in
        select jsonb_array_elements_text(coalesce(v_finding->'form3Refs', '[]'::jsonb))
      loop
        if btrim(v_evidence) <> all(v_form3_ids) then
          return jsonb_build_object('ok', false, 'error', 'evidence_not_in_snapshot');
        end if;
      end loop;
    end loop;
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
      evaluation_channel,
      teacher_disposition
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
      v_request.evaluation_channel,
      null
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
      'related_diagram.ai_eval.import_judgment',
      v_request.related_diagram_submission_id,
      v_new.id,
      v_request.id,
      v_request.evaluation_request_id,
      p_result_hash,
      v_request.is_verification_account,
      v_request.evaluation_channel,
      '関連図AI定性評価の取込（stagingのみ。教員評価は更新しない）',
      jsonb_build_object(
        'superseded_count', coalesce(array_length(v_old_ids, 1), 0),
        'replayed', false,
        'level', case when jsonb_typeof(v_level_json) = 'null' then null else v_level end,
        'ai_review_status', v_review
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
      return jsonb_build_object('ok', false, 'error', 'db_error');
    when others then
      if SQLERRM like 'RD_AI_IMPORT:%' then
        return jsonb_build_object('ok', false, 'error', split_part(SQLERRM, ':', 2));
      end if;
      return jsonb_build_object('ok', false, 'error', 'db_error');
  end;
end;
$$;

revoke all on function public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  from public;
revoke all on function public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  from anon;
grant execute on function public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb)
  to authenticated;

comment on function public.import_related_diagram_ai_judgment(uuid, text, jsonb, jsonb, text, text, jsonb, jsonb) is
  'teacher/admin。定性4軸と段階Levelを staging に保存する。軸ごとの点数は受け取らない。教員評価へは書かない。';

create or replace function public.set_related_diagram_ai_teacher_disposition(
  p_staging_id uuid,
  p_related_diagram_submission_id uuid,
  p_disposition text,
  p_channel text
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
  v_row public.related_diagram_ai_evaluation_staging%rowtype;
  v_updated int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  select role, organization_id, login_id
    into v_role, v_org, v_login
  from public.profiles
  where id = v_uid and is_active = true;

  if v_role is distinct from 'teacher' or v_org is null then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;

  if p_disposition not in ('adopted', 'revised', 'dismissed')
     or p_channel not in ('production', 'verification') then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;

  select * into v_row
  from public.related_diagram_ai_evaluation_staging
  where id = p_staging_id
    and organization_id = v_org
    and related_diagram_submission_id = p_related_diagram_submission_id
  for update;

  if not found or v_row.review_status <> 'needs_review' then
    return jsonb_build_object('ok', false, 'error', 'staging_not_active');
  end if;

  if v_row.evaluation_channel <> p_channel then
    return jsonb_build_object('ok', false, 'error', 'channel_mismatch');
  end if;

  update public.related_diagram_ai_evaluation_staging
  set teacher_disposition = p_disposition
  where id = v_row.id
    and organization_id = v_org
    and review_status = 'needs_review';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'error', 'staging_not_active');
  end if;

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
    'related_diagram.ai_eval.disposition',
    v_row.related_diagram_submission_id,
    v_row.id,
    v_row.request_id,
    v_row.evaluation_request_id,
    v_row.result_hash,
    v_row.is_verification_account,
    v_row.evaluation_channel,
    '関連図AI評価の教員判断（教員評価の確定・返却はしない）',
    jsonb_build_object('teacher_disposition', p_disposition)
  );

  return jsonb_build_object(
    'ok', true,
    'stagingId', v_row.id,
    'teacherDisposition', p_disposition
  );
end;
$$;

revoke all on function public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text)
  from public;
revoke all on function public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text)
  from anon;
grant execute on function public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text)
  to authenticated;

comment on function public.set_related_diagram_ai_teacher_disposition(uuid, uuid, text, text) is
  'teacher のみ。AI候補の採用・修正・見送りを記録する。related_diagram_reviews は更新しない。';
