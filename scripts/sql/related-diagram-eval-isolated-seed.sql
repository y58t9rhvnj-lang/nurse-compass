-- =====================================================================
-- 関連図評価の検証データ（隔離DB専用）
--
-- 実行条件:
--   ・本番プロジェクトではないこと
--   ・0030 と 0036 がこのDBに適用済みであること
--   ・架空の検証用 teacher / student が profiles に既にいること
--
-- このファイルは本番へ適用しない。0036 本体を再実行しない。
-- 実行は npx tsx scripts/v2/runIsolatedSql.ts 経由のみ。
-- 既存の related_diagram 課題があれば何もしない。
-- =====================================================================

do $$
begin
  if current_setting('app.compass_verify_isolated', true) is distinct from '1' then
    raise exception 'isolated seed refused: run via scripts/v2/runIsolatedSql.ts';
  end if;
  if current_setting('app.compass_supabase_project_ref', true) in (
    'ztjszfpnnrqjnuaytqvt'
  ) then
    raise exception 'isolated seed refused: production-equivalent project';
  end if;
end $$;

do $$
declare
  v_org uuid;
  v_teacher uuid;
  v_cycle uuid;
  v_existing int;
begin
  select organization_id into v_org
  from public.profiles
  where role in ('teacher', 'admin') and is_active = true
  order by created_at
  limit 1;
  if v_org is null then
    raise exception 'isolated seed: organization not found';
  end if;

  select id into v_teacher
  from public.profiles
  where organization_id = v_org
    and role in ('teacher', 'admin')
    and is_active = true
  order by created_at
  limit 1;

  select count(*) into v_existing
  from public.assessment_milestones m
  join public.assessment_cycles c on c.id = m.assessment_cycle_id
  where m.milestone_type = 'related_diagram'
    and c.case_id = 'SP-001'
    and c.organization_id = v_org;
  if v_existing > 0 then
    raise notice 'isolated seed: related_diagram milestone already exists (%). skip', v_existing;
    return;
  end if;

  insert into public.assessment_cycles (
    organization_id, case_id, title, deadline_at, status, created_by
  ) values (
    v_org,
    'SP-001',
    '検証用・患者A関連図',
    now() + interval '14 day',
    'open',
    v_teacher
  )
  returning id into v_cycle;

  insert into public.assessment_milestones (
    assessment_cycle_id,
    organization_id,
    title,
    milestone_type,
    sequence_number,
    opens_at,
    deadline_at,
    status,
    created_by,
    submission_scope,
    evaluation_type
  ) values (
    v_cycle,
    v_org,
    '検証用・関連図提出',
    'related_diagram',
    1,
    now() - interval '1 day',
    now() + interval '14 day',
    'open',
    v_teacher,
    jsonb_build_object(
      'includeForm2', false,
      'includeForm3', true,
      'form3Scope', jsonb_build_object('mode', 'all_patterns'),
      'includeInformationCards', false,
      'includeEvidenceLinks', false,
      'includeFieldReflections', false,
      'includePatientUnderstanding', false
    ),
    'formative'
  );

  raise notice 'isolated seed: created cycle %', v_cycle;
end $$;
