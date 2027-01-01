import type { FinalCategoryKey } from "./finalCategoryReview";
import type { AssessmentRubricKey } from "./assessmentRubric";

export const fields = {
  overall_comment: "総合コメント", strengths_comment: "良い点",
  next_steps_comment: "次の課題", missing_information_comment: "不足情報",
} as const;
export type Field = keyof typeof fields;
export const fieldKeys = Object.keys(fields) as Field[];
export type Comments = Partial<Record<Field, string>>;
export const props = {
  overall_comment: "overallComment", strengths_comment: "strengthsComment",
  next_steps_comment: "nextStepsComment", missing_information_comment: "missingInformationComment",
} as const;

const internal = /教員|取り込み|教官|採点者|教師|AI評価|要再確認|先生|確認事項|採点根拠|判読不能|評価者|本システム|プロンプト|フィールド|スキーマ|非公開|内部メモ|スナップショット|学生番号|学生ID|不足資料|暫定|採用取消|減点|加点|未入力|未取得|保存版|取得時|構造破損|資料外|確認必須|アーカイブ|未保存|提出後|期限後|固定図|最新保存|出典ID|参照ID|不具合|評価不能|未到達|到達水準|前回評価|REVIEW|REQUIRED|AUTO_CLEAR|snapshot|rubric|priority|eval_|https?:|\bID\b|\bAI\b|4軸の点数化|候補にしました|判定しました|判断した|判断しました|専用欄|needMoreInformation|判断に使って|能力の不足とは区別|確認できないものとして扱う|資料から判断できない|提出snapshot|現行snapshot|アーカイブ側|根拠ID|情報カードを参照|参照の欠損|一段上|高評価|4や5|[0-9０-９]点|決めていない|決めてはいない|条件にしていない|求めていない|到達としない|概ね到達|保存されていない|評価していない|不足とはしていない|不足にしていない|不足にしない|断定しない|気づきとしない|平均では決め|有無だけ|並べただけではない|羅列だけではない|選んでいるだけではない|転記だけではない|並んでいるだけではない|至らない理由|ためである|過程は確認できません|様式3の条件|採点|点数|ルーブリック|理由にはしていない|見ていない|用いていない|求めない|とはしない|とはしていない|としない|にはしない|にしない|この観点|能力不足|partial|established|\bnull\b|到達は示されて|4以上|高くしない|焦点化としない|更新としない|更新とはしない|否定していない|証拠|確認できない|ためとした|扱っていない|断定していない|上げてはいない|全観点|成立している|だけでもない|段階である/i;
const missingCue = /未確認|確かめられていない|確認途中|まだ得られていない|聞けていない|まだ聞け|本人に確かめる|確認が残る|まだ確かめ|受け取りはまだ|聞けていないこと|再確認が必要|まだ得られていない/;
const gapCue = /までは|薄い|弱い|残る|乏しい|伝わりにくい|つながっていない|述べられていない|補足|見えない|少ない|にとどま(?!らず)|一致しない|対応が弱い|具体性が|重みづけ|書かれていない|示していない|確認しきれ|ありません|ていない|ではない|ではなく|少ない|言い換え/;
const bannedTemplate = /という点に着目し|着目し、|本人の言葉や記録から書いてみましょう。$/;

function stripLevel(text: string) {
  return text
    .replace(/ため、Level\s*[1-5]\s*と判断した。?/g, "。")
    .replace(/Level\s*[1-5]\s*と判断した。?/g, "")
    .replace(/Level\s*[1-5]/g, "");
}

export function sentences(text: string, category: FinalCategoryKey) {
  const cross = category === "form2" ? /様式[3３]|関連図|最終総括/ :
    category === "form3" ? /様式[2２]|関連図|最終総括/ : category === "related_diagram" ? /最終総括/ : null;
  return stripLevel(text).split(/[。！？\n]/u).map(s => s.trim()).filter(s =>
    s.length >= 8 && s.length <= 180 && !internal.test(s) && !cross?.test(s)
    && (s.match(/「/g)?.length ?? 0) === (s.match(/」/g)?.length ?? 0));
}

