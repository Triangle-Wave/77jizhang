import { requestClient } from './request';

export type ThemeView = 'scenes' | 'plan' | 'fragments';
export type ThemeWork = 'adapt' | 'reuse' | 'separate';
export type ThemeGapKind = 'screenshot' | 'state' | 'surface';
export type ThemeFilters = { gap?: ThemeGapKind; kind?: string; module?: string; query?: string; work?: ThemeWork };
export type ThemeIdentity = { displayName: string; id: string; label: string; name: string };
export type ThemeCatalogContext = { referenceTheme: ThemeIdentity | null; theme: ThemeIdentity };
export type ThemeSource = { file: string; line: number };
type SceneIdentity = { id: string; kind: string; module: string; name: string };
type CaptureCounts = { capturedCount: number; stateCount: number };
type GapSummary = { gaps: ThemeGapKind[]; work?: ThemeWork };
type Platform = 'Android' | 'WebView';
type ThemeRecommendation = { note: string; work: ThemeWork };
export type ThemeGapRow = {
  entry: string;
  gap: ThemeGapKind;
  id: string;
  name: string;
  note?: string;
  rowType: 'gap';
  sceneId?: string;
  sources: ThemeSource[];
  stateId?: string;
  template: { id: string; name: string };
  work?: ThemeWork;
};
export type ThemeSceneRow = SceneIdentity & CaptureCounts & GapSummary & {
  children: ThemeGapRow[];
  platform: Platform;
  recommendation?: ThemeRecommendation;
  rowType: 'scene';
  targetImageStates?: string[];
};
export type ThemeFamilyRow = CaptureCounts & GapSummary & {
  children: (ThemeGapRow | ThemeSceneRow)[];
  id: string;
  name: string;
  platform: Platform;
  rowType: 'family';
  sceneCount: number;
};
export type ThemeFragmentRow = ThemeSource & {
  id: string;
  kind: string;
  name?: string;
  scenes: Pick<SceneIdentity, 'id' | 'module' | 'name'>[];
};
export type ThemeScene = SceneIdentity & {
  entry: string;
  sources: ThemeSource[];
  states: { hasImage: boolean; id: string; name: string }[];
  template: { id: string; name: string };
};
export type ThemeCatalogRow = ThemeFamilyRow | ThemeFragmentRow | ThemeGapRow | ThemeSceneRow;
export type ThemeDetailTarget = { isReference: boolean; source: ThemeIdentity } & (
  { gap: ThemeGapRow } | {
    recommendation?: ThemeRecommendation;
    sceneId: string;
    targetImages?: { source: ThemeIdentity; states: string[] };
  }
);

const root = (themeId: string) => `/themes/${themeId}`;

export const getThemeCatalog = (themeId: string, view: ThemeView, filters: ThemeFilters, page: number, size: number) =>
  requestClient.get<ThemeCatalogContext & {
    items: ThemeCatalogRow[];
    kinds: string[];
    modules: string[];
    total: number;
  }>(`${root(themeId)}/catalog`, { params: { ...filters, page, size, view } });

export const getThemeScene = (themeId: string, id: string) =>
  requestClient.get<ThemeScene>(`${root(themeId)}/scenes/${id}`);
export const themeImageUrl = (themeId: string, id: string, state: string) =>
  `/api/admin${root(themeId)}/screenshots/${id}/${state}`;
