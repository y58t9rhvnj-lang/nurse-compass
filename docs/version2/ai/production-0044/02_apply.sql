-- 0044 の本番適用。対象が一致しない場合は全件停止します。
-- 既存の提出、固定関連図、取得資料、AI候補、教員評価、採用履歴は変更しません。
-- このファイルは BEGIN と COMMIT で囲んでいます。今回の準備では実行しません。
-- 0043 適用済みが前提です。既存行の一括変更は行いません。

begin;
do $$
begin
  if to_regprocedure('public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean,jsonb)') is null then
    raise exception '0044_requires_0043';
  end if;
  if to_regclass('public.assessment_final_related_diagram_rd_ai') is not null
     or exists (
       select 1 from information_schema.columns
       where table_schema='public' and table_name='assessment_final_related_diagram_reviews' and column_name='item_rationales'
     )
     or to_regprocedure('public.import_final_related_diagram_rd_ai_results(uuid,jsonb)') is not null then
    raise exception '0044_already_applied';
  end if;
  if (select count(*) from public.assessment_submissions
        where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a' and is_withdrawn = false) <> 81
     or (select count(*) from public.assessment_final_related_diagram_captures
        where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a') <> 66
     or (select count(*) from public.assessment_unsubmitted_evaluation_materials
        where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a') <> 1
     or (select count(*) from public.assessment_final_combined_ai_staging
        where assessment_milestone_id = '2b03f0ab-850a-4ff9-a104-4fd57f71e43a') <> 67 then
    raise exception '0044_target_mismatch';
  end if;
end $$;

alter table public.assessment_final_related_diagram_reviews
  add column if not exists item_rationales jsonb not null default '{}'::jsonb;
alter table public.assessment_final_related_diagram_reviews
  add column if not exists student_item_rationales jsonb not null default '{}'::jsonb;

create table if not exists public.assessment_final_related_diagram_rd_ai (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  assessment_milestone_id uuid not null references public.assessment_milestones(id),
  staging_id uuid not null unique references public.assessment_final_combined_ai_staging(id),
  anonymous_eval_id text not null,
  normalized_result jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid not null
);
alter table public.assessment_final_related_diagram_rd_ai enable row level security;
drop policy if exists final_rd_item_ai_select_staff on public.assessment_final_related_diagram_rd_ai;
create policy final_rd_item_ai_select_staff
  on public.assessment_final_related_diagram_rd_ai
  for select to authenticated
  using (is_staff() and organization_id = current_organization_id());
revoke all on public.assessment_final_related_diagram_rd_ai from public, anon;
grant select on public.assessment_final_related_diagram_rd_ai to authenticated;

create or replace function public.import_final_related_diagram_rd_ai_results(
  p_milestone_id uuid,
  p_results jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_org uuid;
  v_row jsonb;
  v_staging public.assessment_final_combined_ai_staging%rowtype;
  v_count integer := 0;
begin
  select uid, org into v_uid, v_org from public.require_final_teacher();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'teacher_only');
  end if;
  if jsonb_typeof(p_results) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  for v_row in select value from jsonb_array_elements(p_results)
  loop
    if v_row->>'kind' is distinct from 'final_related_diagram_rd_items'
       or coalesce(v_row->>'anonymousEvalId','') = '' then
      return jsonb_build_object('ok', false, 'error', 'validation');
    end if;
    select * into v_staging
    from public.assessment_final_combined_ai_staging
    where organization_id = v_org
      and assessment_milestone_id = p_milestone_id
      and anonymous_eval_id = v_row->>'anonymousEvalId';
    if not found then
      return jsonb_build_object('ok', false, 'error', 'identity', 'anonymousEvalId', v_row->>'anonymousEvalId');
    end if;
    insert into public.assessment_final_related_diagram_rd_ai (
      organization_id, assessment_milestone_id, staging_id, anonymous_eval_id, normalized_result, created_by
    ) values (
      v_org, p_milestone_id, v_staging.id, v_staging.anonymous_eval_id, v_row, v_uid
    )
    on conflict (staging_id) do update
      set normalized_result = excluded.normalized_result,
          anonymous_eval_id = excluded.anonymous_eval_id,
          created_at = now(),
          created_by = excluded.created_by;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('ok', true, 'imported', v_count, 'originalUnchanged', true);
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
  p_status text,
  p_item_rationales jsonb,
  p_student_item_rationales jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saved jsonb;
begin
  v_saved := public.save_final_related_diagram_review_target(
    p_capture_id, p_material_id, p_rubric_scores, p_overall_comment, p_strengths_comment,
    p_next_steps_comment, p_missing_information_comment, p_private_note, p_status
  );
  if coalesce((v_saved->>'ok')::boolean, false) is not true then
    return v_saved;
  end if;
  update public.assessment_final_related_diagram_reviews
  set item_rationales = coalesce(p_item_rationales, '{}'::jsonb),
      student_item_rationales = coalesce(p_student_item_rationales, '{}'::jsonb),
      updated_at = now()
  where id = (v_saved->>'reviewId')::uuid;
  return v_saved;
end;
$$;

create or replace function public.adopt_final_combined_ai_candidate(
  p_staging_id uuid,
  p_scope text,
  p_category text,
  p_keys text[],
  p_mode text,
  p_confirm_replace boolean,
  p_feedback jsonb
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
  v_student_rationale text;
  v_review public.assessment_final_category_reviews%rowtype;
  v_scores jsonb;
  v_rationales jsonb;
  v_student_rationales jsonb;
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
  prior jsonb;
  proposed jsonb;
  merged jsonb;
  previous_ai jsonb;
  k text;
  comments_only boolean := coalesce(p_feedback->>'commentsOnly','false')::boolean;
  rd_only boolean := coalesce(p_feedback->>'rdOnly','false')::boolean;
  related_whole boolean := coalesce(p_feedback->>'relatedWhole','false')::boolean;
  v_rd_ai jsonb;
  v_rd_item jsonb;
  v_rd_key text;
  v_rd_rationales jsonb;
  v_rd_student jsonb;
  v_adopt_rd boolean;
  v_rd_changed boolean := false;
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
  where id = p_staging_id and organization_id = v_org for update;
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

  if p_scope is null or (comments_only and (p_category is distinct from 'related_diagram' or p_scope <> 'category')) then
    raise exception 'invalid selection';
  end if;
  -- Serialize with cancellation, including a first insert.
  perform pg_advisory_xact_lock(hashtextextended(v_student::text || v_milestone::text, 44));
  -- form categories
  foreach v_key in array array['form2', 'form3', 'summative']
  loop
    if not rd_only and (p_scope = 'student' or p_category = v_key) then
      if v_key = 'summative' then
        v_section := jsonb_build_object('status', 'saved', 'items', coalesce(v_result->'summativeProposal'->'items', '[]'::jsonb));
      else
        v_section := v_result->v_key;
      end if;

      if v_staging.assessment_submission_id is not null then
        select * into v_review
        from public.assessment_final_category_reviews
        where assessment_submission_id = v_staging.assessment_submission_id and category = v_key for update;
      else
        select * into v_review
        from public.assessment_final_category_reviews
        where unsubmitted_material_id = v_staging.unsubmitted_material_id and category = v_key for update;
      end if;

      if v_section->>'status' is distinct from 'saved' then continue; end if;
      if v_review.id is not null and (
        v_review.status = 'completed'
        or (v_review.returned_at is not null and v_review.return_revoked_at is null)
      ) then
        continue;
      end if;

      v_scores := coalesce(v_review.rubric_scores, '{}'::jsonb);
      v_rationales := coalesce(v_review.item_rationales, '{}'::jsonb);
      v_student_rationales := coalesce(v_review.student_item_rationales, '{}'::jsonb);
      v_snapshot := coalesce(v_review.adopted_snapshot, jsonb_build_object('rubricScores', '{}'::jsonb, 'itemRationales', '{}'::jsonb, 'studentItemRationales', '{}'::jsonb));

      prior := jsonb_build_object('overall_comment',coalesce(v_review.overall_comment,''),
        'strengths_comment',coalesce(v_review.strengths_comment,''),
        'next_steps_comment',coalesce(v_review.next_steps_comment,''),
        'missing_information_comment',coalesce(v_review.missing_information_comment,''));
      previous_ai := coalesce(v_review.adopted_snapshot->'comments','{}'::jsonb);
      merged := prior;
      proposed := previous_ai;
      if p_scope <> 'item' then
        foreach k in array array['overall_comment','strengths_comment','next_steps_comment','missing_information_comment'] loop
          if jsonb_typeof(p_feedback->v_key->k) = 'string'
             and length(btrim(p_feedback->v_key->>k)) between 1 and 2000
             and (v_mode = 'replace' or (prior->>k = '' and not previous_ai ? k))
             and prior->>k is distinct from p_feedback->v_key->>k then
            merged := jsonb_set(merged,array[k],p_feedback->v_key->k);
            proposed := jsonb_set(proposed,array[k],p_feedback->v_key->k);
          end if;
        end loop;
      end if;
      v_before := v_before || jsonb_build_object(v_key, jsonb_build_object('comments',prior,'snapshot',v_snapshot,'rubricScores', v_scores, 'itemRationales', v_rationales, 'studentItemRationales', v_student_rationales));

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
          v_rationale := case when p_feedback ? 'reasons'
            then coalesce(p_feedback->'reasons'->v_key->>(v_item->>'rubricKey'),'')
            else coalesce(v_item->>'rationale','') end;
          v_student_rationale := coalesce(p_feedback->'studentReasons'->v_key->>(v_item->>'rubricKey'),'');
          if not (v_mode = 'fill_empty' and (public.final_category_score_or_null(v_scores->(v_item->>'rubricKey')) is not null
             or coalesce(v_rationales->>(v_item->>'rubricKey'),'') <> ''
             or v_snapshot->'rubricScores' ? (v_item->>'rubricKey'))) then
            v_scores := jsonb_set(v_scores, array[v_item->>'rubricKey'], to_jsonb(v_score), true);
            v_rationales := jsonb_set(v_rationales, array[v_item->>'rubricKey'], to_jsonb(v_rationale), true);
            v_snapshot := jsonb_set(v_snapshot, array['rubricScores', v_item->>'rubricKey'], to_jsonb(v_score), true);
            v_snapshot := jsonb_set(v_snapshot, array['itemRationales', v_item->>'rubricKey'], to_jsonb(v_rationale), true);
          end if;
          if v_student_rationale <> ''
             and (v_mode = 'replace' or coalesce(v_student_rationales->>(v_item->>'rubricKey'),'') = '')
             and coalesce(v_student_rationales->>(v_item->>'rubricKey'),'') is distinct from v_student_rationale then
            v_student_rationales := jsonb_set(v_student_rationales, array[v_item->>'rubricKey'], to_jsonb(v_student_rationale), true);
            v_snapshot := jsonb_set(v_snapshot, array['studentItemRationales', v_item->>'rubricKey'], to_jsonb(v_student_rationale), true);
          end if;
        end loop;
      end if;

      if merged = prior and v_scores = coalesce(v_review.rubric_scores,'{}') and v_rationales = coalesce(v_review.item_rationales,'{}') and v_student_rationales = coalesce(v_review.student_item_rationales,'{}') then
        v_before := v_before - v_key;
        continue;
      end if;
      v_snapshot := jsonb_set(v_snapshot,'{comments}',proposed);
      if v_review.id is null then
        insert into public.assessment_final_category_reviews (
          organization_id, assessment_cycle_id, assessment_milestone_id, student_user_id,
          category, assessment_submission_id, unsubmitted_material_id,
          overall_comment, strengths_comment, next_steps_comment, missing_information_comment, rubric_scores, item_rationales, student_item_rationales, adopted_snapshot, status, created_by, updated_by
        ) values (
          v_org, v_cycle, v_milestone, v_student, v_key,
          v_staging.assessment_submission_id, v_staging.unsubmitted_material_id,
          merged->>'overall_comment', merged->>'strengths_comment', merged->>'next_steps_comment', merged->>'missing_information_comment', v_scores, v_rationales, v_student_rationales, v_snapshot, 'draft', v_uid, v_uid
        );
      else
        update public.assessment_final_category_reviews
        set overall_comment = merged->>'overall_comment',
          strengths_comment = merged->>'strengths_comment',
          next_steps_comment = merged->>'next_steps_comment',
          missing_information_comment = merged->>'missing_information_comment', rubric_scores = v_scores,
            item_rationales = v_rationales,
            student_item_rationales = v_student_rationales,
            adopted_snapshot = v_snapshot,
            updated_at = now(),
            updated_by = v_uid
        where id = v_review.id;
      end if;
      v_after := v_after || jsonb_build_object(v_key, jsonb_build_object('comments',merged,'rubricScores', v_scores, 'itemRationales', v_rationales, 'studentItemRationales', v_student_rationales));
    end if;
  end loop;

  if p_scope = 'student' or p_category = 'related_diagram' then
    v_level := public.final_category_score_or_null(v_result->'relatedDiagram'->'level');
    if v_staging.assessment_submission_id is not null then
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where capture_id = v_capture for update;
    else
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id for update;
    end if;
    v_rd_scores := coalesce(v_rd.rubric_scores, '{}'::jsonb);
    v_rd_rationales := coalesce(v_rd.item_rationales, '{}'::jsonb);
    v_rd_student := coalesce(v_rd.student_item_rationales, '{}'::jsonb);
    v_adopt_rd := rd_only or related_whole or p_scope = 'student'
      or (p_scope = 'item' and p_category = 'related_diagram' and exists (
        select 1 from unnest(coalesce(p_keys, array[]::text[])) as rd_key_item
        where rd_key_item in ('rd1_form3_continuity','rd2_relation_validity','rd3_cross_pattern_integration','rd4_nursing_problem_focus')
      ));
    select normalized_result into v_rd_ai
    from public.assessment_final_related_diagram_rd_ai
    where staging_id = v_staging.id and organization_id = v_org;

    if v_adopt_rd and v_rd_ai->>'status' = 'saved'
       and (v_capture is not null or v_staging.unsubmitted_material_id is not null)
       and (v_rd.id is null or (v_rd.status = 'draft' and (v_rd.returned_at is null or v_rd.return_revoked_at is not null))) then
      v_before := v_before || jsonb_build_object('related_diagram', coalesce(v_before->'related_diagram','{}'::jsonb) || jsonb_build_object(
        'rdScores', v_rd_scores, 'itemRationales', v_rd_rationales, 'studentItemRationales', v_rd_student, 'snapshot', v_rd.adopted_snapshot
      ));
      for v_rd_item in select value from jsonb_array_elements(coalesce(v_rd_ai->'items','[]'::jsonb))
      loop
        v_rd_key := v_rd_item->>'rubricKey';
        if p_scope = 'item' and not (v_rd_key = any (coalesce(p_keys, array[]::text[]))) then
          continue;
        end if;
        v_score := public.final_category_score_or_null(v_rd_item->'score');
        if v_score is null then
          continue;
        end if;
        if not (v_mode = 'fill_empty' and (
             public.final_category_score_or_null(v_rd_scores->v_rd_key) is not null
             or coalesce(v_rd_rationales->>v_rd_key,'') <> ''
             or coalesce(v_rd.adopted_snapshot->'rubricScores','{}'::jsonb) ? v_rd_key
           )) then
          v_rd_scores := jsonb_set(v_rd_scores, array[v_rd_key], to_jsonb(v_score), true);
          v_rd_rationales := jsonb_set(v_rd_rationales, array[v_rd_key], to_jsonb(coalesce(v_rd_item->>'rationale','')), true);
          v_rd_changed := true;
        end if;
        if coalesce(v_rd_item->>'studentReason','') <> ''
           and (v_mode = 'replace' or coalesce(v_rd_student->>v_rd_key,'') = '')
           and coalesce(v_rd_student->>v_rd_key,'') is distinct from v_rd_item->>'studentReason' then
          v_rd_student := jsonb_set(v_rd_student, array[v_rd_key], to_jsonb(v_rd_item->>'studentReason'), true);
          v_rd_changed := true;
        end if;
      end loop;
      if v_rd_changed then
        v_snapshot := coalesce(v_rd.adopted_snapshot, '{}'::jsonb);
        v_snapshot := jsonb_set(v_snapshot, '{rubricScores}', coalesce(v_snapshot->'rubricScores','{}'::jsonb) || jsonb_build_object(
          'rd1_form3_continuity', v_rd_scores->'rd1_form3_continuity',
          'rd2_relation_validity', v_rd_scores->'rd2_relation_validity',
          'rd3_cross_pattern_integration', v_rd_scores->'rd3_cross_pattern_integration',
          'rd4_nursing_problem_focus', v_rd_scores->'rd4_nursing_problem_focus'
        ), true);
        v_snapshot := jsonb_set(v_snapshot, '{itemRationales}', v_rd_rationales, true);
        v_snapshot := jsonb_set(v_snapshot, '{studentItemRationales}', v_rd_student, true);
        if v_rd.id is null then
          insert into public.assessment_final_related_diagram_reviews (
            capture_id, unsubmitted_material_id, organization_id, rubric_scores,
            item_rationales, student_item_rationales, adopted_snapshot, status, updated_by
          ) values (
            v_capture, v_staging.unsubmitted_material_id, v_org, v_rd_scores,
            v_rd_rationales, v_rd_student, v_snapshot, 'draft', v_uid
          );
          if v_staging.assessment_submission_id is not null then
            select * into v_rd from public.assessment_final_related_diagram_reviews where capture_id = v_capture;
          else
            select * into v_rd from public.assessment_final_related_diagram_reviews where unsubmitted_material_id = v_staging.unsubmitted_material_id;
          end if;
        else
          update public.assessment_final_related_diagram_reviews set
            rubric_scores = v_rd_scores,
            item_rationales = v_rd_rationales,
            student_item_rationales = v_rd_student,
            adopted_snapshot = v_snapshot,
            updated_at = now(), updated_by = v_uid
          where id = v_rd.id;
        end if;
        v_after := v_after || jsonb_build_object('related_diagram', coalesce(v_after->'related_diagram','{}'::jsonb) || jsonb_build_object(
          'rdScores', v_rd_scores, 'itemRationales', v_rd_rationales, 'studentItemRationales', v_rd_student
        ));
      else
        v_before := v_before - 'related_diagram';
      end if;
    end if;

    if not rd_only and not (p_scope = 'item' and p_category = 'related_diagram' and v_adopt_rd)
       and v_result->'relatedDiagram'->>'status' = 'saved' and v_level is not null
       and (v_capture is not null or v_staging.unsubmitted_material_id is not null)
       and (v_rd.id is null or (v_rd.status = 'draft' and (v_rd.returned_at is null or v_rd.return_revoked_at is not null))) then
      -- reload after RD item writes
      if v_staging.assessment_submission_id is not null then
        select * into v_rd from public.assessment_final_related_diagram_reviews where capture_id = v_capture for update;
      else
        select * into v_rd from public.assessment_final_related_diagram_reviews where unsubmitted_material_id = v_staging.unsubmitted_material_id for update;
      end if;
      v_rd_scores := coalesce(v_rd.rubric_scores, '{}'::jsonb);

      prior := jsonb_build_object('overall_comment',coalesce(v_rd.overall_comment,''),
        'strengths_comment',coalesce(v_rd.strengths_comment,''),
        'next_steps_comment',coalesce(v_rd.next_steps_comment,''),
        'missing_information_comment',coalesce(v_rd.missing_information_comment,''));
      previous_ai := coalesce(v_rd.adopted_snapshot->'comments','{}'::jsonb);
      merged := prior;
      proposed := previous_ai;
      if p_scope <> 'item' then
        foreach k in array array['overall_comment','strengths_comment','next_steps_comment','missing_information_comment'] loop
          if jsonb_typeof(p_feedback->'related_diagram'->k) = 'string'
             and length(btrim(p_feedback->'related_diagram'->>k)) between 1 and 2000
             and (v_mode = 'replace' or (prior->>k = '' and not previous_ai ? k))
             and prior->>k is distinct from p_feedback->'related_diagram'->>k then
            merged := jsonb_set(merged,array[k],p_feedback->'related_diagram'->k);
            proposed := jsonb_set(proposed,array[k],p_feedback->'related_diagram'->k);
          end if;
        end loop;
      end if;

      if not comments_only and (v_mode = 'replace' or (public.final_category_score_or_null(v_rd_scores->'overall_level') is null and v_rd.adopted_level is null)) then
        v_rd_scores := jsonb_set(v_rd_scores,'{overall_level}',to_jsonb(v_level));
      else
        v_level := v_rd.adopted_level;
      end if;
      if merged <> prior or v_rd_scores <> coalesce(v_rd.rubric_scores,'{}') then
        v_before := v_before || jsonb_build_object('related_diagram', coalesce(v_before->'related_diagram','{}'::jsonb) || jsonb_build_object('comments',prior,'snapshot',coalesce(v_before->'related_diagram'->'snapshot', v_rd.adopted_snapshot),'adoptedLevel',v_rd.adopted_level,'overall_level',v_rd.rubric_scores->'overall_level'));
        v_after := v_after || jsonb_build_object('related_diagram', coalesce(v_after->'related_diagram','{}'::jsonb) || jsonb_build_object('comments',merged,'overall_level',v_rd_scores->'overall_level'));
        v_snapshot := jsonb_set(coalesce(v_rd.adopted_snapshot,'{}'),'{comments}',proposed);
        if v_rd.id is null then
          insert into public.assessment_final_related_diagram_reviews (
            capture_id, unsubmitted_material_id, organization_id, rubric_scores,
            adopted_level, adopted_snapshot, status, updated_by,overall_comment, strengths_comment, next_steps_comment, missing_information_comment
          ) values (v_capture,v_staging.unsubmitted_material_id,v_org,v_rd_scores,
            v_level,v_snapshot,'draft',v_uid,merged->>'overall_comment', merged->>'strengths_comment', merged->>'next_steps_comment', merged->>'missing_information_comment');
        else
          update public.assessment_final_related_diagram_reviews set
          overall_comment = merged->>'overall_comment',
          strengths_comment = merged->>'strengths_comment',
          next_steps_comment = merged->>'next_steps_comment',
          missing_information_comment = merged->>'missing_information_comment', rubric_scores=v_rd_scores, adopted_level=v_level, adopted_snapshot=v_snapshot,updated_at=now(),updated_by=v_uid where id=v_rd.id;
        end if;
      end if;
    end if;
  end if;
  if v_after = '{}' then return jsonb_build_object('ok',p_feedback = '{}'::jsonb,'error','no_changes'); end if;
  insert into public.assessment_final_combined_ai_adoptions (
    organization_id, assessment_milestone_id, student_user_id, staging_id,
    scope, category, mode, selection, before_snapshot, after_snapshot, created_by
  ) values (
    v_org, v_milestone, v_student, v_staging.id,
    p_scope, p_category, v_mode,
    jsonb_build_object('version',44,'rdOnly', rd_only, 'relatedWhole', related_whole,'keys', to_jsonb(coalesce(p_keys, array[]::text[])), 'confirmReplace', coalesce(p_confirm_replace, false)),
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
begin
  return public.adopt_final_combined_ai_candidate(p_staging_id,p_scope,p_category,p_keys,p_mode,p_confirm_replace,'{}'::jsonb);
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
  v_student_rationales jsonb;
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
  merged jsonb;
  old_ai jsonb;
  k text;
  prev jsonb;
  applied jsonb;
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
  perform pg_advisory_xact_lock(hashtextextended(v_row.student_user_id::text || v_row.assessment_milestone_id::text,44));
  if p_adoption_id is distinct from (select id from public.assessment_final_combined_ai_adoptions
     where student_user_id=v_row.student_user_id and assessment_milestone_id=v_row.assessment_milestone_id
     and canceled_at is null order by created_at desc limit 1) then
    return jsonb_build_object('ok',false,'error','stale');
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
        and category = v_category for update;
    else
      select * into v_review
      from public.assessment_final_category_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id
        and category = v_category for update;
    end if;
    if v_review.id is null
       or v_review.status is distinct from 'draft'
       or (v_review.returned_at is not null and v_review.return_revoked_at is null) then
      continue;
    end if;

    v_scores := coalesce(v_review.rubric_scores, '{}'::jsonb);
    v_rationales := coalesce(v_review.item_rationales, '{}'::jsonb);
    v_student_rationales := coalesce(v_review.student_item_rationales, '{}'::jsonb);
    v_snapshot := coalesce(v_review.adopted_snapshot, jsonb_build_object('rubricScores', '{}'::jsonb, 'itemRationales', '{}'::jsonb, 'studentItemRationales', '{}'::jsonb));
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

      -- Undo the score and the rationale independently, only if still unchanged.
      foreach k in array array['rubricScores','itemRationales','studentItemRationales'] loop
        prev := v_row.before_snapshot->v_category->k;
        applied := v_row.after_snapshot->v_category->k;
        merged := case when k='rubricScores' then v_scores when k='itemRationales' then v_rationales else v_student_rationales end;
        if prev->v_item is not distinct from applied->v_item or merged->v_item is distinct from applied->v_item then continue; end if;
        merged := merged - v_item;
        if prev ? v_item then merged := jsonb_set(merged,array[v_item],prev->v_item); end if;
        if k='rubricScores' then v_scores:=merged; elsif k='itemRationales' then v_rationales:=merged; else v_student_rationales:=merged; end if;
        v_snapshot := v_snapshot #- array[k,v_item];
        old_ai := v_row.before_snapshot->v_category->'snapshot'->k;
        if old_ai ? v_item then v_snapshot:=jsonb_set(v_snapshot,array[k,v_item],old_ai->v_item); end if;
      end loop;
    end loop;


    prev := v_row.before_snapshot->v_category;
    applied := v_row.after_snapshot->v_category;
    merged := jsonb_build_object('overall_comment',coalesce(v_review.overall_comment,''),
        'strengths_comment',coalesce(v_review.strengths_comment,''),
        'next_steps_comment',coalesce(v_review.next_steps_comment,''),
        'missing_information_comment',coalesce(v_review.missing_information_comment,''));
    old_ai := coalesce(v_snapshot->'comments','{}');
    for k in select jsonb_object_keys(merged) loop
      if prev->'comments' ? k and applied->'comments' ? k
        and prev->'comments'->k is distinct from applied->'comments'->k
        and merged->k = applied->'comments'->k then
        merged := jsonb_set(merged,array[k],prev->'comments'->k);
        old_ai := old_ai - k;
        if prev->'snapshot'->'comments' ? k then
          old_ai := jsonb_set(old_ai,array[k],prev->'snapshot'->'comments'->k);
        end if;
      end if;
    end loop;
    v_snapshot := jsonb_set(v_snapshot,'{comments}',old_ai);
    update public.assessment_final_category_reviews
    set overall_comment = merged->>'overall_comment',
          strengths_comment = merged->>'strengths_comment',
          next_steps_comment = merged->>'next_steps_comment',
          missing_information_comment = merged->>'missing_information_comment', rubric_scores = v_scores,
        item_rationales = v_rationales,
        student_item_rationales = v_student_rationales,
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
      where c.assessment_submission_id = v_staging.assessment_submission_id for update of r;
    else
      select * into v_rd
      from public.assessment_final_related_diagram_reviews
      where unsubmitted_material_id = v_staging.unsubmitted_material_id for update;
    end if;
    if v_rd.id is not null and v_rd.status = 'draft' then
      v_rd_scores := coalesce(v_rd.rubric_scores, '{}'::jsonb);
      v_current_level := public.final_category_score_or_null(v_rd_scores->'overall_level');
      v_before_level := v_row.before_snapshot->'related_diagram'->'overall_level';
      v_snapshot:=coalesce(v_rd.adopted_snapshot,'{}');

    prev := v_row.before_snapshot->'related_diagram';
    applied := v_row.after_snapshot->'related_diagram';
    merged := jsonb_build_object('overall_comment',coalesce(v_rd.overall_comment,''),
        'strengths_comment',coalesce(v_rd.strengths_comment,''),
        'next_steps_comment',coalesce(v_rd.next_steps_comment,''),
        'missing_information_comment',coalesce(v_rd.missing_information_comment,''));
    old_ai := coalesce(v_snapshot->'comments','{}');
    for k in select jsonb_object_keys(merged) loop
      if prev->'comments' ? k and applied->'comments' ? k
        and prev->'comments'->k is distinct from applied->'comments'->k
        and merged->k = applied->'comments'->k then
        merged := jsonb_set(merged,array[k],prev->'comments'->k);
        old_ai := old_ai - k;
        if prev->'snapshot'->'comments' ? k then
          old_ai := jsonb_set(old_ai,array[k],prev->'snapshot'->'comments'->k);
        end if;
      end if;
    end loop;
    v_snapshot := jsonb_set(v_snapshot,'{comments}',old_ai);

      if prev->'overall_level' is distinct from applied->'overall_level'
         and v_rd_scores->'overall_level' = applied->'overall_level' then
        v_rd_scores := jsonb_set(v_rd_scores,'{overall_level}',coalesce(v_before_level,'null'));
        v_rd.adopted_level := (prev->>'adoptedLevel')::integer;
      end if;
      foreach v_item in array array['rd1_form3_continuity','rd2_relation_validity','rd3_cross_pattern_integration','rd4_nursing_problem_focus']
      loop
        if prev->'rdScores'->v_item is distinct from applied->'rdScores'->v_item
           and v_rd_scores->v_item is not distinct from applied->'rdScores'->v_item then
          if prev->'rdScores' ? v_item then
            v_rd_scores := jsonb_set(v_rd_scores, array[v_item], prev->'rdScores'->v_item, true);
          else
            v_rd_scores := v_rd_scores - v_item;
          end if;
          v_snapshot := v_snapshot #- array['rubricScores', v_item];
        end if;
        if prev->'itemRationales'->v_item is distinct from applied->'itemRationales'->v_item
           and coalesce(v_rd.item_rationales->>v_item,'') is not distinct from coalesce(applied->'itemRationales'->>v_item,'') then
          v_rd.item_rationales := coalesce(v_rd.item_rationales,'{}'::jsonb) - v_item;
          if prev->'itemRationales' ? v_item then
            v_rd.item_rationales := jsonb_set(v_rd.item_rationales, array[v_item], prev->'itemRationales'->v_item, true);
          end if;
        end if;
        if prev->'studentItemRationales'->v_item is distinct from applied->'studentItemRationales'->v_item
           and coalesce(v_rd.student_item_rationales->>v_item,'') is not distinct from coalesce(applied->'studentItemRationales'->>v_item,'') then
          v_rd.student_item_rationales := coalesce(v_rd.student_item_rationales,'{}'::jsonb) - v_item;
          if prev->'studentItemRationales' ? v_item then
            v_rd.student_item_rationales := jsonb_set(v_rd.student_item_rationales, array[v_item], prev->'studentItemRationales'->v_item, true);
          end if;
        end if;
      end loop;
      update public.assessment_final_related_diagram_reviews set
          overall_comment = merged->>'overall_comment',
          strengths_comment = merged->>'strengths_comment',
          next_steps_comment = merged->>'next_steps_comment',
          missing_information_comment = merged->>'missing_information_comment', rubric_scores=v_rd_scores, adopted_level=v_rd.adopted_level,
          item_rationales=coalesce(v_rd.item_rationales,'{}'::jsonb),
          student_item_rationales=coalesce(v_rd.student_item_rationales,'{}'::jsonb),
          adopted_snapshot=v_snapshot,updated_at=now(),updated_by=v_uid where id=v_rd.id;
    end if;
  end if;

  update public.assessment_final_combined_ai_adoptions
  set canceled_at = now(), canceled_by = v_uid
  where id = v_row.id;

  return jsonb_build_object('ok', true, 'adoptionId', v_row.id);
end;
$$;
revoke all on function public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean,jsonb) from public, anon;
grant execute on function public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean,jsonb) to authenticated;
revoke all on function public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean) from public, anon;
grant execute on function public.adopt_final_combined_ai_candidate(uuid,text,text,text[],text,boolean) to authenticated;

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
  p_status text,
  p_student_item_rationales jsonb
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
      rubric_scores, item_rationales, student_item_rationales, overall_comment, strengths_comment,
      next_steps_comment, missing_information_comment, private_note,
      status, created_by, updated_by, completed_at, completed_by
    ) values (
      v_org, v_cycle, p_milestone_id, p_student_id,
      p_category, p_submission_id, p_material_id,
      coalesce(p_rubric_scores, '{}'::jsonb), coalesce(p_item_rationales, '{}'::jsonb),
      coalesce(p_student_item_rationales, '{}'::jsonb),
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
        student_item_rationales = coalesce(p_student_item_rationales, '{}'::jsonb),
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
        'studentItemRationales', coalesce(v_rd.student_item_rationales, '{}'::jsonb),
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
      'studentItemRationales', v_form.student_item_rationales,
      'overallComment', v_form.overall_comment,
      'strengthsComment', v_form.strengths_comment,
      'nextStepsComment', v_form.next_steps_comment,
      'missingInformationComment', v_form.missing_information_comment
    )
  );
end;
$$;

revoke all on function public.save_final_category_review(uuid, uuid, text, uuid, uuid, jsonb, jsonb, text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.save_final_category_review(uuid, uuid, text, uuid, uuid, jsonb, jsonb, text, text, text, text, text, text, jsonb) to authenticated;
revoke all on function public.get_my_returned_final_category_review(uuid, text) from public, anon;
grant execute on function public.get_my_returned_final_category_review(uuid, text) to authenticated;

revoke all on function public.cancel_final_combined_ai_adoption(uuid) from public, anon;
grant execute on function public.cancel_final_combined_ai_adoption(uuid) to authenticated;
revoke all on function public.import_final_related_diagram_rd_ai_results(uuid, jsonb) from public, anon;
grant execute on function public.import_final_related_diagram_rd_ai_results(uuid, jsonb) to authenticated;
revoke all on function public.save_final_related_diagram_review_target(uuid, uuid, jsonb, text, text, text, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_final_related_diagram_review_target(uuid, uuid, jsonb, text, text, text, text, text, text, jsonb, jsonb) to authenticated;

commit;
