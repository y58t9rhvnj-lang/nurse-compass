# 関連図AI評価の反映手順と切り戻し

本番DBへの適用、本番ブランチへのマージ、本番デプロイは、この文書を読んだだけでは行わない。

## 反映順

1. `01_precheck.sql` を Supabase SQL Editor で実行する。
2. 0030、0031、0036 の表・列・関数が揃っていることを確認する。
3. `import_related_diagram_ai_result` と `related_diagram_ai_evaluation_staging` が無い場合は、先にリポジトリの `supabase/migrations/0037_related_diagram_ai_evaluation.sql` を一度だけ適用する。0037は新しい表を作るだけで、様式2・3の表は変更しない。
4. `supabase/migrations/0038_related_diagram_ai_judgment.sql` を一度だけ適用する。
5. `03_postcheck.sql` を実行する。
6. その後に、ブランチ `wip/related-diagram-evaluation` を本番アプリへ出す。アプリを先に出すと、定性JSONの取込は「0038未適用」で失敗し、教員評価は書き換わらない。

## アプリの確認

教員で関連図の提出を開き、評価用JSON、評価プロンプト、結果JSONの取込、根拠の強調、見送りを行う。4軸の1〜5点と内部メモは教員が別に保存する。学生画面にAI評価、未公開評価、内部メモが出ないことを見る。

## 切り戻し

1. アプリを、0038を呼ぶ前の本番ビルドへ戻す。
2. 必要なら `04_rollback.sql` を実行する。取込済みJSON、提出、教員評価、様式2・3は残る。
3. 0037の表は消さない。旧形式の取込関数は残る。