function polish(s: string) {
  let next = s.trim().replace(/[。．]$/, "");
  next = next.replace(/していない$/, "していません");
  next = next.replace(/している$/, "しています");
  next = next.replace(/ていない$/, "ていません");
  next = next.replace(/ている$/, "ています");
  next = next.replace(/でいる$/, "でいます");
  next = next.replace(/である$/, "です");
  next = next.replace(/残る$/, "残っています");
  next = next.replace(/薄い$/, "薄いです");
  next = next.replace(/ほしい$/, "ほしいです");
  next = next.replace(/ですです/g, "です");
  next = next.replace(/がない$/, "がありません");
  next = next.replace(/はない$/, "はありません");
  next = next.replace(/少ない$/, "少ないです");
  next = next.replace(/たどれる$/, "たどれます");
  next = next.replace(/とどまる$/, "とどまります");
  next = next.replace(/分かりやすい$/, "分かりやすいです");
  next = next.replace(/段階にある$/, "段階にあります");
  next = next.replace(/余地がある$/, "余地があります");
  next = next.replace(/分析できる$/, "分析できます");
  next = next.replace(/はいない$/, "はいません");
  return next ? next + "。" : "";
}

function topicOf(s: string) {
  const quoted = [...s.matchAll(/「[^」]+」/g)].map(m => m[0]).find(q => q.length <= 24);
  let topic = s
    .replace(/(?:は|が|を)?(?:まだ)?(?:十分に)?(?:未確認|確かめられていない|得られていない|聞けていない|確認途中|まだ得られていない|まだ十分).*$/u, "")
    .replace(/ことを、自分で明示している.*$/u, "")
    .replace(/など.*$/u, "")
    .trim();
  if (quoted && topic.length > 28) topic = quoted;
  if (topic.length < 4) topic = s.slice(0, 32);
  return topic.replace(/[はがをにへとの、,]$/u, "").slice(0, 40);
}

function classify(s: string): "missing" | "gap" | "observed" {
  const bare = s.replace(/「[^」]*」/g, "").replace(/かもしれない/g, "");
  if (missingCue.test(bare) && !/明示している|自分で明示/.test(bare)) return "missing";
  if (
    gapCue.test(bare)
    || /ない|ません|薄い|弱い|乏しい|少ない|にくい|見られず|失われ|一般論|ではなく|ではない|にとどま(?!らず)|書かれてい|示されてい|述べられてい|確認でき|確定でき|読み取れない|難しい|孤立/.test(bare)
  ) return "gap";
  return "observed";
}

export function studentFacingReason(text: string, category: FinalCategoryKey): string {
  const kept = sentences(text, category).map(polish).filter(Boolean);
  const joined = kept.join("");
  if (!joined || internal.test(joined) || bannedTemplate.test(joined)) return "";
  return joined;
}

export function studentFacingReasons(
  category: FinalCategoryKey,
  entries: [string, string][],
): Partial<Record<AssessmentRubricKey, string>> {
  const out: Partial<Record<AssessmentRubricKey, string>> = {};
  for (const [key, text] of entries) {
    out[key as AssessmentRubricKey] = studentFacingReason(text, category);
  }
  return out;
}

function focusClause(text: string) {
  if (text.includes("おり、")) return text.split("おり、").pop()?.trim() ?? text;
  if (/とどま/.test(text) && text.includes("、")) return text.split("、").pop()?.trim() ?? text;
  if (text.includes("、")) {
    const last = text.split("、").pop()?.trim() ?? text;
    if (/書かれていない|示されていない|述べられていない|見られない|見えない/.test(last)) return last;
  }
  return text;
}

function rewriteNext(gap: string): string {
  const quoted = [...gap.matchAll(/「[^」]+」/g)].map((m) => m[0]).find((q) => q.length <= 24);
  if (/裏づけが薄い|根拠の補足がほしい|補足がほしい/.test(gap) && quoted) {
    return quoted + "の根拠を、選んだ情報から書いてみましょう。";
  }
  let stem = focusClause(gap.trim().replace(/[。．]$/, "").replace(/です$/, "").replace(/ます$/, ""));
  stem = stem.replace(/図には/, "").replace(/まだ十分に/, "").replace(/ほとんど/, "").replace(/明確に/, "");
  const rules: Array<[RegExp, string]> = [
    [/までは書かれていない$/, "を書いてみましょう"],
    [/は書かれていない$/, "を書いてみましょう"],
    [/が書かれていない$/, "を書いてみましょう"],
    [/が示されていない$/, "を書いてみましょう"],
    [/は示されていない$/, "を書いてみましょう"],
    [/は述べられていない$/, "を述べてみましょう"],
    [/が述べられていない$/, "を述べてみましょう"],
    [/は見られない$/, "を書いてみましょう"],
    [/が見られない$/, "を書いてみましょう"],
    [/は見えない$/, "を書いてみましょう"],
    [/が見えない$/, "を書いてみましょう"],
    [/には余地がある$/, "を深めて書いてみましょう"],
    [/余地がある$/, "を書いてみましょう"],
    [/までは至っていない$/, "まで書いてみましょう"],
    [/ところまでは至っていない$/, "ところまで書いてみましょう"],
    [/へはまとまっていない$/, "へまとめて書いてみましょう"],
    [/まとまっていない$/, "まとめて書いてみましょう"],
    [/にはなっていない$/, "になるように書いてみましょう"],
    [/には至っていない$/, "まで書いてみましょう"],
    [/が弱い$/, "を具体的に書いてみましょう"],
    [/は弱い$/, "を具体的に書いてみましょう"],
    [/読めない$/, "が分かるように書いてみましょう"],
    [/は図にない$/, "を図に書いてみましょう"],
    [/が図にない$/, "を図に書いてみましょう"],
    [/が少ない$/, "を具体的に書いてみましょう"],
    [/は少ない$/, "を具体的に書いてみましょう"],
    [/にとどまる$/, "から一歩進めて書いてみましょう"],
    [/にとどまります$/, "から一歩進めて書いてみましょう"],
    [/には触れていない$/, "について書いてみましょう"],
    [/に触れていない$/, "について書いてみましょう"],
    [/は扱われていない$/, "を扱って書いてみましょう"],
    [/は含まれていない$/, "を含めて書いてみましょう"],
  ];
  for (const [pattern, replacement] of rules) {
    if (!pattern.test(stem)) continue;
    stem = stem.replace(pattern, replacement).replace(/をを/g, "を");
    if (stem.length < 8 || internal.test(stem) || bannedTemplate.test(stem) || /まだを|にを書いて|あっても|用語や線|カードと線/.test(stem)) return "";
    if (/^(理解や看護問題|患者理解)を/.test(stem)) return "";
    return stem + "。";
  }
  return "";
}

