import { readFileSync, readdirSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { scenes } from './theme-catalog/classic/scenes.mjs';
import { coverageGaps, templates } from './theme-catalog/classic/template-plan.mjs';

const appRoot = 'app/src/main/';
const webRoot = `${appRoot}assets/web/`;
const web = `${webRoot}themes/`;
const java = `${appRoot}java/net/ankio/ledger/`;
const appSource = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const nativeActivity = `${java}ui/MainActivity.kt`;
const classicNative = `${java}ui/theme/classic/ClassicAppearance.kt`;
const classicTheme = { id: 'classic', label: '主题一', name: '77记账经典', displayName: '主题一 · 77记账经典' };
const themeTwo = { id: 'theme-2', label: '主题二', name: '主题二', displayName: '主题二' };
const scenesById = new Map(scenes.map((scene) => [scene.id, scene]));
const modules = [...new Set(scenes.map((scene) => scene.module))];
const kinds = ['页面', '弹窗', '选择器', '原生界面', '公共界面'];
const shotRoot = new URL('./theme-catalog/classic/shots/', import.meta.url);
const themeTwoShotRoot = new URL('./theme-catalog/theme-2/shots/', import.meta.url);
const themeTwoConfirmations = new Set(['delete-record', 'duplicate-record', 'refund-confirm', 'logout']);
const rawKinds = { pages: '页面', overlays: '弹层片段', pickers: '选择片段', components: '组件片段' };
const frameName = (scene, state) => `${scene}--${state}.webp`;

let compiled;

function sourceLocation(file, anchor) {
  const code = appSource(file);
  const offset = code.indexOf(anchor);
  if (offset < 0) throw new Error(`找不到主题覆盖依据：${file} · ${anchor}`);
  return { file, line: code.slice(0, offset).split('\n').length };
}

function sceneSources(scene, claims) {
  return [...new Map(scene.refs.map((id) => {
    const { file, line } = claims.get(id);
    return [file, { file, line }];
  })).values()];
}

function compileTemplates() {
  const families = new Map();
  const membership = new Map();
  const stateGaps = new Map();
  for (const { id, name, contract, base, reuse, adapt } of templates) {
    if (families.has(id)) throw new Error(`模板族标识重复：${id}`);
    const members = [
      ...base.map((sceneId) => ({ sceneId, work: reuse ? 'reuse' : 'separate', note: '' })),
      ...Object.entries(adapt).map(([sceneId, note]) => ({ sceneId, work: 'adapt', note })),
    ].map(({ sceneId, work, note }) => {
      const scene = scenesById.get(sceneId);
      if (!scene || membership.has(sceneId)) throw new Error(`无效或重复的模板界面：${sceneId}`);
      membership.set(sceneId, id);
      return { scene, work, note };
    });
    const platforms = new Set(members.map(({ scene }) => scene.kind === '原生界面' ? 'Android' : 'WebView'));
    if (platforms.size !== 1) throw new Error(`模板族不能混用原生界面和 WebView：${id}`);
    families.set(id, {
      id, name: name ?? members[0].scene.name, contract, platform: [...platforms][0], members, surfaceGaps: [],
    });
  }
  const unclassified = scenes.filter(({ id }) => !membership.has(id));
  if (unclassified.length) throw new Error(`未归入模板族：${unclassified.map(({ id }) => id).join('、')}`);

  const gapIds = new Set();
  for (const gap of coverageGaps) {
    if (gapIds.has(gap.id)) throw new Error(`主题覆盖缺口标识重复：${gap.id}`);
    gapIds.add(gap.id);
    const sources = gap.locations.map(([file, anchor]) => sourceLocation(webRoot + file, anchor));
    const row = { rowType: 'gap', id: `gap:${gap.id}`, gap: gap.kind, name: gap.name, note: gap.note, sources };
    if (gap.kind === 'surface') {
      const family = families.get(gap.familyId);
      if (!family || scenesById.has(gap.id)) throw new Error(`无效的缺界面条目：${gap.id}`);
      family.surfaceGaps.push({ ...row, entry: gap.entry, module: gap.module, work: 'adapt' });
    } else {
      const scene = scenesById.get(gap.sceneId);
      if (!scene || scene.states.some(({ name }) => name === gap.name)) throw new Error(`无效的缺状态条目：${gap.id}`);
      const entries = stateGaps.get(gap.sceneId) ?? [];
      entries.push({ ...row, entry: scene.entry, sceneId: scene.id });
      stateGaps.set(gap.sceneId, entries);
    }
  }
  return { families, membership, stateGaps };
}

export function loadThemeCatalog() {
  if (compiled) return compiled;
  const source = appSource(`${web}surfaces.js`);
  const registry = JSON.parse(source.slice(source.indexOf('const LedgerThemeSurfaces = ') + 'const LedgerThemeSurfaces = '.length).trim().slice(0, -1));
  const roots = ['pages', 'overlays', 'pickers', 'components', 'foundation'];
  const viewSources = roots.flatMap((dir) => {
    const path = `${web}classic/${dir}/`;
    return readdirSync(new URL(`../${path}`, import.meta.url))
      .filter((file) => file.endsWith('.js'))
      .map((file) => ({ file: path + file, code: appSource(path + file) }));
  });
  const claims = new Map();
  function register(id, kind, file, index = 0, code = '') {
    if (claims.has(id)) throw new Error(`主题工程标识重复：${id}`);
    claims.set(id, { id, kind, file, line: code.slice(0, index).split('\n').length, scenes: [] });
  }
  for (const [group, ids] of Object.entries(registry)) {
    for (const id of ids) {
      const match = new RegExp(`^  (?:"${id}"|'${id}'|${id}):`, 'm');
      const view = viewSources.find(({ code }) => match.test(code));
      if (!view) throw new Error(`找不到主题工程标识：${id}`);
      register(id, rawKinds[group], view.file, view.code.search(match), view.code);
    }
  }
  const idsFile = `${java}ui/theme/AppAppearance.kt`;
  const nativeIds = appSource(idsFile).match(/enum class NativePanelId \{([^}]+)\}/)[1].match(/[A-Z][A-Z_]+/g);
  const activity = appSource(nativeActivity);
  const dialog = `${java}ui/MintDialog.kt`;
  const dialogSource = appSource(dialog);
  for (const id of nativeIds) {
    const match = `NativePanelId.${id}`;
    const owner = activity.includes(match) ? { file: nativeActivity, code: activity } : { file: dialog, code: dialogSource };
    const index = owner.code.indexOf(match);
    if (index < 0) throw new Error(`找不到原生界面入口：${id}`);
    register(id, '原生视图', owner.file, index, owner.code);
  }
  const shell = `${web}classic/foundation/shell.js`;
  register('shell', '公共外壳', shell);
  register('native-backup-confirmation', '原生视图', nativeActivity, activity.indexOf('RESTORE_REQUEST ->'), activity);
  const nativeVisuals = appSource(classicNative);
  register('native-recognition-banner', '原生视图', classicNative, nativeVisuals.indexOf('override fun recognitionBanner'), nativeVisuals);

  if (scenesById.size !== scenes.length) throw new Error('主题界面标识重复');
  for (const scene of scenes) {
    if (new Set(scene.states.map((state) => state.id)).size !== scene.states.length) throw new Error(`界面状态标识重复：${scene.id}`);
    for (const id of scene.refs) {
      const fragment = claims.get(id);
      if (!fragment) throw new Error(`界面 ${scene.id} 引用了不存在的工程标识：${id}`);
      fragment.scenes.push({ id: scene.id, name: scene.name, module: scene.module });
    }
  }
  const unattached = [...claims.values()].filter((item) => item.scenes.length === 0);
  if (unattached.length) throw new Error(`主题工程片段未归类：${unattached.map((item) => item.id).join('、')}`);
  for (const [id, file, name] of [
    ['android-keyboard', `${web}classic/overlays/editor-forms.js`, '系统键盘'],
    ['android-document-picker', nativeActivity, '系统文件选择'],
    ['android-permission-dialog', `${java}ui/PermissionSetupController.kt`, '系统权限弹框'],
    ['android-settings', `${java}ui/PermissionSetupController.kt`, 'Android 设置'],
  ]) claims.set(id, { id, kind: '系统边界', file, line: 1, name, scenes: [] });
  compiled = { claims, fragmentKinds: [...new Set([...claims.values()].map((item) => item.kind))], ...compileTemplates() };
  return compiled;
}

