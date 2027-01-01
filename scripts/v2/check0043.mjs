// Offline test. Run from project root with node --conditions=react-server --import tsx scripts/v2/check0043.mjs
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {chromium} from 'playwright'
import c from '@sparticuz/chromium'
import {build} from 'esbuild'
import postcss from 'postcss'
import tw from '@tailwindcss/postcss'
import {exampleFinalCombinedAiImport} from '../../lib/v2/assessment/finalCombinedEvaluationExamples.ts'
import {adoptionFeedback} from '../../lib/v2/assessment/adoptionFeedback.ts'
import {fields} from '../../lib/v2/assessment/studentCommentDraft.ts'
import {mapCategoryReview,mapRelatedReview} from '../../lib/v2/assessment/finalCategoryReviewRepository.ts'
import {studentVisibleFormCategory,studentVisibleRelatedDiagramCategory} from '../../lib/v2/assessment/finalCategoryReview.ts'
const db=new PGlite()
const ORG = "11111111-1111-4111-8111-111111111111";
const TEACHER = "01010101-0101-4101-8101-010101010101";
const STUDENT_A = "10000000-0000-4000-8000-000000000001";
const STUDENT_B = "10000000-0000-4000-8000-000000000002";
const STUDENT_U = "10000000-0000-4000-8000-000000000003";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const SUB_A = "20000000-0000-4000-8000-000000000001";
const SUB_B = "20000000-0000-4000-8000-000000000002";
const CAP_A = "30000000-0000-4000-8000-000000000001";
const MATERIAL_U = "50000000-0000-4000-8000-000000000001";
const EXPORT = "60000000-0000-4000-8000-000000000001";
const STAGING_A = "70000000-0000-4000-8000-000000000001";
const STAGING_U = "70000000-0000-4000-8000-000000000002";
const LEGACY = "40000000-0000-4000-8000-000000000001";

  await db.exec(`
    create schema if not exists auth;
    create table auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create role authenticated nologin;
    create role anon nologin;
    create table public.organizations (id uuid primary key);
    create table public.profiles (
      id uuid primary key, role text not null, organization_id uuid not null, is_active boolean not null default true
    );
    create or replace function public.is_staff() returns boolean language sql stable as $$
      select exists (select 1 from public.profiles where id = auth.uid() and is_active and role in ('teacher','admin'))
    $$;
    create or replace function public.current_organization_id() returns uuid language sql stable as $$
      select organization_id from public.profiles where id = auth.uid()
    $$;
    create table public.assessment_cycles (id uuid primary key, organization_id uuid not null, title text);
    create table public.assessment_milestones (
      id uuid primary key, organization_id uuid not null, assessment_cycle_id uuid not null,
      milestone_type text not null, title text not null
    );
    create table public.assessment_submissions (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      assessment_cycle_id uuid not null, student_user_id uuid not null, is_withdrawn boolean not null default false
    );
    create table public.assessment_reviews (
      id uuid primary key, assessment_submission_id uuid not null, private_note text not null, rubric_scores jsonb not null default '{}'::jsonb
    );
    create table public.assessment_unsubmitted_evaluation_materials (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      assessment_cycle_id uuid not null, student_user_id uuid not null
    );
    create table public.assessment_final_combined_ai_exports (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null
    );
    create table public.assessment_final_combined_ai_staging (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      export_id uuid not null, anonymous_eval_id text not null,
      assessment_submission_id uuid null, unsubmitted_material_id uuid null,
      normalized_result jsonb not null
    );
    create table public.assessment_final_related_diagram_captures (
      id uuid primary key, organization_id uuid not null, assessment_submission_id uuid not null,
      assessment_milestone_id uuid not null, student_user_id uuid not null
    );
    create table public.assessment_final_related_diagram_reviews (
      id uuid primary key default gen_random_uuid(),
      capture_id uuid not null unique,
      organization_id uuid not null,
      rubric_scores jsonb not null default '{}'::jsonb,
      overall_comment text not null default '',
      strengths_comment text not null default '',
      next_steps_comment text not null default '',
      missing_information_comment text not null default '',
      private_note text not null default '',
      status text not null default 'draft',
      updated_at timestamptz not null default now(),
      updated_by uuid not null
    );
  `);

  const imported = exampleFinalCombinedAiImport({
    complete: "eval_aaaaaaaa",
    form2Only: "eval_bbbbbbbb",
    teacherReview: "eval_cccccccc",
  });
