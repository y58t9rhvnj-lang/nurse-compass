/** Demo eval UI is development-only. Production builds compile this to false. */
export function isRelatedDiagramEvalDemoEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}
