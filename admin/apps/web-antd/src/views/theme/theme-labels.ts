import type { ThemeGapKind, ThemeWork } from '#/api/theme';

export const workLabels = {
  reuse: { color: 'success', label: '直接复用' },
  adapt: { color: 'blue', label: '需适配' },
  separate: { color: 'purple', label: '单独做' },
} satisfies Record<ThemeWork, { color: string; label: string }>;

export const gapLabels = {
  surface: { color: 'error', label: '缺界面' },
  state: { color: 'warning', label: '缺状态' },
  screenshot: { color: 'default', label: '仅缺截图' },
} satisfies Record<ThemeGapKind, { color: string; label: string }>;
