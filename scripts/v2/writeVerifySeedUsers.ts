/**
 * Write gitignored fictional verify users. Passwords stay on disk, not in chat.
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

function password(): string {
  return `vfy_${randomBytes(18).toString("base64url")}`;
}

const records = [
  {
    loginId: "rd-teacher01",
    password: password(),
    displayName: "検証 教員A",
    role: "teacher",
  },
  {
    loginId: "rd-student01",
    password: password(),
    displayName: "検証 学生A",
    role: "student",
    studentNumber: "VERIFY-RD-01",
    className: "検証クラス",
    excludeFromAssessment: true,
  },
  {
    loginId: "rd-student02",
    password: password(),
    displayName: "検証 学生B",
    role: "student",
    studentNumber: "VERIFY-RD-02",
    className: "検証クラス",
    excludeFromAssessment: true,
  },
];

const path = "scripts/v2/seed-users.verify.local.json";
writeFileSync(path, `${JSON.stringify(records, null, 2)}\n`);
console.log(`wrote ${path}`);
console.log(`login IDs: ${records.map((r) => r.loginId).join(", ")}`);
console.log("passwords are in that file only; do not paste them into chat.");