async function shots(root = shotRoot) {
  return new Set(await readdir(root));
}

function gapsForScene(scene, missing, { claims, stateGaps }) {
  return [
    ...(stateGaps.get(scene.id) ?? []),
    ...missing.map((state) => ({
      rowType: 'gap', id: `gap:shot:${scene.id}:${state.id}`, gap: 'screenshot',
      name: state.name, sceneId: scene.id, stateId: state.id, entry: scene.entry, sources: sceneSources(scene, claims),
    })),
  ];
}

const gapKinds = (rows) => [...new Set(rows.flatMap((row) => row.rowType === 'gap' ? [row.gap] : row.gaps))];

function templateRows(params, catalog, captures, matches, inModule, inKind, targetShots) {
  const planning = params.view === 'plan';
  const { work: workFilter, gap: gapFilter } = planning ? params : {};
  const workMatches = (work) => !workFilter || workFilter === work;
  const gapMatches = (gap) => !gapFilter || gapFilter === gap;
  return [...catalog.families.values()].flatMap((family) => {
    const { id, name, platform, members, contract } = family;
    const tagGap = (row) => ({ ...row, template: { id, name } });
    const familyMatch = matches(`${name} ${id}`);
    let showReuse = false;
    const sceneRows = members.flatMap(({ scene, work, note }) => {
      if (!inModule(scene.module) || !inKind(scene.kind) || !workMatches(work)) return [];
      const sceneMatch = familyMatch || matches(`${scene.name} ${scene.id}`);
      const missing = scene.states.filter((state) => !captures.has(frameName(scene.id, state.id)));
      const gaps = planning ? gapsForScene(scene, missing, catalog).filter((row) =>
        gapMatches(row.gap) && (sceneMatch || matches(`${row.name} ${row.stateId ?? ''}`))) : [];
      if ((!sceneMatch || gapFilter) && !gaps.length) return [];
      if (planning && work === 'reuse') showReuse = true;
      // The recommendation belongs to the target plan. The scene is reference evidence.
      const recommendation = planning ? { work, note: note || contract } : undefined;
      const targetImageStates = targetShots && themeTwoConfirmations.has(scene.id)
        ? scene.states.filter(({ id }) => targetShots.has(frameName(scene.id, id))).map(({ id }) => id)
        : undefined;
      return [{
        rowType: 'scene', id: scene.id, name: scene.name, kind: scene.kind, module: scene.module, platform,
        stateCount: scene.states.length, capturedCount: scene.states.length - missing.length,
        recommendation, work: planning && work !== 'reuse' ? work : undefined,
        gaps: gapKinds(gaps), children: gaps.map(tagGap),
        ...(targetImageStates?.length ? { targetImageStates } : {}),
      }];
    });
    const absent = planning ? family.surfaceGaps.filter((row) =>
      gapMatches(row.gap) && workMatches(row.work) && inModule(row.module) &&
      (familyMatch || matches(`${row.name} ${row.id}`))).map(tagGap) : [];
    const children = [...sceneRows, ...absent];
    if (!children.length) return [];
    if (planning && members.length === 1 && children.length === 1 && name === sceneRows[0]?.name && !showReuse) {
      return sceneRows;
    }
    return [{
      rowType: 'family', id: `family:${id}`, name, platform, children,
      sceneCount: sceneRows.length,
      stateCount: sceneRows.reduce((sum, row) => sum + row.stateCount, 0),
      capturedCount: sceneRows.reduce((sum, row) => sum + row.capturedCount, 0),
      work: showReuse ? 'reuse' : undefined, gaps: gapKinds(children),
    }];
  });
}

