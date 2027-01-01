# 関連図 RD-1〜4 追加評価の取込

既存の最終一括AI評価原本（`assessment_final_combined_ai_staging.normalized_result`）は変更しない。  
追加結果は `assessment_final_related_diagram_rd_ai` に、既存原本の `staging_id` 単位で保存する。

## 対象者照合

1. 取込対象のマイルストーンについて、既存AI原本の `anonymous_eval_id` を正とする。
2. 追加結果の `anonymousEvalId` が既存原本と一致しない行は拒否する。
3. 氏名、学籍番号、提出IDでは照合しない。
4. 関連図が保存済みの対象は `status=saved` かつ RD-1〜4 の4項目が必要。
5. 関連図未保存の対象は `status=unevaluable` とし、RD点数を付けない。
6. 既存原本の定性4軸や総合到達Levelを追加結果へ混ぜた行は拒否する。

ローカルに残っている匿名資料のうち、既存AI原本と `exportId` および匿名IDが一致するのは、患者事例参照後の書き出しである。  
`最終評価67名_匿名評価資料_外部提出禁止` の旧書き出しは匿名IDが一致しないため、照合に使わない。

## 取込前検証

`validateFinalRdItemAiImportPack` で次を確認する。

- kind / schemaVersion
- 匿名IDの一致と重複なし
- 保存済みは RD-1〜4 が揃っていること
- 点数は 1〜5 または null
- 点数がある項目には判定理由と具体的根拠があること
- 未保存は評価不能であること
- 既存Levelとの不整合は拒否せず、教員確認事項へ残すこと

検証後に `import_final_related_diagram_rd_ai_results` を呼ぶ。  
この関数は既存原本を更新しない。

## 今回実施しないこと

- 実在66名の追加AI評価
- 実在学生資料の外部送信
- 既存AI結果の変更
- 本番DBへの書き込み
