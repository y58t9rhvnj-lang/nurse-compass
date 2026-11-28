/**
 * Editor toolbar fit for iPad portrait / landscape.
 * Primary actions (＋カード, 保存) stay visible; title / print yield first.
 */

export const IPAD_LANDSCAPE_WIDTHS = [
  1024, 1080, 1112, 1133, 1180, 1194, 1366,
] as const;

export const IPAD_PORTRAIT_WIDTHS = [744, 768, 810, 820, 834] as const;

export const TOOLBAR_COMPACT_MAX_WIDTH = 1279;
export const TOOLBAR_STACK_BREAKPOINT_PX = 900;

export function toolbarChromeMetrics(clientWidth: number): {
  compact: boolean;
  showDev: boolean;
  stacked: boolean;
  paddingX: number;
  gap: number;
  titleMinWidth: number;
} {
  const compact = clientWidth <= TOOLBAR_COMPACT_MAX_WIDTH;
  const stacked = clientWidth < TOOLBAR_STACK_BREAKPOINT_PX;
  return {
    compact,
    showDev: !compact,
    stacked,
    paddingX: compact ? 8 : 12,
    gap: compact ? 4 : 8,
    titleMinWidth: stacked ? 64 : 48,
  };
}

export function toolbarStacks(clientWidth: number): boolean {
  return toolbarChromeMetrics(clientWidth).stacked;
}

/**
 * Conservative required width: shrink-0 chrome + a short title.
 * Dynamic Type on iPad is covered by the compact button paddings.
 */
export function estimatedToolbarRequiredWidth(clientWidth: number): number {
  const m = toolbarChromeMetrics(clientWidth);
  if (m.stacked) {
    return estimatedStackedPrimaryRowWidth(clientWidth);
  }
  const left = 70 + 64 + 88 + 44 + 44 + 52 + m.gap * 5;
  const zoom = 36 + 56 + 80;
  const print = 52;
  const dev = m.showDev ? 40 + m.gap : 0;
  const right = dev + zoom + print + m.gap * 3;
  return m.paddingX * 2 + left + m.titleMinWidth + right + m.gap * 2;
}

export function estimatedStackedPrimaryRowWidth(clientWidth: number): number {
  const m = toolbarChromeMetrics(clientWidth);
  const back = 70;
  const add = 88;
  const save = 52;
  const overflow = 44;
  return (
    m.paddingX * 2 +
    back +
    add +
    save +
    m.titleMinWidth +
    overflow +
    m.gap * 4
  );
}

export function estimatedStackedSecondaryRowWidth(clientWidth: number): number {
  const m = toolbarChromeMetrics(clientWidth);
  const form3 = 64;
  const undo = 44;
  const redo = 44;
  const zoom = 36 + 56 + 80;
  return m.paddingX * 2 + form3 + undo + redo + zoom + m.gap * 4;
}

export function toolbarRowFits(clientWidth: number): boolean {
  if (toolbarStacks(clientWidth)) {
    return (
      estimatedStackedPrimaryRowWidth(clientWidth) <= clientWidth &&
      estimatedStackedSecondaryRowWidth(clientWidth) <= clientWidth
    );
  }
  return estimatedToolbarRequiredWidth(clientWidth) <= clientWidth;
}

export function toolbarOverflows(input: {
  clientWidth: number;
  scrollWidth: number;
}): boolean {
  return input.scrollWidth > input.clientWidth;
}