function rewriteMissing(sentence: string): string {
  if (/記述がない|記述がありません|挙げている|書いていないだけ|気づいていないのか/.test(sentence)) return "";
  const heard = sentence.match(/^(.+?)を聞けていない/);
  const received = sentence.match(/^(.+?への.+?)(?:は|が)/);
  const head = (heard?.[1] ?? received?.[1] ?? sentence.split(/[はが]/u)[0] ?? "").trim();
  const topic = head.length >= 4 && head.length <= 28 ? head : topicOf(sentence);
  if (topic.length < 4 || internal.test(topic)) return "";
  return topic + "について、本人の言葉や記録から確かめて書いてみましょう。";
}

export function compose(category: FinalCategoryKey, entries: [string, string][]): Comments {
  const lines = entries.flatMap(([key, text]) =>
    sentences(text, category).map(s => ({ key, s, kind: classify(s) })));
  if (lines.length === 0) return {};
  const used = new Set<string>();
  const take = (preferred: string[], kind: "missing" | "gap" | "observed") => {
    for (const key of preferred) {
      const hit = lines.find(x => (key === "*" || key === x.key) && x.kind === kind && !used.has(x.s));
      if (hit) {
        used.add(hit.s);
        return hit.s;
      }
    }
    return "";
  };

  const out: Comments = {};
  const overall = take(["patient_understanding", "overall_integration", "level", "cross_pattern_integration"], "observed");
  if (overall) out.overall_comment = polish(overall);

  const strength = take(
    ["relating_information", "interpretation_analysis", "clarity_of_evidence", "form3_visualization", "nursing_focus", "information_gathering"],
    "observed",
  );
  if (strength) out.strengths_comment = polish(strength);

  const gapKeys = ["interpretation_analysis", "overall_integration", "clarity_of_evidence", "nursing_focus", "understanding_update", "relating_information", "patient_understanding", "*"];
  for (const key of gapKeys) {
    const hits = lines.filter((x) => (key === "*" || x.key === key) && x.kind === "gap" && !used.has(x.s));
    const rewritten = hits.map((hit) => ({ hit, next: rewriteNext(hit.s) })).find((row) => row.next);
    if (rewritten) {
      used.add(rewritten.hit.s);
      out.next_steps_comment = rewritten.next;
      break;
    }
  }

  const missingKeys = ["awareness_of_gaps", "understanding_update", "information_gathering", "*"];
  for (const key of missingKeys) {
    const hits = lines.filter((x) => (key === "*" || x.key === key) && (x.kind === "missing" || (x.key === "awareness_of_gaps" && /聞けていない|確かめたい|未確認|まだ得られていない|確認途中/.test(x.s))) && !used.has(x.s));
    const rewritten = hits.map((hit) => ({ hit, text: rewriteMissing(hit.s) })).find((row) => row.text);
    if (rewritten) {
      used.add(rewritten.hit.s);
      out.missing_information_comment = rewritten.text;
      break;
    }
  }

  return out;
}

export function commentNeedsTeacherCheck(comments: Comments): Field[] {
  return fieldKeys.filter((key) => !(comments[key] ?? "").trim());
}