async function listClassicCatalog(params, page, size, targetShots) {
  const catalog = loadThemeCatalog();
  const { claims, fragmentKinds } = catalog;
  const { view, query, kind, module } = params;
  const matches = (value) => value.toLowerCase().includes(query);
  const inModule = (value) => !module || value === module;
  const inKind = (value) => !kind || value === kind;
  let rows;
  if (view === 'fragments') {
    rows = [...claims.values()].filter((row) => inKind(row.kind) &&
      (!module || row.scenes.some((scene) => inModule(scene.module))) &&
      matches(`${row.id} ${row.name || ''} ${row.file} ${row.scenes.map((scene) => scene.name).join(' ')}`));
  } else {
    rows = templateRows(params, catalog, await shots(), matches, inModule, inKind, targetShots);
  }
  return { modules, kinds: view === 'fragments' ? fragmentKinds : kinds, total: rows.length, items: rows.slice((page - 1) * size, page * size) };
}

async function classicScene(id) {
  const { claims, families, membership } = loadThemeCatalog();
  const scene = scenesById.get(id);
  if (!scene) return null;
  const captures = await shots();
  const familyId = membership.get(id);
  const family = families.get(familyId);
  return {
    id: scene.id, name: scene.name, entry: scene.entry, kind: scene.kind, module: scene.module,
    sources: sceneSources(scene, claims),
    template: { id: familyId, name: family.name },
    states: scene.states.map((state) => ({ ...state, hasImage: captures.has(frameName(id, state.id)) })),
  };
}

async function readScreenshot(root, id, state) {
  if (!scenesById.get(id)?.states.some((item) => item.id === state)) return null;
  try {
    return await readFile(new URL(frameName(id, state), root));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const workspaces = new Map([
  [classicTheme.id, {
    theme: classicTheme, views: ['scenes', 'fragments'], referenceTheme: null,
    list: listClassicCatalog, getScene: classicScene,
    getScreenshot: (id, state) => readScreenshot(shotRoot, id, state),
  }],
  [themeTwo.id, {
    theme: themeTwo, views: ['plan'], referenceTheme: classicTheme,
    list: async (params, page, size) => listClassicCatalog(params, page, size, await shots(themeTwoShotRoot)),
    getScreenshot: (id, state) => themeTwoConfirmations.has(id) ? readScreenshot(themeTwoShotRoot, id, state) : null,
  }],
]);

export function getThemeWorkspace(id) {
  return workspaces.get(id);
}
