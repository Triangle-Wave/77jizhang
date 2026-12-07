(() => {
 const listeners = new Map();

 function getSet(event) {
  let set = listeners.get(event);
  if (!set) {
   set = new Set();
   listeners.set(event, set);
  }
  return set;
 }

 function on(event, handler) {
  if (!event || typeof handler !== 'function') return () => {};
  const set = getSet(event);
  set.add(handler);
  return () => off(event, handler);
 }

 function off(event, handler) {
  const set = listeners.get(event);
  if (set) set.delete(handler);
 }

 function emit(event, payload) {
  const set = listeners.get(event);
  if (!set || !set.size) return;
  Array.from(set).forEach(handler => {
   try {
    handler(payload);
   } catch (error) {
    console.error(`[LedgerLifecycle:${event}]`, error);
   }
  });
 }

 const PREFS_KEY = 'ledger.toolbox.prefs.v1';
 const TOOLBOX_MODULES = [
  { id: 'cooling', label: '消费冷静期', desc: '冲动消费缓冲倒计时与决定提醒', mode: 'auto' },
  { id: 'installment', label: '分期与循环账单', desc: '按期摊销分摊与账期进度', mode: 'auto' },
  { id: 'budget', label: '月度预算看板', desc: '安全可花额度与每日预算基准', mode: 'manual' },
  { id: 'credit', label: '信用卡周期账单', desc: '免息期窗口与还款日倒计时', mode: 'manual' },
  { id: 'gear', label: '大件装备回本率', desc: '按使用次数与持有天数核算单次成本', mode: 'manual' },
  { id: 'social', label: '人情与借还台账', desc: '应收应付借据与礼金往来统计', mode: 'manual' },
  { id: 'aa', label: '多人AA分摊', desc: '聚餐旅行成员均摊与一键催收海报', mode: 'manual' },
  { id: 'reimburse', label: '报销发票包', desc: '待报销整理与一键导出报销汇总', mode: 'manual' }
 ];

 function loadPrefs() {
  try {
   const raw = localStorage.getItem(PREFS_KEY);
   const parsed = raw ? JSON.parse(raw) : {};
   if (!parsed || typeof parsed !== 'object') return {};
   return parsed;
  } catch (_) {
   return {};
  }
 }

 function savePrefs(next) {
  try {
   localStorage.setItem(PREFS_KEY, JSON.stringify(next || {}));
  } catch (_) {}
  emit('toolbox-prefs-changed', { prefs: loadPrefs() });
 }

 function isModuleEnabled(id, hasActiveData = false) {
  const prefs = loadPrefs();
  if (Object.prototype.hasOwnProperty.call(prefs, id)) {
   return Boolean(prefs[id]);
  }
  const meta = TOOLBOX_MODULES.find(item => item.id === id);
  if (meta?.mode === 'auto') {
   return Boolean(hasActiveData);
  }
  return false;
 }

 function setModuleEnabled(id, enabled) {
  const prefs = loadPrefs();
  prefs[id] = Boolean(enabled);
  savePrefs(prefs);
 }

 function countPinnedModules() {
  const prefs = loadPrefs();
  return TOOLBOX_MODULES.filter(item => Boolean(prefs[item.id])).length;
 }

 window.LedgerLifecycle = Object.freeze({
  on,
  off,
  emit
 });

 window.LedgerToolboxPrefs = Object.freeze({
  KEY: PREFS_KEY,
  MODULES: TOOLBOX_MODULES,
  load: loadPrefs,
  save: savePrefs,
  isEnabled: isModuleEnabled,
  setEnabled: setModuleEnabled,
  countPinned: countPinnedModules
 });
})();
