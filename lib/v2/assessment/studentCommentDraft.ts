import type { FinalCategoryKey } from "./finalCategoryReview";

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

const internal = /教員|取り込み|教官|採点者|教師|AI評価|要再確認|先生|確認事項|採点根拠|判読不能|評価者|本システム|プロンプト|フィールド|スキーマ|非公開|内部メモ|スナップショット|学生番号|学生ID|不足資料|暫定|採用取消|減点|加点|未入力|未取得|保存版|取得時|構造破損|資料外|確認必須|アーカイブ|未保存|提出後|期限後|固定図|最新保存|出典ID|参照ID|不具合|評価不能|未到達|到達水準|前回評価|REVIEW|REQUIRED|snapshot|rubric|priority|eval_|https?:|\bID\b|\bAI\b|4軸の点数化|候補にしました|判定しました|判断した|判断しました|判断できない/i;
const missingCue = /未確認|確かめられていない|確認途中|まだ得られていない|聞けていない|まだ聞け|本人に確かめる|確認が残る|まだ確かめ|受け取りはまだ|聞けていないこと|再確認が必要/;
const gapCue = /までは|薄い|弱い|残る|乏しい|伝わりにくい|つながっていない|述べられていない|補足|見えない|少ない|にとどま|一致しない|対応が弱い|具体性が|重みづけ|書かれていない|示していない|確認しきれ|ありません|ていない|ではない|ではなく|少ない|言い換え/;
const nextPrompt = {
  form2: "本人の言葉や生活の様子と照らし合わせて、その意味を書き加えてみましょう。",
  form3: "選んだ情報がどのように解釈を支えるか、順に説明してみましょう。",
  related_diagram: "関係するカードをたどり、線で結んだ理由を説明してみましょう。",
  summative: "患者さんの捉え方が必要な看護にどうつながるか説明してみましょう。",
} as const;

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
  return next ? next + "。" : "";
}

function topicOf(s: string) {
  const quoted = [...s.matchAll(/「[^」]+」/g)].map(m => m[0]).find(q => q.length <= 24);
  let topic = s
    .replace(/(?:は|が|を)?(?:まだ)?(?:十分に)?(?:未確認|確かめられていない|確かめられていない|得られていない|聞けていない|確認途中|まだ得られていない|まだ十分).*$/u, "")
    .replace(/ことを、自分で明示している.*$/u, "")
    .replace(/など.*$/u, "")
    .trim();
  if (quoted && topic.length > 28) topic = quoted;
  if (topic.length < 4) topic = s.slice(0, 32);
  return topic.replace(/[はがをにへとの、,]$/u, "").slice(0, 40);
}

function classify(s: string): "missing" | "gap" | "observed" {
  const bare = s.replace(/「[^」]*」/g, "");
  if (missingCue.test(bare) && !/明示している|自分で明示/.test(bare)) return "missing";
  if (
    gapCue.test(bare)
    || /ない|ません|薄い|弱い|乏しい|少ない|にくい|見られず|失われ|一般論|ではなく|ではない|とどま|書かれてい|示されてい|述べられてい|確認でき|確定でき|読み取れない|難しい|孤立/.test(bare)
  ) return "gap";
  return "observed";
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
  const overall = take(
    ["overall_integration", "patient_understanding", "level", "cross_pattern_integration", "interpretation_analysis", "*"],
    "observed",
  ) || take(["overall_integration", "patient_understanding", "*"], "gap");
  if (overall) out.overall_comment = polish(overall);

  const strength = take(
    ["relating_information", "clarity_of_evidence", "form3_visualization", "information_gathering", "nursing_focus", "patient_understanding", "*"],
    "observed",
  );
  if (strength) out.strengths_comment = polish(strength);

  const gap = take(
    ["interpretation_analysis", "overall_integration", "clarity_of_evidence", "nursing_focus", "understanding_update", "relating_information", "*"],
    "gap",
  );
  if (gap) out.next_steps_comment = "次は、" + polish(gap).replace(/。$/, "") + "という点に着目し、" + nextPrompt[category];

  const missing = take(["awareness_of_gaps", "understanding_update", "information_gathering", "*"], "missing")
    || lines.find(x => x.key === "awareness_of_gaps")?.s
    || "";
  if (missing) {
    out.missing_information_comment = /記述がない|記述がありません|挙げている/.test(missing)
      ? "不足している情報や、これから確かめたいことを、本人の言葉や記録から書いてみましょう。"
      : topicOf(missing) + "について、本人の言葉や記録から確かめましょう。";
  }

  return out;
}
