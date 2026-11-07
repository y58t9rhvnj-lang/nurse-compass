export const EVAL_DEMO_ORG_ID = "demo-org";
export const EVAL_DEMO_CYCLE_ID = "demo-cycle";
export const EVAL_DEMO_MILESTONE_ID = "demo-ms-rd";
export const EVAL_DEMO_CASE_ID = "SP-001";
export const EVAL_DEMO_TEACHER_ID = "demo-teacher";
export const EVAL_DEMO_STUDENT_A_ID = "demo-student-a";
export const EVAL_DEMO_STUDENT_B_ID = "demo-student-b";

export const EVAL_DEMO_STUDENTS = [
  {
    id: EVAL_DEMO_STUDENT_A_ID,
    loginId: "rd-student01",
    displayName: "検証 学生A",
    studentNumber: "VERIFY-RD-01",
    excludeFromAssessment: true,
  },
  {
    id: EVAL_DEMO_STUDENT_B_ID,
    loginId: "rd-student02",
    displayName: "検証 学生B",
    studentNumber: "VERIFY-RD-02",
    excludeFromAssessment: true,
  },
] as const;
