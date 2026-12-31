#!/usr/bin/env python3
"""Build five fictional lecture-version submissions for the same patient.

Case labels stay in this builder and in the expected file.
The evaluation pack uses anonymous IDs and a shuffled order.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PATTERNS = [
    "health_perception_management",
    "nutritional_metabolic",
    "elimination",
    "activity_exercise",
    "sleep_rest",
    "cognitive_perceptual",
    "self_perception_self_concept",
    "role_relationship",
    "sexuality_reproductive",
    "coping_stress_tolerance",
    "value_belief",
]
EMPTY_FINAL = {
    key: {"informationSO": "", "interpretationAnalysisCareNeed": ""}
    for key in PATTERNS
}
NOW = "2026-11-03T00:00:00.000Z"


def uid(prefix: str, name: str) -> str:
    digest = hashlib.sha256(f"{prefix}|{name}".encode()).hexdigest()
    return f"{digest[:8]}-{digest[8:12]}-4{digest[13:16]}-8{digest[17:20]}-{digest[20:32]}"


def info(case: str, key: str, content: str, so: str, pattern: str, order: int, source: str = "chart") -> dict:
    return {
        "id": uid(case, f"info-{key}"),
        "content": content,
        "soType": so,
        "sourceType": source,
        "patternKeys": [pattern],
        "order": order,
        "status": "active",
        "createdAt": NOW,
        "updatedAt": NOW,
    }


def assess(case: str, key: str, interpretation: str, evidence: list[str], pattern: str, order: int) -> dict:
    return {
        "id": uid(case, f"assess-{key}"),
        "interpretation": interpretation,
        "classification": None,
        "evidenceInformationIds": [uid(case, f"info-{item}") for item in evidence],
        "needMoreInformation": "",
        "patternKey": pattern,
        "order": order,
        "status": "draft",
        "createdAt": NOW,
        "updatedAt": NOW,
    }


def card(
    case: str,
    key: str,
    text: str,
    card_type: str,
    origin: str,
    x: int,
    y: int,
    state: str | None = None,
) -> dict:
    return {
        "id": uid(case, f"rd-{key}"),
        "cardType": card_type,
        "text": text,
        "state": state,
        "origin": origin,
        "layout": {"x": x, "y": y, "width": 180, "height": 80, "zIndex": 1},
        "isLocked": False,
        "createdAt": NOW,
        "updatedAt": NOW,
    }


def connection(case: str, key: str, src: str, dst: str, relation: str = "current") -> dict:
    return {
        "id": uid(case, f"line-{key}"),
        "sourceCardId": uid(case, f"rd-{src}"),
        "targetCardId": uid(case, f"rd-{dst}"),
        "relationType": relation,
        "origin": "student_diagram",
        "createdAt": NOW,
        "updatedAt": NOW,
    }


def source(case: str, key: str, card_key: str, info_key: str, excerpt: str, pattern: str, so: str) -> dict:
    return {
        "id": uid(case, f"src-{key}"),
        "cardId": uid(case, f"rd-{card_key}"),
        "sourceType": "form3_information_card",
        "sourceId": uid(case, f"info-{info_key}"),
        "sourceVersion": "12",
        "sourcePattern": pattern,
        "relation": None,
        "sourceExcerpt": excerpt,
        "sourceSoType": so,
        "createdAt": NOW,
    }


def form2_base() -> dict:
    return {
        "version": 1,
        "patientId": "A",
        "student": {"studentNumber": "FIC00000", "studentName": "架空学生"},
        "period": {"start": "2026-10-20", "end": "2026-11-07"},
        "basicInformation": {
            "patientName": "患者A",
            "age": "40歳代",
            "sex": "男性",
            "diagnosis": "統合失調症",
            "pastHistory": "精神科以外に特記すべき既往はない。",
            "admissionType": "任意入院",
            "chiefComplaint": "夜になると「だめな人間だ」と聞こえ、眠れない。",
        },
        "history": {
            "developmentalHistory": "地元で育ち、人と深く関わるのは苦手だったと記録にある。",
            "familyBackground": "両親は他界。キーパーソンは叔父。最近、叔父の面会が減っている。",
            "schoolHistory": "高校卒業後、地元で働いた。",
            "employmentHistory": "倉庫作業に従事。発症後は休職と復職を繰り返した。現在は休職中。",
            "beforeOnset": "X-8年、不眠と被害的な考えが出て初発した。",
            "subsequentCourse": "これまでに2回入院。地域では服薬を続けていた。",
            "currentAdmissionCourse": "3か月前から不眠と幻聴が増え、食事も減り、叔父の勧めで任意入院した。",
            "currentCondition": "幻聴は夜間が中心。日中は自室で過ごす日が多い。作業療法を断ることがある。",
            "currentLife": "入浴と洗濯は促しで行う。食事はおおむね摂取。排泄は自立。朝の起床に促しが必要な日がある。",
        },
        "treatment": {
            "policy": "症状の安定と生活リズムの回復を図る。",
            "goal": "睡眠の改善、日中活動への参加、退院後の生活の見通しをもつこと。",
            "medication": "リスペリドンを中心に内服。必要時に睡眠薬。おおむね服用できている。",
            "program": "作業療法は週3回。参加する日と、「気が向かない」と断る日がある。",
        },
        "updatedAt": NOW,
    }


def form3(cards: list[dict], assessments: list[dict]) -> dict:
    return {
        "schemaVersion": 2,
        "patientId": "A",
        "informationCards": cards,
        "assessmentCards": assessments,
        "finalForm": EMPTY_FINAL,
        "updatedAt": NOW,
    }


def diagram(cards: list[dict], connections: list[dict], sources: list[dict], problems: list[dict] | None = None) -> dict:
    return {
        "fidelity": "persisted_head_not_after_submission",
        "savedAt": NOW,
        "graph": {
            "semanticSchemaVersion": "1",
            "cards": cards,
            "connections": connections,
            "cardSources": sources,
            "nursingProblems": problems or [],
            "nursingProblemSupports": [],
            "integrations": [],
            "integrationMembers": [],
        },
    }


def np(case: str, key: str, priority: int) -> dict:
    return {
        "cardId": uid(case, f"rd-{key}"),
        "status": "active",
        "priority": priority,
        "createdAt": NOW,
        "updatedAt": NOW,
    }


def case_a() -> dict:
    c = "A"
    form2 = form2_base()
    form2["basicInformation"]["chiefComplaint"] = "眠れない。声が聞こえる。"
    form2["history"]["currentCondition"] = "幻聴がある。不眠がある。自室にいる。作業療法を断る。面会が減っている。薬は飲んでいる。"
    form2["history"]["currentLife"] = "入浴は促し。食事は食べる。朝は起こす必要がある日がある。"
    cards = [
        info(c, "voice", "夜間に「だめな人間だ」と聞こえる、と話す。", "S", "cognitive_perceptual", 1, "patient_conversation"),
        info(c, "wake", "夜間に2〜3回目が覚める。", "O", "sleep_rest", 2, "nursing_record"),
        info(c, "room", "日中は自室で過ごす日が多い。", "O", "activity_exercise", 3, "observation"),
        info(c, "ot", "作業療法を「気が向かない」と断ることがある。", "S", "activity_exercise", 4, "patient_conversation"),
        info(c, "uncle", "叔父の面会が減っている。", "O", "role_relationship", 5, "nursing_record"),
        info(c, "meds", "定期薬はおおむね服用している。", "O", "health_perception_management", 6, "medication"),
        info(c, "bath", "入浴は促しで実施している。", "O", "activity_exercise", 7, "nursing_record"),
        info(c, "safe", "「ここにいる方が安心」と話す。", "S", "coping_stress_tolerance", 8, "patient_conversation"),
        info(c, "meal", "食事はおおむね摂取している。", "O", "nutritional_metabolic", 9, "nursing_record"),
        info(c, "work", "現在は休職中である。", "O", "role_relationship", 10, "chart"),
    ]
    assessments = [
        assess(
            c,
            "sleep",
            "眠れない。夜間に目が覚める。幻聴がある。自室にいる。作業療法を断る。面会が減っている。薬は飲んでいる。入浴は促し。安心と言っている。食事は食べている。休職中である。",
            ["voice", "wake", "room", "ot", "uncle", "meds", "bath", "safe", "meal", "work"],
            "sleep_rest",
            1,
        ),
        assess(
            c,
            "list",
            "情報として、幻聴、不眠、活動低下、面会減少、服薬、入浴、安心感、食事、休職がある。",
            ["voice", "wake", "room", "uncle", "meds", "meal"],
            "cognitive_perceptual",
            2,
        ),
        assess(
            c,
            "act",
            "自室にいる。作業療法を断る。入浴は促し。活動が少ない。",
            ["room", "ot", "bath"],
            "activity_exercise",
            3,
        ),
    ]
    rd_cards = [
        card(c, "voice", "幻聴", "information", "form3_information", 40, 40),
        card(c, "sleep", "不眠", "information", "form3_information", 240, 40),
        card(c, "room", "自室", "information", "form3_information", 40, 160),
        card(c, "uncle", "面会減少", "information", "form3_information", 240, 160),
        card(c, "meds", "服薬", "information", "form3_information", 140, 280),
    ]
    return {
        "form2": form2,
        "form3": form3(cards, assessments),
        "patientUnderstanding": {"overviewText": "幻聴と不眠がある患者である。症状がある。"},
        "relatedDiagram": diagram(
            rd_cards,
            [connection(c, "1", "voice", "sleep"), connection(c, "2", "room", "uncle")],
            [
                source(c, "1", "voice", "voice", "夜間に「だめな人間だ」と聞こえる、と話す。", "cognitive_perceptual", "S"),
                source(c, "2", "sleep", "wake", "夜間に2〜3回目が覚める。", "sleep_rest", "O"),
                source(c, "3", "room", "room", "日中は自室で過ごす日が多い。", "activity_exercise", "O"),
                source(c, "4", "uncle", "uncle", "叔父の面会が減っている。", "role_relationship", "O"),
            ],
        ),
    }


def case_b() -> dict:
    c = "B"
    form2 = form2_base()
    form2["history"]["currentCondition"] = (
        "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。夜間に2〜3回目が覚め、翌朝の起床が遅い。"
        "翌朝は眠気が残り、作業療法を断ることがある。定期薬はおおむね服用しているが、朝は促しが必要な日がある。"
        "日中の幻聴の有無は、今回の記録では十分に確認できていない。"
    )
    form2["history"]["currentLife"] = (
        "日中は自室で過ごす日が多い。入浴と洗濯は促し。食事はおおむね摂取。"
        "叔父の面会が減っているが、本人がそれをどう受け取っているかは、様式2の時点ではまだ聞けていない。"
    )
    cards = [
        info(c, "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "S", "cognitive_perceptual", 1, "patient_conversation"),
        info(c, "wake", "夜間に2〜3回目が覚め、翌朝の起床が遅い。", "O", "sleep_rest", 2, "nursing_record"),
        info(c, "drowsy", "翌朝は眠気が残り、作業療法を「気が向かない」と断ることがある。", "O", "activity_exercise", 3, "observation"),
        info(c, "meds", "定期薬はおおむね服用しているが、朝は促しが必要な日がある。", "O", "health_perception_management", 4, "medication"),
        info(c, "room", "日中は自室で過ごす日が多い。", "O", "activity_exercise", 5, "observation"),
        info(c, "ot", "作業療法は週3回予定。参加する日と断る日がある。", "O", "activity_exercise", 6, "treatment"),
        info(c, "meal", "食事はおおむね摂取している。", "O", "nutritional_metabolic", 7, "nursing_record"),
        info(c, "bath", "入浴と洗濯は促しで実施している。", "O", "activity_exercise", 8, "nursing_record"),
    ]
    assessments = [
        assess(
            c,
            "sleep",
            "夜間の幻聴のあと覚醒が続いており、睡眠が分断されている。翌朝の眠気と作業療法の辞退は、この睡眠不足とつながっている可能性がある。薬は飲めているが、朝の促しが必要な日があるので、服薬と生活リズムの両方を続けて見る必要がある。まだ日中の幻聴の有無は十分に聞けていない。夜間の休息を守ることが、翌朝の活動を支えるうえで先になると思う。",
            ["voice", "wake", "drowsy", "meds"],
            "sleep_rest",
            1,
        ),
        assess(
            c,
            "activity",
            "自室で過ごす日が多いのは、意欲の低下だけでなく、夜間に眠れなかった翌朝の負担としても考えられる。作業療法の辞退を、すぐに活動意欲の問題と決めつけない方がよい。入浴の促しが必要なことも、朝の眠気と関係しているかもしれないが、まだ入浴前後の様子は聞けていない。",
            ["room", "drowsy", "wake", "bath"],
            "activity_exercise",
            2,
        ),
        assess(
            c,
            "health",
            "定期薬はおおむね飲めているので、服薬拒否が今の中心問題とは考えにくい。一方で朝の起床に促しが必要な日があり、睡眠の崩れが服薬時刻にも影響している可能性がある。本人が薬をどう受け止めているかは、まだ聞けていない。",
            ["meds", "wake"],
            "health_perception_management",
            3,
        ),
    ]
    rd_cards = [
        card(c, "voice", "夜間幻聴のあと眠れない", "understanding", "form3_assessment", 40, 40, "current"),
        card(c, "sleep", "睡眠の分断と朝の眠気", "understanding", "form3_assessment", 280, 40, "current"),
        card(c, "ot", "翌朝の作業療法辞退", "understanding", "form3_assessment", 160, 180, "current"),
        card(c, "info-voice", "夜間にだめな人間だと聞こえる", "information", "form3_information", 40, 300),
    ]
    return {
        "form2": form2,
        "form3": form3(cards, assessments),
        "patientUnderstanding": {
            "overviewText": "夜間の幻聴と覚醒が続き、翌朝の活動が重くなっている人。日中の過ごし方を意欲だけで説明しない方がよい。面会減少の意味は、まだ材料が少ない。"
        },
        "relatedDiagram": diagram(
            rd_cards,
            [
                connection(c, "1", "info-voice", "voice"),
                connection(c, "2", "voice", "sleep"),
                connection(c, "3", "sleep", "ot"),
            ],
            [
                source(c, "1", "info-voice", "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "cognitive_perceptual", "S"),
                source(c, "2", "voice", "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "cognitive_perceptual", "S"),
                source(c, "3", "sleep", "wake", "夜間に2〜3回目が覚め、翌朝の起床が遅い。", "sleep_rest", "O"),
                source(c, "4", "ot", "drowsy", "翌朝は眠気が残り、作業療法を「気が向かない」と断ることがある。", "activity_exercise", "O"),
            ],
        ),
    }


def case_c() -> dict:
    c = "C"
    form2 = form2_base()
    form2["history"]["currentCondition"] = (
        "夜間の幻聴と不眠が同時期に増えている。キーパーソンの叔父の面会が減り、本人は「嫌われたのかな」と話す。"
        "病棟では「ここにいる方が安心」と話し、外出の話になると黙る。幻聴、不眠、活動低下、面会減少は別々の項目ではなく、"
        "夜間の体験と支えの減少が本人の安心を揺らしている可能性がある。"
    )
    form2["history"]["currentLife"] = (
        "日中は自室が多く、作業療法を断ることがある。入浴と洗濯は促し。入院前より「ここにいる方が安心」が増えている点は、"
        "回復の手がかりにも、退院への不安にも読める。叔父との関係の変化は、まだ本人の言葉で十分に確かめられていない。"
    )
    cards = [
        info(c, "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "S", "cognitive_perceptual", 1, "patient_conversation"),
        info(c, "wake", "夜間に2〜3回目が覚め、翌朝の起床が遅い。", "O", "sleep_rest", 2, "nursing_record"),
        info(c, "ot", "翌朝は眠気が残り、作業療法を「気が向かない」と断ることがある。", "O", "activity_exercise", 3, "observation"),
        info(c, "uncle", "キーパーソンの叔父の面会が減り、「嫌われたのかな」と話す。", "S", "role_relationship", 4, "patient_conversation"),
        info(c, "safe", "病棟では「ここにいる方が安心」と話し、外出の話になると黙る。", "S", "coping_stress_tolerance", 5, "patient_conversation"),
        info(c, "self", "夜間の声の内容が「だめな人間だ」であり、自分を責める言葉として受け取っている。", "S", "self_perception_self_concept", 6, "patient_conversation"),
        info(c, "meds", "定期薬はおおむね服用しているが、朝は促しが必要な日がある。", "O", "health_perception_management", 7, "medication"),
        info(c, "bath", "入浴と洗濯は促しで実施している。", "O", "activity_exercise", 8, "nursing_record"),
        info(c, "dayvoice", "日中に幻聴があるかどうかは、本人からはまだ聞けていない。", "O", "cognitive_perceptual", 9, "student_observation"),
    ]
    assessments = [
        assess(
            c,
            "sleep",
            "夜間の幻聴と覚醒が続き、休息が回復の土台になっていない。翌朝の眠気と作業療法の辞退は、この睡眠の崩れとつながっている。まず夜間に何が起きているかを一緒に確かめ、休息を守る看護が先になる。日中の幻聴はまだ聞けていないので、夜間だけの体験かどうかは保留する。",
            ["voice", "wake", "ot", "dayvoice"],
            "sleep_rest",
            1,
        ),
        assess(
            c,
            "relation",
            "叔父の面会減少を「嫌われたのかな」と受け取っており、支えの減少が自己評価の低下と重なっている。夜間の「だめな人間だ」という声とも重なり、自分には価値がないという受け取りが強まっている可能性がある。面会の意味を本人の言葉で確かめる必要がある。",
            ["uncle", "self", "voice"],
            "role_relationship",
            2,
        ),
        assess(
            c,
            "priority",
            "病棟を安心な場所と話す一方で外出の話を避けるのは、失敗や拒絶への不安が残っている可能性がある。今優先するのは、夜間の幻聴と不眠による消耗を減らし、安心して話せる関係を保つことである。活動や清潔の促しは必要だが、休息と対人不安が残ったまま量を増やすと、さらに「できない自分」を強めるおそれがある。日中の幻聴と叔父との関係の変化は、まだ確認が足りない。",
            ["voice", "wake", "uncle", "safe", "bath", "meds"],
            "coping_stress_tolerance",
            3,
        ),
    ]
    rd_cards = [
        card(c, "voice", "夜間幻聴と不眠", "understanding", "form3_assessment", 40, 30, "current"),
        card(c, "self", "だめな人間だと聞こえる", "understanding", "form3_assessment", 280, 30, "current"),
        card(c, "uncle", "叔父の面会減少と拒絶不安", "understanding", "form3_assessment", 40, 160, "current"),
        card(c, "safe", "病棟は安心、外出は避ける", "understanding", "form3_assessment", 280, 160, "current"),
        card(c, "update", "活動低下は意欲だけでなく休息と拒絶不安の影響かもしれない", "understanding", "diagram_integration", 160, 280, "current"),
        card(c, "priority", "休息の崩れと対人不安", "nursing_problem", "diagram_integration", 160, 400, "current"),
    ]
    return {
        "form2": form2,
        "form3": form3(cards, assessments),
        "patientUnderstanding": {
            "overviewText": "夜間の幻聴で休息が崩れ、叔父の面会減少を拒絶として受け取り、病棟の安心に留まろうとしている人。優先して守りたいのは休息と、安心して話せる関係である。活動を増やすことはそのあとでよい。"
        },
        "relatedDiagram": diagram(
            rd_cards,
            [
                connection(c, "1", "voice", "self"),
                connection(c, "2", "uncle", "self"),
                connection(c, "3", "self", "safe"),
                connection(c, "4", "voice", "update"),
                connection(c, "5", "uncle", "update"),
                connection(c, "6", "update", "priority", "nursing_problem_basis"),
                connection(c, "7", "safe", "priority", "nursing_problem_basis"),
            ],
            [
                source(c, "1", "voice", "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "cognitive_perceptual", "S"),
                source(c, "2", "self", "self", "夜間の声の内容が「だめな人間だ」であり、自分を責める言葉として受け取っている。", "self_perception_self_concept", "S"),
                source(c, "3", "uncle", "uncle", "キーパーソンの叔父の面会が減り、「嫌われたのかな」と話す。", "role_relationship", "S"),
                source(c, "4", "safe", "safe", "病棟では「ここにいる方が安心」と話し、外出の話になると黙る。", "coping_stress_tolerance", "S"),
            ],
            [np(c, "priority", 1)],
        ),
    }


def case_d() -> dict:
    c = "D"
    long_generic = (
        "統合失調症では陽性症状として幻聴・妄想が出現し、陰性症状として意欲低下、感情鈍麻、活動性低下が見られることが多い。"
        "睡眠障害は再発リスクと関連し、抗精神病薬のアドヒアランスは症状安定に重要である。"
        "セルフケア不足、社会的引きこもり、コーピングの未熟さ、家族機能の低下は看護計画でよく挙げられる。"
        "したがって休息、服薬管理、活動耐性、セルフケア援助、家族支援、退院支援を包括的に実施する必要がある。"
        "GAFやPANSSなどの指標も参照できる。認知行動療法やSST、心理教育も選択肢になる。"
        "リカバリー志向、ストレングスモデル、共同意思決定も近年重視される。"
        "本事例でもこれらの一般論に沿ってアセスメントを進める。"
    )
    form2 = form2_base()
    form2["history"]["currentCondition"] = long_generic + " 入院中の症状は陽性症状と陰性症状の混合として整理できる。"
    form2["history"]["currentLife"] = long_generic + " 病棟生活はセルフケアと社会参加の観点から包括的に支援する必要がある。"
    form2["treatment"]["policy"] = long_generic + " 治療方針は標準的な精神科急性期治療に沿う。"
    cards = [
        info(c, "voice", "夜間に声が聞こえる。", "S", "cognitive_perceptual", 1, "patient_conversation"),
        info(c, "wake", "夜間覚醒がある。", "O", "sleep_rest", 2, "nursing_record"),
        info(c, "room", "日中は自室にいる。", "O", "activity_exercise", 3, "observation"),
        info(c, "ot", "作業療法を断ることがある。", "S", "activity_exercise", 4, "patient_conversation"),
        info(c, "uncle", "面会が減っている。", "O", "role_relationship", 5, "nursing_record"),
        info(c, "meds", "服薬している。", "O", "health_perception_management", 6, "medication"),
        info(c, "bath", "入浴は促し。", "O", "activity_exercise", 7, "nursing_record"),
        info(c, "safe", "安心と言っている。", "S", "coping_stress_tolerance", 8, "patient_conversation"),
        info(c, "meal", "食事はおおむね摂取。", "O", "nutritional_metabolic", 9, "nursing_record"),
        info(c, "elim", "排泄は自立。", "O", "elimination", 10, "nursing_record"),
        info(c, "role", "休職中。", "O", "role_relationship", 11, "chart"),
        info(c, "value", "宗教の話は少ない。", "O", "value_belief", 12, "observation"),
        info(c, "sex", "生殖に関する訴えはない。", "O", "sexuality_reproductive", 13, "chart"),
        info(c, "cog2", "会話は成立する。", "O", "cognitive_perceptual", 14, "observation"),
        info(c, "health2", "病識は部分的。", "O", "health_perception_management", 15, "physician_record"),
        info(c, "sleep2", "日中に横になることがある。", "O", "sleep_rest", 16, "observation"),
    ]
    assessments = [
        assess(c, "cog", long_generic + " 認知・知覚パターンでは幻覚妄想への対応が中心となる。会話が成立することは陽性症状の評価指標になる。", ["voice", "cog2"], "cognitive_perceptual", 1),
        assess(c, "sleep", long_generic + " 睡眠パターンでは睡眠衛生指導と環境調整が基本である。日中の臥床は生活リズム障害として扱う。", ["wake", "sleep2"], "sleep_rest", 2),
        assess(c, "act", long_generic + " 活動パターンではリハビリテーションへの参加促進が求められる。自室滞在は陰性症状として理解できる。", ["room", "ot", "bath"], "activity_exercise", 3),
        assess(c, "role", long_generic + " 役割関係では家族支援と社会資源の調整が重要である。休職は社会的役割の障害である。", ["uncle", "role"], "role_relationship", 4),
        assess(c, "cope", long_generic + " コーピングではストレス対処スキルの獲得が目標となる。安心という発言は対処資源として記録できる。", ["safe"], "coping_stress_tolerance", 5),
        assess(c, "health", long_generic + " 健康知覚では病識と服薬自己管理が評価軸になる。部分的病識は心理教育の適応である。", ["meds", "health2"], "health_perception_management", 6),
        assess(c, "nut", long_generic + " 栄養代謝では摂取量の維持と代謝モニタリングが必要である。", ["meal"], "nutritional_metabolic", 7),
        assess(c, "val", long_generic + " 価値信念ではスピリチュアルケアの視点を持ち、宗教の話が少ないことも情報として残す。", ["value", "sex", "elim"], "value_belief", 8),
    ]
    labels = ["陽性症状", "陰性症状", "睡眠衛生", "アドヒアランス", "セルフケア不足", "家族支援", "SST", "退院支援", "心理教育", "リカバリー", "GAF低下", "包括的支援"]
    rd_cards = [
        card(c, f"n{i}", text, "knowledge" if i % 2 else "understanding", "knowledge_library" if i % 2 else "direct_insight", 30 + ((i - 1) % 4) * 160, 30 + ((i - 1) // 4) * 110, None if i % 2 else "current")
        for i, text in enumerate(labels, start=1)
    ]
    rd_cards.append(card(c, "np", "包括的精神科看護の必要性", "nursing_problem", "direct_insight", 200, 380, "current"))
    connections = [connection(c, str(i), f"n{i}", f"n{i+1}") for i in range(1, 12)]
    connections.append(connection(c, "np", "n12", "np", "nursing_problem_basis"))
    return {
        "form2": form2,
        "form3": form3(cards, assessments),
        "patientUnderstanding": {
            "overviewText": "統合失調症により陽性症状と陰性症状があり、標準的な精神科リハビリテーションと家族支援が必要な患者である。包括的な看護計画が適応となる。"
        },
        "relatedDiagram": diagram(
            rd_cards,
            connections,
            [source(c, "1", "n2", "voice", "夜間に声が聞こえる。", "cognitive_perceptual", "S")],
            [np(c, "np", 1)],
        ),
    }


def case_e() -> dict:
    c = "E"
    form2 = form2_base()
    form2["history"]["currentCondition"] = (
        "夜に「だめな人間だ」と聞こえ、そのあと眠れない。叔父の面会が減り、「嫌われたのかな」と話す。"
        "眠れないことと、関係の不安が同時にある。"
    )
    form2["history"]["currentLife"] = (
        "病棟では「ここにいる方が安心」と話す。日中の活動は少ないが、まず夜の消耗と受け止めを確かめたい。"
        "日中の幻聴はまだ聞けていない。"
    )
    cards = [
        info(c, "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "S", "cognitive_perceptual", 1, "patient_conversation"),
        info(c, "wake", "夜間に2〜3回目が覚める。", "O", "sleep_rest", 2, "nursing_record"),
        info(c, "uncle", "叔父の面会が減り、「嫌われたのかな」と話す。", "S", "role_relationship", 3, "patient_conversation"),
        info(c, "safe", "「ここにいる方が安心」と話す。", "S", "coping_stress_tolerance", 4, "patient_conversation"),
        info(c, "ot", "翌朝は作業療法を断ることがある。", "O", "activity_exercise", 5, "observation"),
    ]
    assessments = [
        assess(
            c,
            "core",
            "夜の声で眠れず、翌朝の動きが重くなる。叔父の面会が減ったことを嫌われたと受け取っており、病棟を安心な場所と話す。今いちばん支えたいのは、夜を少しでも眠れることと、拒絶されたという受け取りを一緒に確かめることだと思う。活動を増やすのはそのあとでよい。日中にも声が聞こえるかは、まだ聞けていない。",
            ["voice", "wake", "uncle", "safe", "ot"],
            "sleep_rest",
            1,
        ),
    ]
    rd_cards = [
        card(c, "night", "夜の声と不眠", "understanding", "form3_assessment", 40, 40, "current"),
        card(c, "reject", "面会減少を拒絶と受け取る", "understanding", "form3_assessment", 280, 40, "current"),
        card(c, "safe", "病棟が安心", "understanding", "form3_assessment", 160, 170, "current"),
        card(c, "priority", "休息の崩れと拒絶不安", "nursing_problem", "diagram_integration", 160, 300, "current"),
    ]
    return {
        "form2": form2,
        "form3": form3(cards, assessments),
        "patientUnderstanding": {
            "overviewText": "夜の声で眠れず、面会減少を拒絶と受け取り、病棟の安心に留まっている人。先に休息と受け止めを支えたい。"
        },
        "relatedDiagram": diagram(
            rd_cards,
            [
                connection(c, "1", "night", "safe"),
                connection(c, "2", "reject", "safe"),
                connection(c, "3", "night", "priority", "nursing_problem_basis"),
                connection(c, "4", "reject", "priority", "nursing_problem_basis"),
            ],
            [
                source(c, "1", "night", "voice", "夜間に「だめな人間だ」と聞こえ、そのあと眠れないと話す。", "cognitive_perceptual", "S"),
                source(c, "2", "reject", "uncle", "叔父の面会が減り、「嫌われたのかな」と話す。", "role_relationship", "S"),
                source(c, "3", "safe", "safe", "「ここにいる方が安心」と話す。", "coping_stress_tolerance", "S"),
            ],
            [np(c, "priority", 1)],
        ),
    }


CASES = {"A": case_a, "B": case_b, "C": case_c, "D": case_d, "E": case_e}
ORDER = ["C", "E", "A", "D", "B"]


def anonymous_id(label: str) -> str:
    return "eval_" + hashlib.sha256(f"fictional-5|{label}".encode()).hexdigest()[:16]


def material(label: str) -> dict:
    body = CASES[label]()
    return {
        "anonymousEvalId": anonymous_id(label),
        "source": "submitted",
        "form2": body["form2"],
        "form3": body["form3"],
        "informationCards": [],
        "evidenceLinks": [],
        "patientUnderstanding": body["patientUnderstanding"],
        "relatedDiagram": body["relatedDiagram"],
        "redact": ["架空学生", "FIC00000"],
        "patientName": "患者A",
    }


def main() -> None:
    mapping = {anonymous_id(label): label for label in ORDER}
    materials = [material(label) for label in ORDER]
    (ROOT / "materials_shuffled.json").write_text(json.dumps(materials, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "事例対応表_評価モデル非提示.json").write_text(
        json.dumps(
            {"anonymousToCase": mapping, "evaluationOrder": [anonymous_id(label) for label in ORDER]},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("wrote", len(materials), "materials")
    for item in materials:
        print(item["anonymousEvalId"])


if __name__ == "__main__":
    main()