const sample=imported.results[0]
const texts=[
 ['眠れない夜と翌朝の疲れを結びつけている','本人が休めたと感じる時間帯は未確認','翌朝の疲れと朝食の関係の説明が弱い','朝の支度に時間がかかる背景に夜間の目覚めがあると捉えている'],
 ['昼寝の長さと寝つく時刻を関連づけている','昼寝が短い日の寝つきは不明','昼寝と夕方の疲れのつながりが弱い','午後の休み方を本人と相談する必要性を説明している'],
 ['夜の休息と朝の身支度を結びつけている','本人が優先したい活動は未確認','休息と外出の希望の関係の説明が弱い','朝の散歩を続けたい思いを踏まえて休息の取り方を考えている']]
for (const [i,s] of [sample.form2,sample.form3,sample.summativeProposal].entries()) {
  for(const [j,k] of [1,4,2,6].entries()) s.items[k].rationale=texts[i][j]+'。教員確認が必要。'
}
const rd=sample.relatedDiagram
rd.levelRationale='夜間の覚醒から日中の過ごし方までを一日の流れとして整理している。'
rd.dimensionFindings.forEach((v,i)=>v.reason=['朝の眠気と散歩の見送りを線で結びつけている','','散歩を休んだ日の本人の気持ちは未確認','睡眠と活動のどちらを先に支えるかの説明が弱い'][i])
const f=adoptionFeedback(sample)
const variant=structuredClone(sample);variant.form3.items.forEach(v=>v.score=5);assert.deepEqual(adoptionFeedback(variant).form3,f.form3)
for(const k of ['form2','form3','summative','related_diagram']) {
 console.log(k,f[k]);assert.equal(Object.keys(f[k]).length,4)
}
assert.doesNotMatch(JSON.stringify(f),/教員|REVIEW/)
assert.deepEqual(adoptionFeedback(imported.results[1]).form3,{})
assert.deepEqual(adoptionFeedback(imported.results[2]).related_diagram,{})
  const completeJson = JSON.stringify(imported.results[0]).replace(/'/g, "''");
  const form2OnlyJson = JSON.stringify(imported.results[1]).replace(/'/g, "''");

  await db.exec(readFileSync("supabase/migrations/0042_final_category_reviews_and_adoption.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT_A}'), ('${STUDENT_B}'), ('${STUDENT_U}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id) values
      ('${TEACHER}', 'teacher', '${ORG}'),
      ('${STUDENT_A}', 'student', '${ORG}'),
      ('${STUDENT_B}', 'student', '${ORG}'),
      ('${STUDENT_U}', 'student', '${ORG}');
    insert into public.assessment_cycles (id, organization_id, title) values ('${CYCLE}', '${ORG}', 'cycle');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type, title)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final', '最終提出');
    insert into public.assessment_submissions (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${SUB_A}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_A}'),
             ('${SUB_B}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_B}');
    insert into public.assessment_reviews (id, assessment_submission_id, private_note, rubric_scores)
      values ('${LEGACY}', '${SUB_A}', '既存下書き', '{"information_gathering":5}'::jsonb);
    insert into public.assessment_unsubmitted_evaluation_materials
      (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${MATERIAL_U}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_U}');
    insert into public.assessment_final_combined_ai_exports (id, organization_id, assessment_milestone_id)
      values ('${EXPORT}', '${ORG}', '${MILESTONE}');
    insert into public.assessment_final_combined_ai_staging
      (id, organization_id, assessment_milestone_id, export_id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result)
      values
      ('${STAGING_A}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_aaaaaaaa', '${SUB_A}', null, '${completeJson}'::jsonb),
      ('${STAGING_U}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_bbbbbbbb', null, '${MATERIAL_U}', '${form2OnlyJson}'::jsonb);
    insert into public.assessment_final_related_diagram_captures
      (id, organization_id, assessment_submission_id, assessment_milestone_id, student_user_id)
      values ('${CAP_A}', '${ORG}', '${SUB_A}', '${MILESTONE}', '${STUDENT_A}');
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);
const one=async(q,p=[])=>(await db.query(q,p)).rows[0]
const sql=name=>readFileSync('docs/version2/ai/production-0043/'+name+'.sql','utf8')
const migration=readFileSync('supabase/migrations/0043_adoption_comments.sql','utf8')
const check=async name=>{
 const checks=(await db.query(sql(name))).rows
 assert.equal(checks.filter(r=>r.judgment==='ng' && /004|取消|スナップ/.test(r.check_item)).length,0)
}
await one("select adopt_final_combined_ai_candidate($1,'category','related_diagram','{}','fill_empty',false)",[STAGING_A])
await check('01_precheck')
await db.exec(migration)
await check('03_postcheck')
await db.exec(sql('04_rollback'))
await check('01_precheck')
await db.exec(migration)
const read=async()=>{
 const forms=(await db.query('select * from assessment_final_category_reviews')).rows.map(mapCategoryReview)
 const related=mapRelatedReview(await one('select * from assessment_final_related_diagram_reviews'))
 const adoption=await one('select id from assessment_final_combined_ai_adoptions where canceled_at is null order by created_at desc limit 1')
 return {ok:true,forms:Object.fromEntries(forms.map(v=>[v.category,v])),related,captureId:CAP_A,latestAdoptionId:adoption?.id}
}
assert.equal((await read()).related.adoptedLevel,3)
async function bridge(name,x){
 if(name.startsWith('get'))return read()
 if(name.startsWith('preview'))return {ok:true,preview:x.category==='related_diagram'?studentVisibleRelatedDiagramCategory({...x,scores:x.relatedScores}):studentVisibleFormCategory(x)}
 let row
 if(name.startsWith('adopt'))row=await one('select adopt_final_combined_ai_candidate($1,$2,$3,$4,$5,$6,$7) as r',[STAGING_A,x.scope,x.category,x.keys,x.mode,x.confirmReplace,JSON.stringify({...f,commentsOnly:x.commentsOnly})])
 else if(name.startsWith('cancel'))row=await one('select cancel_final_combined_ai_adoption($1) as r',[x])
 else if(name==='saveFinalCategoryReviewAction'&&!x.complete)row=await one("select save_final_category_review($1,$2,$3,$4,null,$5,$6,$7,$8,$9,$10,$11,'draft') as r",[MILESTONE,STUDENT_A,x.category,SUB_A,JSON.stringify(x.rubricScores),JSON.stringify(x.itemRationales),x.overallComment,x.strengthsComment,x.nextStepsComment,x.missingInformationComment,x.privateNote])
 else throw Error(name)
 assert.ok(row.r.ok,JSON.stringify(row.r))
 return row.r
}
const actions=Array.from(new Set(readFileSync("components/v2/assessment/FinalCategoryWorkspace.tsx","utf8").match(/\b\w+Action(?=,)/g)))
const bundle=await build({bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from "react-dom/client"
import W from "./components/v2/assessment/FinalCategoryWorkspace"
import {buildCombinedAiStudentView} from "./lib/v2/assessment/finalCombinedAiStudentView"
const result=${JSON.stringify(sample)}
const root=createRoot(document.getElementById("app"))
window.show=(tab,key=1)=>root.render(<W key={key} tab={tab} aiResult={result} aiView={buildCombinedAiStudentView(result)} submissionId="demo" milestoneId="demo" studentId="demo" stagingId="demo" />)
`},plugins:[{name:'offline',setup(b){
 b.onResolve({filter:/actions\/finalCategoryReview$/},()=>({path:'actions',namespace:'local'}))
 b.onLoad({filter:/.*/,namespace:'local'},()=>({contents:actions.map(n=>'export const '+n+'=x=>window.bridge("'+n+'",x)').join(';')}))
}}]})
const css=(await postcss([tw()]).process('@import "tailwindcss" source(none); @source "./components/v2/assessment/FinalCategoryWorkspace.tsx";',{from:process.cwd()+'/app.css'})).css
const browser=await chromium.launch({executablePath:await c.executablePath(),args:c.args})
const page=await browser.newPage({hasTouch:true,isMobile:true})
page.setDefaultTimeout(4500)
page.on('pageerror',console.error)
await page.exposeFunction('bridge',bridge)
const btn=name=>page.getByRole('button',{name,exact:true}).first()
const wait=()=>page.locator('fieldset:enabled').first().waitFor()
const show=async(tab,key=1)=>{
 await page.evaluate(([t,k])=>window.show(t,k),[tab,key])
 await page.waitForTimeout(100)
 await wait()
}
const confirm=async name=>{
 await btn(name).tap()
 const d=page.getByRole('dialog')
 await d.waitFor()
 const box=await d.boundingBox(),v=page.viewportSize()
 assert.ok(Math.abs(2*box.y+box.height-v.height)<4&&Math.abs(2*box.x+box.width-v.width)<4,JSON.stringify(box))
 assert.match(await d.innerText(),/現在.*未入力/)
 await btn('空欄だけ採用する').tap()
 await d.waitFor({state:'hidden'})
 await wait()
}
const comment=k=>page.getByPlaceholder(fields[k],{exact:true})
async function verify(category){
 for(const k of Object.keys(fields))assert.equal(await comment(k).inputValue(),f[category][k])
 assert.equal(await page.locator('[data-adopted=true] textarea.bg-emerald-50').count(),4)
}
try {
 await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'@media(orientation:landscape){main{width:50vw;margin-left:auto}}</style><main id="app"></main>')
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 await page.setViewportSize({width:820,height:1180})
 await show('related-diagram')
 await confirm('コメントだけ採用')
 await verify('related_diagram')
 const rel=(await read()).related
 assert.equal(rel.scores.overall_level,3)
 assert.ok(!rel.scores.rd1_form3_continuity)
 await btn('採用取消').tap();await wait()
 assert.equal((await read()).related.scores.overall_level,3)
 assert.equal(await comment('overall_comment').inputValue(),'')
 await show('form2')
 await confirm('この項目を採用')
 assert.equal(await comment('overall_comment').inputValue(),'')
 await confirm('AI評価をすべて採用')
 await verify('form2')
 await comment('strengths_comment').fill('先生の追記')
 await page.getByPlaceholder(/教員メモ/).fill('非公開')
 await btn('下書き保存').tap(); await wait()
 await show('form2',2)
 assert.equal(await comment('strengths_comment').inputValue(),'先生の追記')
 assert.match(await page.locator('body').innerText(),/教員修正/)
 await btn('学生への返却内容をプレビュー').tap()
 const preview=await page.locator('pre').innerText()
 assert.match(preview,/先生の追記/);assert.doesNotMatch(preview,/非公開|教員確認/)
 await btn('採用取消').tap();await wait()
 assert.equal(await comment('strengths_comment').inputValue(),'先生の追記')
 assert.equal(await comment('overall_comment').inputValue(),'')
 console.log('portrait PASS')
 await page.setViewportSize({width:1180,height:820})
 await show('overview',2)
 await confirm('この学生の採用可能な評価を一括採用')
 await verify('summative')
 await show('form3',2);await verify('form3')
 await show('related-diagram',2);await verify('related_diagram')
 const saved=await read()
 assert.equal(saved.forms.form2.strengthsComment,'先生の追記')
 assert.equal(saved.forms.form2.privateNote,'非公開')
 assert.equal(Object.values(saved.forms.form3.rubricScores).filter(x=>x===3).length,7)
 assert.deepEqual((await one('select normalized_result from assessment_final_combined_ai_staging where id=$1',[STAGING_A])).normalized_result,JSON.parse(JSON.stringify(sample)))
 await db.exec("update assessment_final_related_diagram_reviews set overall_comment='追記済み', rubric_scores=jsonb_set(rubric_scores,'{overall_level}','4')")
 await btn("採用取消").tap(); await wait()
 const kept=await read();assert.equal(kept.related.overallComment,"追記済み");assert.equal(kept.related.scores.overall_level,4);assert.equal(kept.related.nextStepsComment,"")
 await assert.rejects(db.exec(sql('04_rollback')),/0043 data exists/)
 console.log('landscape PASS')
} catch(e){console.error((await page.locator('body').innerText()).slice(0,500));throw e}
finally {await browser.close();await db.close()}
