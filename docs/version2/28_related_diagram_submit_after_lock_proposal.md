# 関連図 提出後編集・再提出（仕様変更案）

**Status:** Proposal — not a freeze of docs/24 or docs/25  
**Code today:** follows this proposal (Form2 / Form3 と同じ append-only)  
**Does not change:** 提出 snapshot の不変、4軸人間評価、学生には公開済み評価のみ

正本25 §2.1 / §11 / Slice 7 は提出後を `SUBMITTED_LOCKED` とし、再開は教員 reopen としている。現行 0036 と学生UIは様式2・3に揃えており、その差分を放置しないために本提案で実装方針を明示する。正本24/25本文はまだ書き換えない。

## 提案する操作

1. 提出後も下書き（`related_diagram_records`）は編集できる。
2. 課題が `open` の間は再提出できる。
3. 提出済み snapshot（図・様式3・Knowledge）は変更しない。
4. 再提出は新しい `submission_number` として追記する。
5. 教員評価は `related_diagram_submission_id` に 1:1 で結び付ける。過去評価の上書きも、新しい提出への自動転用もしない。

0036 の submit RPC は draft 行を `submitted` に更新しない。評価テーブルは `unique (related_diagram_submission_id)`。

## 正本25との差分

| 場面 | 正本25 SUBMITTED_LOCKED | 本提案（現行コード / 様式2・3） |
| --- | --- | --- |
| 提出直後の下書き | ロック。再開は教員 reopen | 編集できる。snapshot は変わらない |
| 受付中の再提出 | reopen 後の continuation | `open` なら再提出可。新しい提出番号 |
| 評価中の再提出 | ロック中なら不可 | 可。旧提出の評価はその提出番号に残る。評価候補 VIEW は期限内最新（または承認済み期限後最新）を指す |
| 返却後の再提出 | 同上 | 可。公開済み評価は残る。学生画面は「最新提出への評価ではない」を出す |
| 締切後 | 仕様上は lock。reopen 待ち | 提出は受け付けるが `late` + `pending`。教員承認まで評価候補にしない |
| 学生向け表示 | 提出物ロックが前提 | 返却済みかつ取消なしのみ。下書き・確定未返却は見せない。内部メモは出さない |

## 採用しないもの

- 教員 reopen 専用の下書きロック
- 最新提出への評価の自動コピー
- 新しい禁止条件（保存済み関連図と様式3以外）

AI評価（0037）・Coach・一括処理は本提案の対象外。
