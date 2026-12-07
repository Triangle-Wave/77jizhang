'use strict';

(() => {
  const INVITE_RE = /77BOOK[\u2014\u2013\u2212-]([A-HJ-NP-Z2-9]{6})/i;
  const BARE_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/i;
  const RECENTS_KEY = 'hm_aa_recent_books_v2';
  const IDENTITY_KEY_PREFIX = 'hm_aa_identity_v2:';
  const QUICK_MERCHANTS = ['餐饮', '住宿', '交通', '门票', '酒水', '采购'];

  const appEl = document.getElementById('aa-h5-app');
  const sheetRootEl = document.getElementById('aa-sheet-root');
  const toastEl = document.getElementById('toast');

  const state = {
    cfg: null,
    view: 'home', // 'home' | 'book' | 'error'
    isDemo: false,
    inviteCode: '',
    book: null,
    snapshot: null,
    me: '',
    tab: 'bills', // 'bills' | 'members' | 'logs'
    billFilter: 'all', // 'all' | 'mine' | 'paid'
    showFullPlan: false,
    showAddMember: false,
    showShellIdentities: false,
    errorMsg: '',
    loading: false,
    busy: false,
    sheet: null, // { type: 'receipt'|'bill'|'settle'|'pay_info'|'poster', ... }
    demoState: null,
  };

  let toastTimer = null;

  // ---------- Basic Helpers ----------
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function toast(msg) {
    if (!toastEl || !msg) return;
    toastEl.textContent = String(msg);
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2800);
  }

  function cleanName(raw) {
    const s = String(raw ?? '').trim().replace(/^@+/, '').trim();
    if (!s || s.length > 20 || /[\x00-\x1f,"\\]/.test(s)) return '';
    return s;
  }

  function cleanBillTitle(rawTitle, entryKind, payer, settleTo) {
    if (entryKind === 'SETTLEMENT' && payer && settleTo) {
      return `${payer} 结清给 ${settleTo}`;
    }
    const text = String(rawTitle ?? '').trim();
    if (!text) return '消费记录';
    return text.replace(/@([^\s→,，:：]+)/g, '$1');
  }

  function extractInviteCode(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return '';
    const m = text.match(INVITE_RE);
    if (m) return `77BOOK-${m[1].toUpperCase()}`;
    const compact = text.replace(/\s+/g, '');
    if (BARE_CODE_RE.test(compact)) return `77BOOK-${compact.toUpperCase()}`;
    return '';
  }

  function fmtCents(cents, showPlus = false) {
    const n = Number(cents || 0);
    const abs = Math.abs(n);
    const sign = n < 0 ? '−' : (showPlus && n > 0 ? '+' : '');
    const str = (abs / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${sign}¥${str}`;
  }

  function fmtPlainYuan(cents) {
    return (Math.abs(Number(cents || 0)) / 100).toFixed(2);
  }

  function parseYuanInput(text) {
    const clean = String(text ?? '').trim().replace(/[¥,\s]/g, '');
    if (!clean) return 0;
    if (!/^\d+(?:\.\d{0,2})?$/.test(clean)) return -1;
    const cents = Math.round(Number(clean) * 100);
    return Number.isFinite(cents) && cents >= 0 && cents <= 99999999999 ? cents : -1;
  }

  function fmtShortDate(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function fmtDateTime(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}月${day}日 ${hh}:${mm}`;
  }

  function fmtRelative(ms) {
    if (!ms) return '';
    const diff = Date.now() - Number(ms);
    if (diff < 60_000) return '刚刚查看';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
    return fmtShortDate(ms);
  }

  function fmtTenths(tenths) {
    const n = Math.trunc(Number(tenths || 0));
    if (n % 10 === 0) return `${n / 10}份`;
    return `${(n / 10).toFixed(1)}份`;
  }

  function genUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function isWechatBrowser() {
    return /MicroMessenger/i.test(navigator.userAgent || '');
  }

  function copyText(text, okMsg = '已复制') {
    if (!text) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => toast(okMsg)).catch(() => fallbackCopy(text, okMsg));
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(okMsg);
    } catch (_) {
      toast('请长按文本手动复制');
    }
    document.body.removeChild(ta);
  }

  // ---------- Local Storage (Recent Books & Selected Identity) ----------
  function loadRecents() {
    try {
      const raw = localStorage.getItem(RECENTS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveRecentBook(book, snapshot, meName) {
    if (!book || !book.inviteCode || state.isDemo) return;
    const list = loadRecents().filter((item) => item.inviteCode !== book.inviteCode);
    list.unshift({
      inviteCode: book.inviteCode,
      bookUid: book.bookUid,
      name: book.name || '多人 AA 账本',
      me: meName || '',
      isLocked: !!book.aaState?.isLocked,
      billCount: Number(snapshot?.rawPlan?.billCount || 0),
      totalExpenseCents: Number(snapshot?.rawPlan?.totalExpenseCents || 0),
      visitedAt: Date.now(),
    });
    try {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, 12)));
    } catch (_) {}
  }

  function removeRecentBook(inviteCode) {
    const next = loadRecents().filter((item) => item.inviteCode !== inviteCode);
    try {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function loadSavedIdentity(bookUid) {
    if (!bookUid) return '';
    try {
      return cleanName(localStorage.getItem(IDENTITY_KEY_PREFIX + bookUid) || '');
    } catch (_) {
      return '';
    }
  }

  function saveIdentity(bookUid, name) {
    if (!bookUid || state.isDemo) return;
    try {
      if (name) localStorage.setItem(IDENTITY_KEY_PREFIX + bookUid, name);
      else localStorage.removeItem(IDENTITY_KEY_PREFIX + bookUid);
    } catch (_) {}
  }

  // ---------- Network & RPC ----------
  async function loadConfig() {
    if (state.cfg) return state.cfg;
    const res = await fetch('/pwa/config.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('无法读取服务配置');
    const cfg = await res.json();
    if (!cfg?.anonKey) throw new Error('服务配置无效');
    state.cfg = cfg;
    return cfg;
  }

  async function guestRpc(fnName, params) {
    const cfg = await loadConfig();
    const res = await fetch(`/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params || {}),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error(data?.message || data?.hint || `请求失败 (${res.status})`);
      err.status = res.status;
      err.code = data?.code || '';
      throw err;
    }
    return data;
  }

  // ---------- Settlement Engine (100% parity with SharedBookSettlement.kt & LedgerStore.kt) ----------
  function compareMemberCodeUnits(a, b) {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  function allocateByWeights(amountCents, weighted) {
    let totalWeight = 0n;
    for (const [, w] of weighted) {
      totalWeight += BigInt(w);
    }
    if (totalWeight <= 0n || amountCents <= 0) return {};
    const amtBig = BigInt(amountCents);
    const parts = weighted.map(([member, weight], order) => {
      const prod = amtBig * BigInt(weight);
      const baseBig = prod / totalWeight;
      const remBig = prod % totalWeight;
      return { member, order, base: Number(baseBig), rem: remBig };
    });
    let baseSum = 0;
    for (const p of parts) baseSum += p.base;
    const extraCount = Math.max(0, amountCents - baseSum);
    const sortedForExtra = [...parts].sort((a, b) => {
      if (a.rem > b.rem) return -1;
      if (a.rem < b.rem) return 1;
      return a.order - b.order;
    });
    const extraSet = new Set(sortedForExtra.slice(0, extraCount).map((p) => p.order));
    const result = {};
    for (const p of parts) {
      result[p.member] = p.base + (extraSet.has(p.order) ? 1 : 0);
    }
    return result;
  }

  function allocateEqual(amountCents, splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex) {
    const requested = new Set(splitMembers.map(cleanName).filter(Boolean));
    const targets = requested.size === 0
      ? defaultTargets
      : (() => {
        const filtered = orderedMembers.filter((m) => requested.has(m));
        return filtered.length ? filtered : defaultTargets;
      })();
    if (!targets.length) return {};
    const count = targets.length;
    const base = Math.floor(amountCents / count);
    const remainder = amountCents % count;
    const startOffset = (priorValidBills + entryIndex) % count;
    const result = {};
    targets.forEach((member, targetIdx) => {
      const relative = (targetIdx - startOffset + count) % count;
      const extra = relative < remainder ? 1 : 0;
      result[member] = base + extra;
    });
    return result;
  }

  function allocateEntryCents(entry, orderedMembers, defaultTargets, priorValidBills, entryIndex) {
    if (entry.splitMode === 'SHARES') {
      const weighted = orderedMembers
        .map((m) => [m, Math.trunc(Number(entry.shareWeights?.[m] || 0))])
        .filter(([, w]) => w > 0);
      if (!weighted.length) {
        return allocateEqual(entry.amountCents, entry.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex);
      }
      return allocateByWeights(entry.amountCents, weighted);
    }
    if (entry.splitMode === 'AMOUNTS') {
      const positive = orderedMembers
        .map((m) => [m, Math.trunc(Number(entry.exactAmounts?.[m] || 0))])
        .filter(([, v]) => v > 0);
      if (!positive.length) {
        return allocateEqual(entry.amountCents, entry.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex);
      }
      const sum = positive.reduce((acc, [, v]) => acc + v, 0);
      if (sum === entry.amountCents) {
        const map = {};
        for (const [m, v] of positive) map[m] = v;
        return map;
      }
      return allocateByWeights(entry.amountCents, positive);
    }
    return allocateEqual(entry.amountCents, entry.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex);
  }

  function settleMinimumTransfers(balances) {
    const debtors = balances
      .filter((b) => b.netCents < 0)
      .map((b) => ({ member: b.member, amount: -b.netCents }))
      .sort((a, b) => (b.amount - a.amount) || compareMemberCodeUnits(a.member, b.member));
    const creditors = balances
      .filter((b) => b.netCents > 0)
      .map((b) => ({ member: b.member, amount: b.netCents }))
      .sort((a, b) => (b.amount - a.amount) || compareMemberCodeUnits(a.member, b.member));

    const transfers = [];

    for (let i = creditors.length - 1; i >= 0; i--) {
      const cred = creditors[i];
      const matchIdx = debtors.findIndex((d) => d.amount === cred.amount && d.amount > 0);
      if (matchIdx >= 0) {
        const deb = debtors.splice(matchIdx, 1)[0];
        transfers.push({ fromMember: deb.member, toMember: cred.member, amountCents: cred.amount });
        creditors.splice(i, 1);
      }
    }

    debtors.sort((a, b) => (b.amount - a.amount) || compareMemberCodeUnits(a.member, b.member));
    creditors.sort((a, b) => (b.amount - a.amount) || compareMemberCodeUnits(a.member, b.member));

    let dIdx = 0;
    let cIdx = 0;
    while (dIdx < debtors.length && cIdx < creditors.length) {
      const deb = debtors[dIdx];
      const cred = creditors[cIdx];
      const amt = Math.min(deb.amount, cred.amount);
      if (amt > 0) {
        transfers.push({ fromMember: deb.member, toMember: cred.member, amountCents: amt });
        deb.amount -= amt;
        cred.amount -= amt;
      }
      if (deb.amount === 0) dIdx++;
      if (cred.amount === 0) cIdx++;
    }
    return transfers;
  }

  function calculateSettlement(members, entries) {
    const participants = [];
    const seen = new Set();
    const addName = (raw) => {
      const n = cleanName(raw);
      if (n && !seen.has(n)) {
        seen.add(n);
        participants.push(n);
      }
    };
    for (const m of members) addName(m);
    for (const e of entries) {
      if (e.kind === 'EXCLUDED') continue;
      addName(e.payer);
      addName(e.settleTo);
      for (const s of (e.splitMembers || [])) addName(s);
      for (const k of Object.keys(e.shareWeights || {})) addName(k);
      for (const k of Object.keys(e.exactAmounts || {})) addName(k);
    }

    if (!participants.length) {
      return {
        members: [],
        totalExpenseCents: 0,
        billCount: 0,
        balances: [],
        transfers: [],
        refundTotalCents: 0,
        settledTotalCents: 0,
        settlementCount: 0,
        allocationsByUid: {},
      };
    }

    const activeSet = new Set(members.map(cleanName).filter(Boolean));
    const defaultTargets = participants.filter((m) => activeSet.has(m));
    const fallbackTargets = defaultTargets.length ? defaultTargets : participants;
    const paid = Object.fromEntries(participants.map((m) => [m, 0]));
    const shouldPay = Object.fromEntries(participants.map((m) => [m, 0]));
    const allocationsByUid = {};

    let grossExpenseCents = 0;
    let refundTotalCents = 0;
    let settledTotalCents = 0;
    let validBills = 0;
    let settlementCount = 0;

    entries.forEach((raw, index) => {
      if (raw.amountCents <= 0 || raw.kind === 'EXCLUDED') {
        allocationsByUid[raw.uid] = {};
        return;
      }
      const payer = cleanName(raw.payer);
      if (!payer || !seen.has(payer)) {
        allocationsByUid[raw.uid] = {};
        return;
      }
      if (raw.kind === 'SETTLEMENT') {
        const target = cleanName(raw.settleTo);
        if (!target || target === payer || !seen.has(target)) {
          allocationsByUid[raw.uid] = {};
          return;
        }
        settlementCount += 1;
        settledTotalCents += raw.amountCents;
        paid[payer] += raw.amountCents;
        paid[target] -= raw.amountCents;
        allocationsByUid[raw.uid] = { [target]: raw.amountCents };
        return;
      }

      const allocated = allocateEntryCents(raw, participants, fallbackTargets, validBills, index);
      allocationsByUid[raw.uid] = allocated;
      if (!Object.keys(allocated).length) return;

      validBills += 1;
      if (raw.kind === 'REFUND') {
        refundTotalCents += raw.amountCents;
        paid[payer] -= raw.amountCents;
        for (const [m, share] of Object.entries(allocated)) {
          shouldPay[m] -= share;
        }
      } else {
        grossExpenseCents += raw.amountCents;
        paid[payer] += raw.amountCents;
        for (const [m, share] of Object.entries(allocated)) {
          shouldPay[m] += share;
        }
      }
    });

    const balances = participants.map((member) => ({
      member,
      paidCents: paid[member] || 0,
      shouldPayCents: shouldPay[member] || 0,
      netCents: (paid[member] || 0) - (shouldPay[member] || 0),
    }));

    const transfers = settleMinimumTransfers(balances);
    return {
      members: participants,
      totalExpenseCents: Math.max(0, grossExpenseCents - refundTotalCents),
      billCount: validBills,
      balances,
      transfers,
      refundTotalCents,
      settledTotalCents,
      settlementCount,
      allocationsByUid,
    };
  }

  function buildSettlementBreakdown(fromHead, toHead, appliedCents, rawBalancesMap, mergeMap) {
    const groupOf = (head) => {
      const list = [];
      for (const [m, b] of rawBalancesMap.entries()) {
        if ((mergeMap.get(m) || m) === head) {
          list.push({ member: m, net: b.netCents });
        }
      }
      return list;
    };

    const gFrom = groupOf(fromHead);
    const gTo = groupOf(toHead);
    if (gFrom.length <= 1 && gTo.length <= 1) {
      return [{ fromMember: fromHead, toMember: toHead, amountCents: appliedCents, note: '' }];
    }

    const legs = [];
    const internalSettle = (group) => {
      const pos = group.filter((x) => x.net > 0).map((x) => ({ ...x }));
      const neg = group.filter((x) => x.net < 0).map((x) => ({ member: x.member, amt: -x.net }));
      for (const p of pos) {
        let left = p.net;
        for (const n of neg) {
          if (left <= 0 || n.amt <= 0) continue;
          const take = Math.min(left, n.amt);
          legs.push({
            fromMember: n.member,
            toMember: p.member,
            amountCents: take,
            note: '合并结算内部自动抵扣',
          });
          left -= take;
          n.amt -= take;
        }
      }
      return neg.filter((n) => n.amt > 0);
    };

    const fromDebtors = internalSettle(gFrom);
    const toInternalPos = (() => {
      const pos = gTo.filter((x) => x.net > 0).map((x) => ({ member: x.member, amt: x.net }));
      const neg = gTo.filter((x) => x.net < 0).map((x) => ({ member: x.member, amt: -x.net }));
      for (const n of neg) {
        let left = n.amt;
        for (const p of pos) {
          if (left <= 0 || p.amt <= 0) continue;
          const take = Math.min(left, p.amt);
          legs.push({
            fromMember: n.member,
            toMember: p.member,
            amountCents: take,
            note: '合并结算内部自动抵扣',
          });
          left -= take;
          p.amt -= take;
        }
      }
      return pos.filter((p) => p.amt > 0);
    })();

    let remaining = appliedCents;
    let dIdx = 0;
    let cIdx = 0;
    while (remaining > 0 && dIdx < fromDebtors.length && cIdx < toInternalPos.length) {
      const d = fromDebtors[dIdx];
      const c = toInternalPos[cIdx];
      const take = Math.min(remaining, d.amt, c.amt);
      if (take > 0) {
        legs.push({
          fromMember: d.member,
          toMember: c.member,
          amountCents: take,
          note: '',
        });
        remaining -= take;
        d.amt -= take;
        c.amt -= take;
      }
      if (d.amt === 0) dIdx++;
      if (c.amt === 0) cIdx++;
    }

    if (remaining > 0) {
      return [{ fromMember: fromHead, toMember: toHead, amountCents: appliedCents, note: '' }];
    }
    return legs;
  }

  function isRecipeCompatible(recipeObj, billAmountCents, aaMeta) {
    if (!recipeObj || typeof recipeObj !== 'object') return false;
    if (Number(recipeObj.amountCents) !== billAmountCents) return false;
    const r = recipeObj.recipe;
    if (!r || r.type !== 'deduct_equal' || aaMeta?.mode !== 'AMOUNTS') return false;
    return true;
  }

  function computeSnapshot(book) {
    const rawMembers = Array.isArray(book.members) ? book.members : [];
    const profilesArr = Array.isArray(book.profiles) ? book.profiles : [];
    const recipesMap = book.recipes && typeof book.recipes === 'object' ? book.recipes : {};
    const settlements = Array.isArray(book.settlements) ? book.settlements : [];
    const logs = Array.isArray(book.logs) ? book.logs : [];
    const aaState = book.aaState || { isLocked: false, lockedBy: null, lockedAt: null };

    const profileMap = new Map();
    for (const p of profilesArr) {
      const name = cleanName(p.memberName);
      if (!name) continue;
      profileMap.set(name, {
        memberName: name,
        mergedInto: cleanName(p.mergedInto),
        defaultParticipate: p.defaultParticipate !== false,
        payNote: String(p.payNote || '').trim(),
        qrDataUrl: p.qrDataUrl || null,
      });
    }

    const baseMembers = [];
    const baseSeen = new Set();
    const addBaseMember = (raw) => {
      const n = cleanName(raw);
      if (n && !baseSeen.has(n)) {
        baseSeen.add(n);
        baseMembers.push(n);
      }
    };
    for (const m of rawMembers) addBaseMember(m.username);
    for (const p of profileMap.keys()) addBaseMember(p);

    const defaultPayer = baseMembers[0] || '我';
    const rawItems = Array.isArray(book.items) ? book.items : [];
    const parsedBills = [];

    for (const item of rawItems) {
      if (item.kind !== 'bill' || item.deleted || !item.data?.record) continue;
      const rec = item.data.record;
      const amt = Math.trunc(Number(rec.amount || 0));
      const direction = rec.direction === 'INCOME' ? 'INCOME' : 'EXPENSE';
      if (rec.state !== 'POSTED' || amt <= 0) continue;

      const isReimbursed = rec.reimburseStatus === 'REIMBURSED';
      const aa = rec.aaMeta && typeof rec.aaMeta === 'object' ? rec.aaMeta : {};
      const rowAuthor = cleanName(item.authorName || rec.authorName);
      const payer = cleanName(aa.payer) || rowAuthor || defaultPayer;
      const settleTo = cleanName(aa.settleTo);
      const aaKind = String(aa.kind || 'EXPENSE').toUpperCase();

      let entryKind = 'EXPENSE';
      if (aaKind === 'SETTLEMENT' && settleTo && settleTo !== payer) {
        entryKind = 'SETTLEMENT';
      } else if (aaKind === 'EXCLUDED') {
        entryKind = 'EXCLUDED';
      } else if (direction === 'INCOME') {
        entryKind = 'REFUND';
      }

      const rawMode = String(aa.mode || 'EQUAL').toUpperCase();
      const splitMode = ['SHARES', 'AMOUNTS', 'EQUAL'].includes(rawMode) ? rawMode : 'EQUAL';

      const shareWeights = {};
      if (aa.shares && typeof aa.shares === 'object') {
        for (const [k, v] of Object.entries(aa.shares)) {
          const ck = cleanName(k);
          const w = Math.trunc(Number(v || 0));
          if (ck && w > 0) shareWeights[ck] = w;
        }
      }

      const exactAmounts = {};
      if (aa.amounts && typeof aa.amounts === 'object') {
        for (const [k, v] of Object.entries(aa.amounts)) {
          const ck = cleanName(k);
          const c = Math.trunc(Number(v || 0));
          if (ck && c > 0) exactAmounts[ck] = c;
        }
      }

      const rawEqMembers = Array.isArray(aa.members) && aa.members.length
        ? aa.members
        : (Array.isArray(rec.splitMembers) ? rec.splitMembers : []);
      const eqMembers = rawEqMembers.map(cleanName).filter(Boolean);

      const effectiveSplits = splitMode === 'SHARES'
        ? Object.keys(shareWeights)
        : splitMode === 'AMOUNTS'
          ? Object.keys(exactAmounts)
          : eqMembers;

      const recipeEntry = recipesMap[item.key];
      const validRecipe = isRecipeCompatible(recipeEntry, amt, { mode: splitMode }) ? recipeEntry.recipe : null;

      parsedBills.push({
        uid: rec.uid || item.key,
        key: item.key,
        revision: Number(item.revision || 0),
        occurredAt: Number(rec.occurredAt || rec.receivedAt || 0),
        merchant: cleanBillTitle(rec.merchant || rec.category, entryKind, payer, settleTo),
        rawMerchant: String(rec.merchant || ''),
        category: String(rec.category || '其他'),
        note: String(rec.note || ''),
        direction,
        amountCents: amt,
        authorName: rowAuthor || payer,
        payer,
        settleTo,
        entryKind,
        splitMode,
        splitMembers: effectiveSplits,
        shareWeights,
        exactAmounts,
        isReimbursed,
        recipe: validRecipe,
      });
    }

    const aaBillsAsc = parsedBills
      .filter((b) => !b.isReimbursed)
      .sort((a, b) => (a.occurredAt - b.occurredAt) || compareMemberCodeUnits(a.key, b.key));

    const entries = aaBillsAsc.map((b) => ({
      uid: b.uid,
      amountCents: b.amountCents,
      payer: b.payer,
      splitMembers: b.splitMembers,
      kind: b.entryKind,
      splitMode: b.splitMode,
      shareWeights: b.shareWeights,
      exactAmounts: b.exactAmounts,
      settleTo: b.settleTo,
    }));

    const rawPlan = calculateSettlement(baseMembers, entries);
    const rawBalancesMap = new Map(rawPlan.balances.map((b) => [b.member, b]));

    const validMemberSet = new Set(rawPlan.members);
    const mergeMap = new Map();
    for (const m of rawPlan.members) {
      const target = profileMap.get(m)?.mergedInto || '';
      const targetOfTarget = target ? (profileMap.get(target)?.mergedInto || '') : '';
      if (target && target !== m && validMemberSet.has(target) && !targetOfTarget) {
        mergeMap.set(m, target);
      }
    }

    const heads = rawPlan.members.filter((m) => !mergeMap.has(m));
    const groupChildren = new Map(heads.map((h) => [h, []]));
    for (const m of rawPlan.members) {
      const h = mergeMap.get(m) || m;
      if (h !== m && groupChildren.has(h)) groupChildren.get(h).push(m);
    }

    const groupBalances = heads.map((h) => {
      const membersInGroup = [h, ...(groupChildren.get(h) || [])];
      let net = 0;
      let paid = 0;
      let shouldPay = 0;
      for (const gm of membersInGroup) {
        const rb = rawBalancesMap.get(gm);
        if (rb) {
          net += rb.netCents;
          paid += rb.paidCents;
          shouldPay += rb.shouldPayCents;
        }
      }
      return { member: h, paidCents: paid, shouldPayCents: shouldPay, netCents: net };
    });

    const mergedTransfers = settleMinimumTransfers(groupBalances).map((t) => ({
      ...t,
      breakdown: buildSettlementBreakdown(t.fromMember, t.toMember, t.amountCents, rawBalancesMap, mergeMap),
    }));

    const pendingSettlements = settlements.filter((s) => s.status === 'pending_confirm');
    const confirmedSettlements = settlements.filter((s) => s.status === 'confirmed');
    const pendingByPair = new Map();
    for (const p of pendingSettlements) {
      pendingByPair.set(`${p.fromMember}→${p.toMember}`, p);
    }

    const billsDesc = [...parsedBills].sort((a, b) => (b.occurredAt - a.occurredAt) || compareMemberCodeUnits(b.key, a.key));

    // Identify visible primary members vs hidden shell accounts (defaultParticipate=false & zero financial activity)
    const primaryMembers = [];
    const shellMembers = [];
    for (const m of rawPlan.members) {
      const prof = profileMap.get(m);
      const rb = rawBalancesMap.get(m);
      const hasActivity = rb && (rb.paidCents !== 0 || rb.shouldPayCents !== 0);
      const hasMerge = mergeMap.has(m) || (groupChildren.get(m)?.length || 0) > 0;
      if (prof && prof.defaultParticipate === false && !hasActivity && !hasMerge) {
        shellMembers.push(m);
      } else {
        primaryMembers.push(m);
      }
    }

    // Build pairwise direct debt matrix (before minimum-transfer simplification) for plain-Chinese explanations
    const pairwise = new Map();
    const addPair = (from, to, delta) => {
      if (!from || !to || from === to || !delta) return;
      const f = mergeMap.get(from) || from;
      const t = mergeMap.get(to) || to;
      if (f === t) return;
      const k = `${f}→${t}`;
      pairwise.set(k, (pairwise.get(k) || 0) + delta);
    };
    for (const b of aaBillsAsc) {
      if (b.entryKind === 'EXCLUDED') continue;
      if (b.entryKind === 'SETTLEMENT') {
        addPair(b.payer, b.settleTo, -b.amountCents);
        continue;
      }
      const alloc = rawPlan.allocationsByUid[b.uid] || {};
      const sign = b.entryKind === 'REFUND' ? -1 : 1;
      for (const [m, share] of Object.entries(alloc)) {
        addPair(m, b.payer, sign * share);
      }
    }

    const directNet = (a, b) => (pairwise.get(`${a}→${b}`) || 0) - (pairwise.get(`${b}→${a}`) || 0);

    return {
      aaState,
      members: rawPlan.members,
      primaryMembers,
      shellMembers,
      profileMap,
      mergeMap,
      groupChildren,
      rawPlan,
      rawBalancesMap,
      groupBalancesMap: new Map(groupBalances.map((b) => [b.member, b])),
      mergedTransfers,
      pendingSettlements,
      confirmedSettlements,
      pendingByPair,
      billsDesc,
      aaBillsAsc,
      logs,
      directNet,
    };
  }

  function formatSplitRuleText(bill, snapshot) {
    if (bill.isReimbursed) return '已报销 · 不计入 AA';
    if (bill.entryKind === 'EXCLUDED') return '个人自费 · 不计入 AA';
    if (bill.entryKind === 'SETTLEMENT') return '平账转账';
    if (bill.recipe) {
      const deds = Object.entries(bill.recipe.deductions || {})
        .filter(([, c]) => Number(c) > 0)
        .map(([m, c]) => `${m}自费 ${fmtCents(c)}`);
      const eqCount = Array.isArray(bill.recipe.equalMembers) ? bill.recipe.equalMembers.length : 0;
      const dedTotal = Object.values(bill.recipe.deductions || {}).reduce((acc, c) => acc + Number(c || 0), 0);
      const rest = Math.max(0, bill.amountCents - dedTotal);
      if (deds.length && eqCount > 0) {
        return `${deds.join('、')}，余额 ${fmtCents(rest)} 由 ${eqCount} 人均摊`;
      }
    }
    if (bill.splitMode === 'SHARES') {
      const total = Object.values(bill.shareWeights || {}).reduce((a, b) => a + b, 0);
      const count = Object.keys(bill.shareWeights || {}).length;
      return `${count} 人按份分摊（共 ${fmtTenths(total)}）`;
    }
    if (bill.splitMode === 'AMOUNTS') {
      const count = Object.keys(bill.exactAmounts || {}).length;
      return `${count} 人按指定金额分摊`;
    }
    const count = bill.splitMembers.length || snapshot.members.length;
    return `${count} 人均摊`;
  }

  function explainCrossDebtForMember(meHead, snapshot) {
    const notes = [];
    const myTransfers = snapshot.mergedTransfers.filter(
      (t) => t.fromMember === meHead || t.toMember === meHead,
    );
    const heads = Array.from(snapshot.groupBalancesMap.keys());
    for (const t of myTransfers) {
      const direct = snapshot.directNet(t.fromMember, t.toMember);
      if (direct >= t.amountCents) continue;
      // Look for 1-hop intermediate member B where fromMember owes B and B owes toMember
      let bridge = '';
      let bridgeCents = 0;
      for (const mid of heads) {
        if (mid === t.fromMember || mid === t.toMember) continue;
        const ab = snapshot.directNet(t.fromMember, mid);
        const bc = snapshot.directNet(mid, t.toMember);
        if (ab > 0 && bc > 0) {
          const via = Math.min(ab, bc);
          if (via > bridgeCents) {
            bridgeCents = via;
            bridge = mid;
          }
        }
      }
      if (t.fromMember === meHead) {
        if (bridge) {
          notes.push(
            `转账合并说明：按原始账单你直接欠 ${bridge} ${fmtCents(snapshot.directNet(meHead, bridge))}、${bridge} 又欠 ${t.toMember}；为减少群内多次转账，系统已自动抵消中间环节，由你直接转给 ${t.toMember} ${fmtCents(t.amountCents)}，你的总支出分毫不差。`,
          );
        } else {
          notes.push(
            `转账合并说明：群内多人垫付与消费存在交叉抵扣，系统按最少转账次数合并后，由你直接转给 ${t.toMember} ${fmtCents(t.amountCents)}，你的应付总额保持不变。`,
          );
        }
      } else if (bridge) {
        notes.push(
          `转账合并说明：原本 ${bridge} 需转给你、${t.fromMember} 需转给 ${bridge}；系统已自动抵消中间环节，改由 ${t.fromMember} 直接转给你 ${fmtCents(t.amountCents)}。`,
        );
      } else {
        notes.push(
          `转账合并说明：群内多人消费交叉抵扣后，系统自动指派 ${t.fromMember} 直接向你支付 ${fmtCents(t.amountCents)}，你的应收总额不变。`,
        );
      }
    }
    return notes;
  }

  function buildPersonalReceipt(memberName, snapshot) {
    const meHead = snapshot.mergeMap.get(memberName) || memberName;
    const rawBal = snapshot.rawBalancesMap.get(memberName) || { paidCents: 0, shouldPayCents: 0, netCents: 0 };
    const headBal = snapshot.groupBalancesMap.get(meHead) || rawBal;

    const participated = [];
    const excluded = [];
    const paidItems = [];
    const settledItems = [];

    for (const bill of snapshot.billsDesc) {
      if (bill.entryKind === 'SETTLEMENT') {
        if (bill.payer === memberName || bill.settleTo === memberName) {
          settledItems.push(bill);
        }
        continue;
      }
      if (bill.isReimbursed) {
        excluded.push({ bill, reason: '已报销 · 不计入 AA' });
        continue;
      }
      if (bill.entryKind === 'EXCLUDED') {
        excluded.push({ bill, reason: '个人自费 · 不计入 AA' });
        continue;
      }
      if (bill.payer === memberName) {
        paidItems.push(bill);
      }
      const alloc = snapshot.rawPlan.allocationsByUid[bill.uid] || {};
      const myShare = Number(alloc[memberName] || 0);
      if (myShare > 0) {
        let myDetailRule = formatSplitRuleText(bill, snapshot);
        if (bill.recipe) {
          const personalDed = Number(bill.recipe.deductions?.[memberName] || 0);
          const eqCount = (bill.recipe.equalMembers || []).length;
          if (personalDed > 0 && eqCount > 0) {
            const pubShare = myShare - personalDed;
            myDetailRule = `个人自费 ${fmtCents(personalDed)} + 公共均摊 ${fmtCents(pubShare)}（共${eqCount}人）`;
          } else if (eqCount > 0) {
            myDetailRule = `公共部分 ${eqCount} 人均摊（已剔除他人自费）`;
          }
        } else if (bill.splitMode === 'SHARES') {
          const totalW = Object.values(bill.shareWeights || {}).reduce((a, b) => a + b, 0);
          const myW = Number(bill.shareWeights?.[memberName] || 0);
          myDetailRule = `你占 ${fmtTenths(myW)} / 共 ${fmtTenths(totalW)}`;
        }
        participated.push({ bill, myShareCents: myShare, ruleText: myDetailRule });
      } else {
        const reason = `仅 ${bill.splitMembers.length || snapshot.members.length} 人分摊 · 你未参与`;
        excluded.push({ bill, reason });
      }
    }

    const children = snapshot.groupChildren.get(meHead) || [];
    const mergeInfo = meHead !== memberName
      ? { role: 'child', headName: meHead, myRawNetCents: rawBal.netCents }
      : children.length
        ? {
          role: 'head',
          children: children.map((c) => ({
            name: c,
            rawNetCents: snapshot.rawBalancesMap.get(c)?.netCents || 0,
          })),
        }
        : null;

    const crossDebtNotes = explainCrossDebtForMember(meHead, snapshot);

    return {
      memberName,
      meHead,
      rawBal,
      headBal,
      participated,
      excluded,
      paidItems,
      settledItems,
      mergeInfo,
      crossDebtNotes,
    };
  }

  // ---------- Sandbox Demo Data (?demo=1) ----------
  function makeDemoQrDataUrl(label) {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 240, 240);
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, 204, 204);
    // Corner finder squares
    const drawFinder = (x, y) => {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(x, y, 42, 42);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 8, y + 8, 26, 26);
      ctx.fillStyle = '#18181b';
      ctx.fillRect(x + 14, y + 14, 14, 14);
    };
    drawFinder(32, 32);
    drawFinder(166, 32);
    drawFinder(32, 166);
    // Deterministic crisp dot matrix
    ctx.fillStyle = '#18181b';
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if ((r < 3 && c < 3) || (r < 3 && c > 5) || (r > 5 && c < 3)) continue;
        if ((r * 7 + c * 11) % 3 !== 0) {
          ctx.fillRect(42 + c * 17, 42 + r * 17, 11, 11);
        }
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(62, 102, 116, 36);
    ctx.strokeStyle = '#d94f35';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 104, 112, 32);
    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label || '样板收款码', 120, 125);
    return canvas.toDataURL('image/png');
  }

  function createDemoBook() {
    const base = Date.now() - 2 * 86_400_000;
    const demoBookUid = '00000000-0000-4000-8000-00000000aa01';
    const b1 = '11111111-1111-4111-8111-111111111101';
    const b2 = '11111111-1111-4111-8111-111111111102';
    const b3 = '11111111-1111-4111-8111-111111111103';
    const b4 = '11111111-1111-4111-8111-111111111104';
    const b5 = '11111111-1111-4111-8111-111111111105';
    const demoQr = makeDemoQrDataUrl('阿奇 · 演示码');
    return {
      bookUid: demoBookUid,
      name: '川西四日自驾（样板账本）',
      icon: 'travel',
      totalBudgetCents: 300000,
      inviteCode: '77BOOK-DEMO01',
      revision: 8,
      members: [
        { username: '阿奇', role: 'owner' },
        { username: '林舟', role: 'guest' },
        { username: '苏晴', role: 'guest' },
        { username: '小铭', role: 'guest' },
      ],
      aaState: { isLocked: false, lockedBy: null, lockedAt: null },
      profiles: [
        { memberName: '阿奇', mergedInto: null, defaultParticipate: true, payNote: '微信群内直接转我就行（演示数据）', hasQr: true, qrDataUrl: demoQr },
        { memberName: '苏晴', mergedInto: '林舟', defaultParticipate: true, payNote: '', hasQr: false, qrDataUrl: null },
      ],
      recipes: {
        [b3]: {
          amountCents: 102800,
          recipe: {
            type: 'deduct_equal',
            deductions: { '阿奇': 6800 },
            equalMembers: ['阿奇', '林舟', '苏晴', '小铭'],
          },
        },
      },
      settlements: [],
      logs: [
        { id: 4, actorName: '小铭', actionType: 'add_bill', summary: '小铭 记了一笔「租车退回押金」¥160.00（退款冲抵）', createdAt: base + 90_000_000 },
        { id: 3, actorName: '阿奇', actionType: 'add_bill', summary: '阿奇 记了一笔「包车油费及过路费」¥766.68', createdAt: base + 65_000_000 },
        { id: 2, actorName: '林舟', actionType: 'set_merge', summary: '林舟 将 苏晴 设为由 林舟 合并结算', createdAt: base + 30_000_000 },
        { id: 1, actorName: '小铭', actionType: 'add_bill', summary: '小铭 记了一笔「康定藏式火锅」¥354.00', createdAt: base + 10_000_000 },
      ],
      items: [
        {
          kind: 'bill',
          key: b1,
          revision: 1,
          deleted: false,
          authorName: '小铭',
          data: {
            record: {
              uid: b1, bookUid: demoBookUid, source: 'MANUAL', origin: '样板', text: '康定藏式火锅 354',
              receivedAt: base + 10_000_000, amount: 35400, direction: 'EXPENSE', merchant: '康定藏式火锅',
              category: '餐饮', occurredAt: base + 10_000_000, transactionId: null, reliable: true,
              timeExplicit: true, state: 'POSTED', reason: '样板', note: '第一晚聚餐', identities: [],
              authorName: '小铭',
              aaMeta: { kind: 'EXPENSE', mode: 'EQUAL', payer: '小铭', members: ['阿奇', '林舟', '苏晴', '小铭'] },
            },
          },
        },
        {
          kind: 'bill',
          key: b2,
          revision: 2,
          deleted: false,
          authorName: '阿奇',
          data: {
            record: {
              uid: b2, bookUid: demoBookUid, source: 'MANUAL', origin: '样板', text: '烧烤夜宵加啤酒 312',
              receivedAt: base + 20_000_000, amount: 31200, direction: 'EXPENSE', merchant: '烧烤夜宵加啤酒',
              category: '餐饮', occurredAt: base + 20_000_000, transactionId: null, reliable: true,
              timeExplicit: true, state: 'POSTED', reason: '样板', note: '林舟不喝酒没参与', identities: [],
              authorName: '阿奇',
              aaMeta: { kind: 'EXPENSE', mode: 'EQUAL', payer: '阿奇', members: ['阿奇', '苏晴', '小铭'] },
            },
          },
        },
        {
          kind: 'bill',
          key: b3,
          revision: 3,
          deleted: false,
          authorName: '林舟',
          data: {
            record: {
              uid: b3, bookUid: demoBookUid, source: 'MANUAL', origin: '样板', text: '松赞林卡观景民宿 1028',
              receivedAt: base + 40_000_000, amount: 102800, direction: 'EXPENSE', merchant: '松赞林卡观景民宿',
              category: '住宿', occurredAt: base + 40_000_000, transactionId: null, reliable: true,
              timeExplicit: true, state: 'POSTED', reason: '样板', note: '含阿奇升级套房自费 ¥68', identities: [],
              authorName: '林舟',
              aaMeta: {
                kind: 'EXPENSE', mode: 'AMOUNTS', payer: '林舟',
                amounts: { '阿奇': 30800, '林舟': 24000, '苏晴': 24000, '小铭': 24000 },
              },
            },
          },
        },
        {
          kind: 'bill',
          key: b4,
          revision: 4,
          deleted: false,
          authorName: '阿奇',
          data: {
            record: {
              uid: b4, bookUid: demoBookUid, source: 'MANUAL', origin: '样板', text: '包车油费及过路费 766.68',
              receivedAt: base + 65_000_000, amount: 76668, direction: 'EXPENSE', merchant: '包车油费及过路费',
              category: '交通', occurredAt: base + 65_000_000, transactionId: null, reliable: true,
              timeExplicit: true, state: 'POSTED', reason: '样板', note: '高速通行+加油', identities: [],
              authorName: '阿奇',
              aaMeta: { kind: 'EXPENSE', mode: 'EQUAL', payer: '阿奇', members: ['阿奇', '林舟', '苏晴', '小铭'] },
            },
          },
        },
        {
          kind: 'bill',
          key: b5,
          revision: 5,
          deleted: false,
          authorName: '小铭',
          data: {
            record: {
              uid: b5, bookUid: demoBookUid, source: 'MANUAL', origin: '样板', text: '租车退回押金 160',
              receivedAt: base + 90_000_000, amount: 16000, direction: 'INCOME', merchant: '租车退回押金',
              category: '退款', occurredAt: base + 90_000_000, transactionId: null, reliable: true,
              timeExplicit: true, state: 'POSTED', reason: '样板', note: '车辆无损退押', identities: [],
              authorName: '小铭',
              aaMeta: { kind: 'REFUND', mode: 'EQUAL', payer: '小铭', members: ['阿奇', '林舟', '苏晴', '小铭'] },
            },
          },
        },
      ],
    };
  }

  function applyDemoAction(action, key, record, payload) {
    const b = state.book;
    const actor = state.me || '小铭';
    const now = Date.now();
    const pushLog = (type, summary) => {
      const nextId = (b.logs[0]?.id || 0) + 1;
      b.logs.unshift({ id: nextId, actorName: actor, actionType: type, summary, createdAt: now });
    };

    if (b.aaState?.isLocked && ['join', 'upsert_bill', 'delete_bill', 'set_merge', 'set_member_pref'].includes(action)) {
      throw new Error('当前处于样板「已锁单结算中」状态，仅可体验打款与收款确认');
    }

    if (action === 'join') {
      if (!b.members.some((m) => m.username === actor)) {
        b.members.push({ username: actor, role: 'guest' });
        pushLog('join', `${actor} 加入了协作账本`);
      }
    } else if (action === 'upsert_bill') {
      const idx = b.items.findIndex((it) => it.key === key);
      const nextRev = ++b.revision;
      const old = idx >= 0 ? b.items[idx].data.record : null;
      if (old && (old.amount !== record.amount || old.direction !== record.direction || old.aaMeta?.payer !== record.aaMeta?.payer)) {
        const oldPayer = old.aaMeta?.payer || b.items[idx].authorName;
        if (actor !== b.items[idx].authorName && actor !== oldPayer) {
          throw new Error('仅原记录人或垫付人可修改总金额、收支类型与垫付人；其他成员可调整参与人');
        }
      }
      const nextItem = {
        kind: 'bill',
        key,
        revision: nextRev,
        deleted: false,
        authorName: old ? b.items[idx].authorName : actor,
        data: { record: { ...record, authorName: old ? b.items[idx].authorName : actor } },
      };
      if (idx >= 0) b.items[idx] = nextItem;
      else b.items.push(nextItem);
      if (payload?.recipe) {
        b.recipes[key] = { amountCents: record.amount, recipe: payload.recipe };
      } else {
        delete b.recipes[key];
      }
      pushLog(idx >= 0 ? 'edit_bill' : 'add_bill', `${actor} ${idx >= 0 ? '更新了' : '记了一笔'}「${record.merchant}」${fmtCents(record.amount)}`);
    } else if (action === 'delete_bill') {
      const idx = b.items.findIndex((it) => it.key === key);
      if (idx < 0) throw new Error('账单不存在');
      const target = b.items[idx];
      const oldPayer = target.data.record.aaMeta?.payer || target.authorName;
      if (actor !== target.authorName && actor !== oldPayer) {
        throw new Error('仅原记录人或垫付成员可删除该账单');
      }
      b.items.splice(idx, 1);
      delete b.recipes[key];
      pushLog('delete_bill', `${actor} 删除了「${target.data.record.merchant}」`);
    } else if (action === 'update_pay_info') {
      const target = payload.memberName || actor;
      let p = b.profiles.find((x) => x.memberName === target);
      if (!p) {
        p = { memberName: target, mergedInto: null, defaultParticipate: true, payNote: '', hasQr: false, qrDataUrl: null };
        b.profiles.push(p);
      }
      p.payNote = payload.payNote || '';
      if ('qrDataUrl' in payload) {
        p.qrDataUrl = payload.qrDataUrl || null;
        p.hasQr = !!p.qrDataUrl;
      }
      pushLog('update_pay_info', `${actor} 更新了收款说明与收款码`);
    } else if (action === 'set_merge') {
      const target = payload.memberName;
      const into = payload.mergedInto || null;
      if (into && b.profiles.some((x) => x.mergedInto === target)) {
        throw new Error(`已有其他同伴合并到「${target}」，请先解除`);
      }
      if (into && b.profiles.some((x) => x.memberName === into && x.mergedInto)) {
        throw new Error(`「${into}」已归入他人合并结算，暂不支持多级嵌套`);
      }
      let p = b.profiles.find((x) => x.memberName === target);
      if (!p) {
        p = { memberName: target, mergedInto: null, defaultParticipate: true, payNote: '', hasQr: false, qrDataUrl: null };
        b.profiles.push(p);
      }
      p.mergedInto = into;
      pushLog('set_merge', into ? `${actor} 将 ${target} 设为由 ${into} 合并结算` : `${actor} 解除了 ${target} 的合并结算`);
    } else if (action === 'set_member_pref') {
      const target = payload.memberName;
      let p = b.profiles.find((x) => x.memberName === target);
      if (!p) {
        p = { memberName: target, mergedInto: null, defaultParticipate: true, payNote: '', hasQr: false, qrDataUrl: null };
        b.profiles.push(p);
      }
      p.defaultParticipate = !!payload.defaultParticipate;
      pushLog('set_member_pref', `${actor} 将 ${target} 设为${p.defaultParticipate ? '默认参与新账单' : '默认不参与新账单'}`);
    } else if (action === 'mark_transfer_sent') {
      const existing = b.settlements.find(
        (s) => s.status === 'pending_confirm' && s.fromMember === payload.fromMember && s.toMember === payload.toMember,
      );
      const rounding = payload.settleMode === 'full' ? payload.actualCents - payload.debtCents : 0;
      if (existing) {
        Object.assign(existing, {
          debtCents: payload.debtCents,
          actualCents: payload.actualCents,
          roundingCents: rounding,
          settleMode: payload.settleMode,
          note: payload.note || '',
          breakdown: payload.breakdown || [],
          updatedAt: now,
        });
      } else {
        b.settlements.unshift({
          id: genUuid(),
          fromMember: payload.fromMember,
          toMember: payload.toMember,
          debtCents: payload.debtCents,
          actualCents: payload.actualCents,
          roundingCents: rounding,
          settleMode: payload.settleMode,
          status: 'pending_confirm',
          note: payload.note || '',
          billKeys: [],
          breakdown: payload.breakdown || [],
          createdBy: actor,
          confirmedBy: null,
          createdAt: now,
          updatedAt: now,
        });
      }
      pushLog('mark_transfer_sent', `${payload.fromMember} 标记已向 ${payload.toMember} 转出 ${fmtCents(payload.actualCents)} · 待收款确认`);
    } else if (action === 'confirm_settlement') {
      let row = payload.settlementId ? b.settlements.find((s) => s.id === payload.settlementId) : null;
      const from = row ? row.fromMember : payload.fromMember;
      const to = row ? row.toMember : payload.toMember;
      if (actor !== to) throw new Error('仅收款人本人可确认收款并完成平账');
      const debt = row ? row.debtCents : payload.debtCents;
      const actual = row ? row.actualCents : payload.actualCents;
      const mode = row ? row.settleMode : payload.settleMode;
      const rounding = row ? row.roundingCents : (mode === 'full' ? actual - debt : 0);
      const legs = (row?.breakdown?.length ? row.breakdown : payload.breakdown?.length ? payload.breakdown : null)
        || [{ fromMember: from, toMember: to, amountCents: mode === 'full' ? debt : actual, note: '' }];
      const newKeys = [];
      legs.forEach((leg, i) => {
        const legKey = genUuid();
        newKeys.push(legKey);
        b.items.push({
          kind: 'bill',
          key: legKey,
          revision: ++b.revision,
          deleted: false,
          authorName: actor,
          data: {
            record: {
              uid: legKey,
              bookUid: b.bookUid,
              source: 'MANUAL',
              origin: '样板',
              text: `${leg.fromMember} 结清给 ${leg.toMember}`,
              receivedAt: now + i,
              occurredAt: now + i,
              amount: leg.amountCents,
              direction: 'EXPENSE',
              merchant: `AA平账：${leg.fromMember} → ${leg.toMember}`,
              category: '转账',
              state: 'POSTED',
              note: leg.note || (rounding !== 0 ? `实收 ${fmtCents(actual)}，抹零差额 ${fmtCents(Math.abs(rounding))}` : 'AA 结清转账'),
              authorName: leg.fromMember,
              aaMeta: { kind: 'SETTLEMENT', payer: leg.fromMember, settleTo: leg.toMember },
            },
          },
        });
      });
      if (row) {
        row.status = 'confirmed';
        row.confirmedBy = actor;
        row.billKeys = newKeys;
        row.updatedAt = now;
      } else {
        b.settlements.unshift({
          id: genUuid(),
          fromMember: from,
          toMember: to,
          debtCents: debt,
          actualCents: actual,
          roundingCents: rounding,
          settleMode: mode,
          status: 'confirmed',
          note: payload.note || '',
          billKeys: newKeys,
          breakdown: legs,
          createdBy: actor,
          confirmedBy: actor,
          createdAt: now,
          updatedAt: now,
        });
      }
      pushLog('confirm_settlement', `${actor} 确认收到 ${from} 的转账 ${fmtCents(actual)}`);
    } else if (action === 'cancel_settlement') {
      const row = b.settlements.find((s) => s.id === payload.settlementId);
      if (row) {
        if (row.status === 'confirmed' && row.billKeys?.length) {
          b.items = b.items.filter((it) => !row.billKeys.includes(it.key));
        }
        row.status = 'cancelled';
        row.updatedAt = now;
        pushLog('cancel_settlement', `${actor} 撤回了 ${row.fromMember} → ${row.toMember} 的结清记录`);
      } else if (key) {
        b.items = b.items.filter((it) => it.key !== key);
        pushLog('cancel_settlement', `${actor} 撤销了一笔平账记录`);
      }
    }
    return b;
  }

  // ---------- Actions & Navigation ----------
  async function submitAction(action, { itemKey = null, record = null, payload = null, expectedRevision = null } = {}) {
    if (state.busy) return null;
    if (!state.me) {
      toast('请先在顶部点选你的名字');
      return null;
    }
    state.busy = true;
    renderAll();
    try {
      let nextBook;
      if (state.isDemo) {
        nextBook = applyDemoAction(action, itemKey, record, payload);
      } else {
        nextBook = await guestRpc('ledger_aa_guest_submit', {
          p_invite_code: state.inviteCode,
          p_actor_name: state.me,
          p_action: action,
          p_item_key: itemKey,
          p_record: record,
          p_payload: payload,
          p_expected_revision: expectedRevision,
        });
      }
      state.book = nextBook;
      state.snapshot = computeSnapshot(nextBook);
      saveRecentBook(nextBook, state.snapshot, state.me);
      return nextBook;
    } catch (err) {
      if (err.status === 409 || String(err.message || '').includes('已被其他人更新')) {
        toast('该账单刚被群友更新，已为你刷新最新数据');
        await openBook(state.inviteCode, { silent: true });
      } else {
        toast(err.message || '操作失败，请重试');
      }
      return null;
    } finally {
      state.busy = false;
      renderAll();
    }
  }

  async function openBook(inviteCode, { silent = false } = {}) {
    const clean = extractInviteCode(inviteCode);
    if (!clean) {
      toast('未识别到有效邀请码（格式如 77BOOK-XXXXXX）');
      return;
    }
    state.isDemo = false;
    state.inviteCode = clean;
    state.errorMsg = '';
    if (!silent) {
      state.loading = true;
      state.view = 'book';
      renderAll();
    }
    try {
      const book = await guestRpc('ledger_aa_guest_view', { p_invite_code: clean });
      state.book = book;
      state.snapshot = computeSnapshot(book);
      const savedMe = loadSavedIdentity(book.bookUid);
      if (savedMe && state.snapshot.members.includes(savedMe)) {
        state.me = savedMe;
      } else if (!state.snapshot.members.includes(state.me)) {
        state.me = '';
      }
      saveRecentBook(book, state.snapshot, state.me);
      state.view = 'book';
      updateUrlQuery(`?join=${encodeURIComponent(clean)}`);
      if (!silent) window.scrollTo(0, 0);
    } catch (err) {
      if (silent) {
        toast(err.message || '刷新失败');
      } else {
        state.view = 'error';
        state.errorMsg = err.message || '无法加载该 AA 账本';
      }
    } finally {
      state.loading = false;
      renderAll();
    }
  }

  function openDemoBook() {
    state.isDemo = true;
    state.inviteCode = '77BOOK-DEMO01';
    state.book = createDemoBook();
    state.snapshot = computeSnapshot(state.book);
    state.me = '小铭';
    state.tab = 'bills';
    state.billFilter = 'all';
    state.view = 'book';
    state.errorMsg = '';
    state.sheet = null;
    updateUrlQuery('?demo=1');
    window.scrollTo(0, 0);
    renderAll();
  }

  function goHome() {
    state.view = 'home';
    state.sheet = null;
    state.showAddMember = false;
    state.errorMsg = '';
    updateUrlQuery('');
    window.scrollTo(0, 0);
    renderAll();
  }

  function updateUrlQuery(queryStr) {
    try {
      const next = `/pwa/${queryStr}`;
      if (location.pathname + location.search !== next) {
        history.replaceState(null, '', next);
      }
    } catch (_) {}
  }

  // ---------- Image Compression (Canvas -> DataURL JPEG <= 60KB, CSP safe) ----------
  function compressQrImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//i.test(file.type)) {
        reject(new Error('请选择图片格式的收款码'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('无法解析该图片'));
        img.onload = () => {
          const tryEncode = (maxDim, quality) => {
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', quality);
          };
          for (const [dim, q] of [[360, 0.82], [340, 0.68], [300, 0.56], [240, 0.45]]) {
            const url = tryEncode(dim, q);
            if (url.length <= 60000) {
              resolve(url);
              return;
            }
          }
          reject(new Error('收款码图片压缩后仍过大，请换一张更清晰的裁剪图'));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Group Poster Canvas -> PNG DataURL ----------
  function renderPosterDataUrl(book, snap) {
    const heads = Array.from(snap.groupBalancesMap.keys());
    const transfers = snap.mergedTransfers;
    const pending = snap.pendingSettlements;

    const W = 750;
    const padX = 44;
    const cardW = W - padX * 2;
    const rowH = 52;
    const transferRows = Math.max(1, transfers.length);
    const pendingRows = pending.length;
    const headerH = 210;
    const membersH = 74 + heads.length * rowH;
    const transfersH = 82 + transferRows * 58 + (pendingRows ? 36 + pendingRows * 48 : 0);
    const footerH = 112;
    const H = headerH + membersH + transfersH + footerH + 72;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f6f5f2';
    ctx.fillRect(0, 0, W, H);

    // Paper receipt card
    const rx = 28;
    const ry = 28;
    const rw = W - 56;
    const rh = H - 56;
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, rx, ry, rw, rh, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(24,24,27,0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header
    let y = ry + 48;
    ctx.fillStyle = '#71717a';
    ctx.font = '600 21px sans-serif';
    ctx.fillText('77记账 · 群 AA 结算对账单', rx + 32, y);

    const statusText = snap.aaState.isLocked ? '已锁单 · 结算中' : '记账进行中';
    ctx.font = '600 20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = snap.aaState.isLocked ? '#b45309' : '#1d6f50';
    ctx.fillText(statusText, rx + rw - 32, y);
    ctx.textAlign = 'left';

    y += 44;
    ctx.fillStyle = '#18181b';
    ctx.font = '700 34px sans-serif';
    ctx.fillText(truncateCanvasText(ctx, book.name || '多人 AA 账本', rw - 64), rx + 32, y);

    y += 40;
    ctx.fillStyle = '#52525b';
    ctx.font = '500 23px sans-serif';
    const metaStr = `实付净支出 ${fmtCents(snap.rawPlan.totalExpenseCents)} · 共 ${snap.rawPlan.billCount} 笔账单 · ${snap.members.length} 位同伴`;
    ctx.fillText(metaStr, rx + 32, y);

    y += 30;
    drawDashedLine(ctx, rx + 32, y, rx + rw - 32, y);

    // Members summary
    y += 44;
    ctx.fillStyle = '#71717a';
    ctx.font = '700 21px sans-serif';
    ctx.fillText('成员收支一览', rx + 32, y);
    ctx.textAlign = 'right';
    ctx.fillText('净应收 / 应付', rx + rw - 32, y);
    ctx.textAlign = 'left';

    y += 18;
    for (const h of heads) {
      y += rowH;
      const b = snap.groupBalancesMap.get(h);
      const kids = snap.groupChildren.get(h) || [];
      const label = kids.length ? `${h}（含 ${kids.join('、')}）` : h;
      ctx.fillStyle = '#18181b';
      ctx.font = '600 24px sans-serif';
      ctx.fillText(truncateCanvasText(ctx, label, rw - 240), rx + 32, y);

      ctx.textAlign = 'right';
      ctx.font = '700 24px sans-serif';
      if (b.netCents > 0) {
        ctx.fillStyle = '#1d6f50';
        ctx.fillText(`收 ${fmtCents(b.netCents)}`, rx + rw - 32, y);
      } else if (b.netCents < 0) {
        ctx.fillStyle = '#d94f35';
        ctx.fillText(`付 ${fmtCents(-b.netCents)}`, rx + rw - 32, y);
      } else {
        ctx.fillStyle = '#71717a';
        ctx.fillText('已两清', rx + rw - 32, y);
      }
      ctx.textAlign = 'left';
    }

    y += 28;
    drawDashedLine(ctx, rx + 32, y, rx + rw - 32, y);

    // Transfers
    y += 44;
    ctx.fillStyle = '#71717a';
    ctx.font = '700 21px sans-serif';
    ctx.fillText(`最优结清方案（${transfers.length} 笔转账）`, rx + 32, y);
    y += 16;

    if (!transfers.length) {
      y += 48;
      ctx.fillStyle = '#1d6f50';
      ctx.font = '600 24px sans-serif';
      ctx.fillText('全员收支已平衡，当前无需互相转账', rx + 32, y);
    } else {
      for (const t of transfers) {
        y += 54;
        const p = snap.pendingByPair.get(`${t.fromMember}→${t.toMember}`);
        ctx.fillStyle = '#18181b';
        ctx.font = '600 24px sans-serif';
        ctx.fillText(`${t.fromMember}  →  ${t.toMember}`, rx + 32, y);

        ctx.textAlign = 'right';
        if (p) {
          ctx.fillStyle = '#b45309';
          ctx.font = '700 23px sans-serif';
          ctx.fillText(`已转 ${fmtCents(p.actualCents)} · 待确认`, rx + rw - 32, y);
        } else {
          ctx.fillStyle = '#d94f35';
          ctx.font = '700 25px sans-serif';
          ctx.fillText(fmtCents(t.amountCents), rx + rw - 32, y);
        }
        ctx.textAlign = 'left';
      }
    }

    y += 34;
    drawDashedLine(ctx, rx + 32, y, rx + rw - 32, y);

    // Footer
    y += 44;
    ctx.fillStyle = '#18181b';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(state.isDemo ? '样板体验账本（仅供交互预览）' : `邀请码：${book.inviteCode}`, rx + 32, y);
    y += 32;
    ctx.fillStyle = '#71717a';
    ctx.font = '500 20px sans-serif';
    ctx.fillText(`生成于 ${fmtDateTime(Date.now())} · 打开群链接核对个人对账小票`, rx + 32, y);

    return canvas.toDataURL('image/png');
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawDashedLine(ctx, x1, y1, x2, y2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(24,24,27,0.18)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function truncateCanvasText(ctx, text, maxW) {
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    let out = s;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  // ---------- Rendering: Layer 0 (Home / Recent Books) ----------
  function renderHomeView() {
    const recents = loadRecents();
    const recentsHtml = recents.length
      ? recents.map((r) => `
          <div class="recent-row">
            <button type="button" class="recent-open" data-open-recent="${esc(r.inviteCode)}">
              <span class="recent-info">
                <span class="recent-title">${esc(r.name)}</span>
                <span class="recent-meta">${esc([
                  r.inviteCode,
                  r.me ? `我的身份：${r.me}` : '未选身份',
                  r.totalExpenseCents ? fmtCents(r.totalExpenseCents) : '',
                  fmtRelative(r.visitedAt),
                ].filter(Boolean).join(' · '))}</span>
              </span>
              <span class="stage-tag${r.isLocked ? ' is-locked' : ''}">${r.isLocked ? '结算中' : '记账中'}</span>
            </button>
            <button type="button" class="recent-del" data-del-recent="${esc(r.inviteCode)}" aria-label="移除历史记录">×</button>
          </div>
        `).join('')
      : '<div class="empty-state"><strong>暂无本机访问记录</strong><span>从微信群点开账本链接，或把群分享文案粘贴到上方即可打开</span></div>';

    appEl.innerHTML = `
      <header class="home-hero">
        <div class="home-brand">
          <img class="home-logo" src="/pwa/icon.svg" alt="" />
          <div>
            <h1>77记账 · 多人 AA 对账单</h1>
            <p>免登录看懂每笔分摊小票、优雅抹零、微信长按识码平账</p>
          </div>
        </div>
      </header>

      <section class="card card-pad" aria-label="邀请码加入">
        <div class="section-label">
          <span>加入群 AA 账本</span>
          <span>支持直接粘贴整段群消息</span>
        </div>
        <div style="margin-top: 10px;">
          <textarea id="home-invite-input" class="paste-box" placeholder="粘贴微信群分享文案、直达链接，或输入 77BOOK-XXXXXX（也可直接输 6 位后缀）"></textarea>
          <div id="home-detected-bar" class="detected-bar" hidden>
            <span id="home-detected-text"></span>
            <span>随时点击打开 ›</span>
          </div>
          <div class="home-join-actions">
            <button type="button" class="btn-primary full-width" id="home-join-btn">进入账本对账</button>
          </div>
        </div>
      </section>

      <section class="card" aria-label="最近访问账本">
        <div class="card-pad" style="padding-bottom: 10px;">
          <div class="section-label">
            <span>最近打开的账本</span>
            <span>${recents.length ? `${recents.length} 个` : '保存在本机'}</span>
          </div>
        </div>
        <div class="recent-list">${recentsHtml}</div>
      </section>

      <section class="card demo-card" aria-label="样板账本体验">
        <div class="demo-head">
          <div>
            <div class="demo-title">川西四日自驾 · 样板体验单</div>
            <p class="demo-desc" style="margin-top:4px;">免邀请码直接上手：体验「个人明白账小票」「剔除没喝酒」「大单扣自费后均摊」「情侣合并结算」「¥390.17 一键抹零」与锁单机制。</p>
          </div>
          <span class="stage-tag is-demo">可交互</span>
        </div>
        <button type="button" class="btn-secondary full-width" id="home-demo-btn">打开样板账本体验 ›</button>
      </section>
    `;

    bindHomeEvents();
  }

  function bindHomeEvents() {
    const inputEl = document.getElementById('home-invite-input');
    const detectedBar = document.getElementById('home-detected-bar');
    const detectedText = document.getElementById('home-detected-text');

    const syncDetected = () => {
      const code = extractInviteCode(inputEl?.value || '');
      if (code) {
        detectedText.textContent = `已识别邀请码：${code}`;
        detectedBar.hidden = false;
      } else {
        detectedBar.hidden = true;
      }
      return code;
    };

    inputEl?.addEventListener('input', syncDetected);
    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const code = syncDetected();
        if (code) openBook(code);
        else toast('请粘贴包含 77BOOK-XXXXXX 的分享文案或输入 6 位邀请码');
      }
    });

    detectedBar?.addEventListener('click', () => {
      const code = syncDetected();
      if (code) openBook(code);
    });

    document.getElementById('home-join-btn')?.addEventListener('click', () => {
      const code = syncDetected();
      if (code) openBook(code);
      else toast('请粘贴包含 77BOOK-XXXXXX 的群分享文案或输入邀请码');
    });

    document.getElementById('home-demo-btn')?.addEventListener('click', () => openDemoBook());

    appEl.querySelectorAll('[data-open-recent]').forEach((btn) => {
      btn.addEventListener('click', () => openBook(btn.dataset.openRecent));
    });
    appEl.querySelectorAll('[data-del-recent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeRecentBook(btn.dataset.delRecent);
        renderAll();
      });
    });
  }

  // ---------- Rendering: Layer 1 (Book Main View) ----------
  function renderHeroReceipt(snap) {
    if (!state.me) {
      return `
        <section class="card hero-receipt" aria-label="个人账单总览">
          <div class="hero-kicker">
            <span>全员实付净支出</span>
            <span>${snap.rawPlan.billCount} 笔 · ${snap.members.length} 人</span>
          </div>
          <div class="hero-amount">${fmtCents(snap.rawPlan.totalExpenseCents)}</div>
          <p class="hero-subline">请先在上方点选你的名字，立即查看你的个人对账小票与转账明细。</p>
        </section>
      `;
    }

    const me = state.me;
    const meHead = snap.mergeMap.get(me) || me;
    const rawBal = snap.rawBalancesMap.get(me) || { paidCents: 0, shouldPayCents: 0, netCents: 0 };
    const headBal = snap.groupBalancesMap.get(meHead) || rawBal;
    const children = snap.groupChildren.get(meHead) || [];
    const receipt = buildPersonalReceipt(me, snap);

    let mergeBannerHtml = '';
    if (meHead !== me) {
      mergeBannerHtml = `<div class="hero-merge-note">已与 <strong>${esc(meHead)}</strong> 合并结算：你个人净额 ${fmtCents(rawBal.netCents, true)}，统一由 ${esc(meHead)} 对外收付。</div>`;
    } else if (children.length) {
      mergeBannerHtml = `<div class="hero-merge-note">你负责与 <strong>${children.map(esc).join('、')}</strong> 合并对外结算（合计净额 ${fmtCents(headBal.netCents, true)}）。</div>`;
    }

    const myOutgoingPending = snap.pendingSettlements.filter((s) => s.fromMember === meHead);
    const myIncomingPending = snap.pendingSettlements.filter((s) => s.toMember === meHead);
    const pendingSentTotal = myOutgoingPending.reduce((acc, p) => acc + Number(p.debtCents || 0), 0);

    let headlineLabel = '我的净结算额';
    let headlineVal = '已全部结清';
    let headlineCls = 'is-clear';
    let subLine = '账目已平衡，无需向群友转出款项';

    const net = headBal.netCents;
    if (net < 0) {
      const debt = -net;
      if (pendingSentTotal > 0 && pendingSentTotal >= debt) {
        headlineLabel = meHead !== me ? `${meHead} 合并结算状态` : '打款状态';
        headlineVal = `已转出 · 待确认`;
        headlineCls = 'is-pending';
        subLine = `已标记转出 ${fmtCents(myOutgoingPending.reduce((a, p) => a + p.actualCents, 0))}，等待收款方确认`;
      } else {
        headlineLabel = meHead !== me ? `${meHead}（含你合并）需支付` : '我需支付';
        headlineVal = fmtCents(debt);
        headlineCls = 'is-pay';
        subLine = myOutgoingPending.length
          ? `其中 ${fmtCents(pendingSentTotal)} 已标转出待确认，剩余待去结清`
          : '点击下方「去结清」可选择抹零凑整与复制转账信息';
      }
    } else if (net > 0) {
      headlineLabel = children.length ? `我（含合并同伴）应收回` : '我应收回';
      headlineVal = fmtCents(net);
      headlineCls = 'is-recv';
      subLine = myIncomingPending.length
        ? `已有 ${myIncomingPending.length} 笔待确认收款，核对后请点确认`
        : '你可以设置收款说明或收款码，方便群友转账';
    } else if (snap.rawPlan.settledTotalCents > 0) {
      subLine = '历史转账已完成平账确认，当前收支两清';
    }

    return `
      <section class="card hero-receipt" aria-label="我的个人结算单">
        ${mergeBannerHtml}
        <div class="hero-kicker">
          <span>${esc(headlineLabel)}</span>
          <span>身份：${esc(me)}</span>
        </div>
        <div class="hero-amount ${headlineCls}">${esc(headlineVal)}</div>
        <p class="hero-subline">${esc(subLine)}</p>
        <dl class="hero-kpis">
          <div class="kpi-cell">
            <dt>我已垫付</dt>
            <dd>${fmtCents(rawBal.paidCents)}</dd>
          </div>
          <div class="kpi-cell">
            <dt>我的应摊</dt>
            <dd>${fmtCents(rawBal.shouldPayCents)}</dd>
          </div>
          <div class="kpi-cell">
            <dt>个人净额</dt>
            <dd>${rawBal.netCents === 0 ? '¥0.00' : fmtCents(rawBal.netCents, true)}</dd>
          </div>
        </dl>
        <button type="button" class="receipt-cta-row" id="open-my-receipt">
          <span>查看我的对账小票</span>
          <span>含 ${receipt.participated.length} 笔分摊 · ${receipt.excluded.length} 笔未参与 ›</span>
        </button>
      </section>
    `;
  }

  function renderSettlementCard(snap) {
    const me = state.me;
    const meHead = me ? (snap.mergeMap.get(me) || me) : '';
    const transfers = snap.mergedTransfers;

    // 1. Incoming pending confirmations targeted at meHead
    const incomingPending = meHead
      ? snap.pendingSettlements.filter((s) => s.toMember === meHead)
      : [];

    // 2. Relevant transfers for meHead
    const myTransfers = meHead
      ? transfers.filter((t) => t.fromMember === meHead || t.toMember === meHead)
      : transfers;
    const otherTransfers = meHead
      ? transfers.filter((t) => t.fromMember !== meHead && t.toMember !== meHead)
      : [];

    const incomingHtml = incomingPending.map((p) => {
      const roundTip = p.roundingCents !== 0
        ? `（${p.roundingCents < 0 ? '抹零' : '凑整'} ${fmtCents(Math.abs(p.roundingCents))}）`
        : (p.settleMode === 'partial' ? '（部分先转）' : '');
      return `
        <div class="settle-item is-incoming-pending">
          <div class="settle-info">
            <div class="settle-route">${esc(p.fromMember)} 已标转出 ${fmtCents(p.actualCents)}${esc(roundTip)}</div>
            <div class="settle-meta">请核对微信/支付宝到账后确认${p.note ? ` · ${esc(p.note)}` : ''}</div>
          </div>
          <div class="settle-end">
            <button type="button" class="settle-act-btn is-emerald" data-confirm-pending="${esc(p.id)}"${state.busy ? ' disabled' : ''}>确认收到</button>
            <button type="button" class="btn-link" data-cancel-settlement="${esc(p.id)}"${state.busy ? ' disabled' : ''}>撤回</button>
          </div>
        </div>
      `;
    }).join('');

    const renderTransferRow = (t, isOther = false) => {
      const pending = snap.pendingByPair.get(`${t.fromMember}→${t.toMember}`);
      const isPayer = meHead && t.fromMember === meHead;
      const isPayee = meHead && t.toMember === meHead;

      let actionHtml = '';
      if (pending) {
        const roundStr = pending.roundingCents !== 0
          ? `（已抹零/凑整 ${fmtCents(Math.abs(pending.roundingCents))}）`
          : '';
        if (isPayee) {
          actionHtml = `
            <button type="button" class="settle-act-btn is-emerald" data-confirm-pending="${esc(pending.id)}"${state.busy ? ' disabled' : ''}>确认收到</button>
          `;
        } else if (isPayer) {
          actionHtml = `
            <button type="button" class="settle-act-btn is-soft" data-cancel-settlement="${esc(pending.id)}"${state.busy ? ' disabled' : ''}>撤回转出</button>
          `;
        } else {
          actionHtml = `<span class="muted-tag">待确认</span>`;
        }
        return `
          <div class="settle-item">
            <div class="settle-info">
              <div class="settle-route">${esc(t.fromMember)} → ${esc(t.toMember)}</div>
              <div class="settle-meta">已转出 ${fmtCents(pending.actualCents)}${esc(roundStr)} · 待 ${esc(t.toMember)} 确认</div>
            </div>
            <div class="settle-end">
              <span class="settle-amt is-pending">${fmtCents(pending.actualCents)}</span>
              ${actionHtml}
            </div>
          </div>
        `;
      }

      if (isPayer) {
        actionHtml = `<button type="button" class="settle-act-btn is-coral" data-open-settle="${esc(t.fromMember)}|${esc(t.toMember)}" data-settle-amt="${t.amountCents}">去结清</button>`;
      } else if (isPayee) {
        actionHtml = `<button type="button" class="settle-act-btn is-soft" data-open-settle="${esc(t.fromMember)}|${esc(t.toMember)}" data-settle-amt="${t.amountCents}">收款/已收</button>`;
      } else if (!isOther) {
        actionHtml = `<button type="button" class="settle-act-btn is-soft" data-open-settle="${esc(t.fromMember)}|${esc(t.toMember)}" data-settle-amt="${t.amountCents}">查看</button>`;
      }

      const amtCls = isPayer ? 'is-pay' : isPayee ? 'is-recv' : '';
      return `
        <div class="settle-item">
          <div class="settle-info">
            <div class="settle-route">
              <span>${esc(t.fromMember)}</span>
              <span>→</span>
              <span>${esc(t.toMember)}</span>
            </div>
            <div class="settle-meta">${isPayer ? '待你转出 · 支持抹零取整' : isPayee ? '待对方转给你' : '群内其他待结转账'}</div>
          </div>
          <div class="settle-end">
            <span class="settle-amt ${amtCls}">${fmtCents(t.amountCents)}</span>
            ${actionHtml}
          </div>
        </div>
      `;
    };

    const myRowsHtml = myTransfers.map((t) => renderTransferRow(t, false)).join('');
    const otherRowsHtml = state.showFullPlan && otherTransfers.length
      ? otherTransfers.map((t) => renderTransferRow(t, true)).join('')
      : '';

    const confirmedHtml = snap.confirmedSettlements.length
      ? `<div class="settle-meta" style="padding-top:4px;">已结清记录：${snap.confirmedSettlements.map((s) => `${esc(s.fromMember)}→${esc(s.toMember)} ${fmtCents(s.actualCents)}${s.roundingCents ? '（含抹零）' : ''}`).slice(0, 3).join('；')}</div>`
      : '';

    const emptyNotice = !incomingPending.length && !myTransfers.length
      ? `<div class="settle-meta" style="padding:4px 0;">${
        transfers.length === 0
          ? '全员账目已平，当前无需互相转账。'
          : '与你直接相关的账目已两清，可展开下方查看其他成员转账方案。'
      }</div>`
      : '';

    const toggleOtherHtml = otherTransfers.length
      ? `<button type="button" class="collapse-btn" id="toggle-full-plan">
          <span>${state.showFullPlan ? '收起全员其他转账' : `查看全员其余 ${otherTransfers.length} 笔转账`}</span>
          <span>${state.showFullPlan ? '▴' : '▾'}</span>
        </button>`
      : '';

    return `
      <section class="card settle-card" aria-label="结清与转账">
        <div class="section-label">
          <span>${me ? '与我相关的平账待办' : '全员最优结清方案'}</span>
          ${me ? `<button type="button" class="btn-link" id="open-my-payinfo">我的收款码 ›</button>` : ''}
        </div>
        ${incomingHtml}
        ${myRowsHtml}
        ${emptyNotice}
        ${otherRowsHtml}
        ${confirmedHtml}
        ${toggleOtherHtml}
      </section>
    `;
  }

  function renderBillsTab(snap) {
    const bills = snap.billsDesc;
    const me = state.me;

    const filtered = bills.filter((b) => {
      if (!me || state.billFilter === 'all') return true;
      if (state.billFilter === 'paid') return b.payer === me;
      if (state.billFilter === 'mine') {
        if (b.payer === me || b.settleTo === me) return true;
        const alloc = snap.rawPlan.allocationsByUid[b.uid] || {};
        return Number(alloc[me] || 0) > 0;
      }
      return true;
    });

    const filterHtml = `
      <div class="filter-strip">
        <div class="filter-pills" role="group" aria-label="账单筛选">
          <button type="button" class="filter-pill" data-bill-filter="all" aria-pressed="${state.billFilter === 'all'}">全部 (${bills.length})</button>
          ${me ? `<button type="button" class="filter-pill" data-bill-filter="mine" aria-pressed="${state.billFilter === 'mine'}">与我有关</button>` : ''}
          ${me ? `<button type="button" class="filter-pill" data-bill-filter="paid" aria-pressed="${state.billFilter === 'paid'}">我垫付的</button>` : ''}
        </div>
      </div>
    `;

    if (!filtered.length) {
      return `${filterHtml}<div class="empty-state"><strong>暂无符合条件的明细</strong><span>点击「＋ 记一笔」即可新增消费垫付或退款冲抵</span></div>`;
    }

    const rowsHtml = filtered.map((b) => {
      const alloc = snap.rawPlan.allocationsByUid[b.uid] || {};
      const myShare = me ? Number(alloc[me] || 0) : 0;

      if (b.entryKind === 'SETTLEMENT') {
        const matchedSett = snap.confirmedSettlements.find((s) => (s.billKeys || []).includes(b.key));
        const canCancel = !matchedSett || (me && (matchedSett.fromMember === me || matchedSett.toMember === me || snap.mergeMap.get(me) === matchedSett.fromMember || snap.mergeMap.get(me) === matchedSett.toMember));
        return `
          <div class="bill-row" style="cursor:default;">
            <div class="bill-main">
              <div class="bill-title">
                <span>${esc(b.payer)} 结清给 ${esc(b.settleTo)}</span>
                <span class="muted-tag">已平账</span>
              </div>
              <div class="bill-meta">${esc([fmtShortDate(b.occurredAt), b.note].filter(Boolean).join(' · '))}</div>
            </div>
            <div class="bill-right">
              <span class="bill-amt is-refund">${fmtCents(b.amountCents)}</span>
              ${canCancel && me ? `<button type="button" class="btn-link" data-undo-bill="${esc(b.key)}" data-sett-id="${esc(matchedSett?.id || '')}"${state.busy ? ' disabled' : ''}>撤销平账</button>` : ''}
            </div>
          </div>
        `;
      }

      const ruleDesc = formatSplitRuleText(b, snap);
      const verb = b.entryKind === 'REFUND' ? '收退' : '垫付';
      const metaLine = [fmtShortDate(b.occurredAt), `${b.payer} ${verb}`, ruleDesc].filter(Boolean).join(' · ');
      let shareText = '';
      let shareCls = '';
      if (me) {
        if (b.isReimbursed) {
          shareText = '已报销不计';
        } else if (b.entryKind === 'EXCLUDED') {
          shareText = '不计入AA';
        } else if (myShare > 0) {
          shareText = b.entryKind === 'REFUND' ? `我冲抵 ${fmtCents(myShare)}` : `我占 ${fmtCents(myShare)}`;
          shareCls = 'is-me';
        } else {
          shareText = '未参与 ¥0';
        }
      }
      const amtPrefix = b.entryKind === 'REFUND' ? '−' : '';
      const rowCls = b.isReimbursed ? ' is-reimbursed' : b.entryKind === 'EXCLUDED' ? ' is-excluded' : '';

      return `
        <button type="button" class="bill-row${rowCls}" data-edit-bill="${esc(b.key)}">
          <div class="bill-main">
            <div class="bill-title">
              <span>${esc(b.merchant)}</span>
              ${b.isReimbursed ? '<span class="muted-tag">已报销·不计AA</span>' : ''}
              ${b.entryKind === 'EXCLUDED' ? '<span class="muted-tag">个人自费</span>' : ''}
            </div>
            <div class="bill-meta">${esc(metaLine)}${b.note ? ` · ${esc(b.note)}` : ''}</div>
          </div>
          <div class="bill-right">
            <span class="bill-amt${b.entryKind === 'REFUND' ? ' is-refund' : ''}">${amtPrefix}${fmtCents(b.amountCents)}</span>
            ${shareText ? `<span class="bill-share ${shareCls}">${esc(shareText)}</span>` : ''}
          </div>
        </button>
      `;
    }).join('');

    return `${filterHtml}<div>${rowsHtml}</div>`;
  }

  function renderMembersTab(snap) {
    const isLocked = snap.aaState.isLocked;
    const heads = Array.from(snap.groupBalancesMap.keys());
    const rowsHtml = snap.members.map((m) => {
      const rb = snap.rawBalancesMap.get(m) || { paidCents: 0, shouldPayCents: 0, netCents: 0 };
      const prof = snap.profileMap.get(m);
      const mergedInto = snap.mergeMap.get(m) || '';
      const isHeadWithKids = (snap.groupChildren.get(m) || []).length > 0;
      const defaultPart = prof ? prof.defaultParticipate !== false : true;
      const netCls = rb.netCents > 0 ? 'is-pos' : rb.netCents < 0 ? 'is-neg' : 'is-zero';
      const netStr = rb.netCents > 0 ? `应收 ${fmtCents(rb.netCents)}` : rb.netCents < 0 ? `应付 ${fmtCents(-rb.netCents)}` : '已平';

      const targetOptions = heads.filter((h) => h !== m && !isHeadWithKids);
      const mergeSelectHtml = isHeadWithKids
        ? `<span class="muted-tag">代表 ${(snap.groupChildren.get(m) || []).join('、')} 合并结算</span>`
        : `<select class="mini-select" data-merge-member="${esc(m)}"${isLocked || state.busy || !state.me ? ' disabled' : ''} aria-label="${esc(m)} 合并结算设置">
            <option value="">独立结算</option>
            ${targetOptions.map((h) => `<option value="${esc(h)}"${mergedInto === h ? ' selected' : ''}>归入 ${esc(h)} 合并结算</option>`).join('')}
          </select>`;

      return `
        <div class="member-ledger-row">
          <div class="member-ledger-top">
            <div class="member-name-block">
              <div class="member-name-line">
                <span>${esc(m)}</span>
                ${m === state.me ? '<span class="muted-tag">我</span>' : ''}
                ${mergedInto ? `<span class="muted-tag">由 ${esc(mergedInto)} 代结算</span>` : ''}
                ${!defaultPart ? '<span class="muted-tag">默认不参摊</span>' : ''}
              </div>
              <div class="member-stats-line">垫付 ${fmtCents(rb.paidCents)} · 应摊 ${fmtCents(rb.shouldPayCents)}</div>
            </div>
            <span class="member-net ${netCls}">${esc(netStr)}</span>
          </div>
          <div class="member-controls">
            ${mergeSelectHtml}
            <label class="check-toggle">
              <input type="checkbox" data-pref-member="${esc(m)}"${defaultPart ? ' checked' : ''}${isLocked || state.busy || !state.me ? ' disabled' : ''} />
              <span>新账单默认勾选</span>
            </label>
          </div>
        </div>
      `;
    }).join('');

    const meProf = state.me ? snap.profileMap.get(state.me) : null;
    const payCardHtml = state.me
      ? `
        <div class="pay-profile-card">
          <div class="section-label">
            <span>我的收款方式（${esc(state.me)}）</span>
            <button type="button" class="btn-link is-coral" id="open-payinfo-from-tab">编辑说明与收款码 ›</button>
          </div>
          <div class="settle-meta">
            ${meProf?.payNote ? esc(meProf.payNote) : '未填写收款说明（如微信号/群内直接转我）'}
            ${meProf?.qrDataUrl ? ' · 已上传收款码' : ''}
          </div>
        </div>
      `
      : '';

    return `<div>${rowsHtml}${payCardHtml}</div>`;
  }

  function renderLogsTab(snap) {
    if (!snap.logs.length) {
      return '<div class="empty-state"><strong>暂无协作动态</strong><span>新增记账、修改分摊、锁单或确认收款后会自动留痕</span></div>';
    }
    return `<div>${snap.logs.map((l) => `
      <div class="log-row">
        <div class="log-summary">${esc(l.summary)}</div>
        <div class="log-time">${esc(fmtDateTime(l.createdAt))}</div>
      </div>
    `).join('')}</div>`;
  }

  function renderBookView() {
    if (state.loading && !state.book) {
      appEl.innerHTML = `<div class="card card-pad"><div class="empty-state"><strong>正在读取 AA 账本…</strong><span>正在核对实时账单与分摊规则</span></div></div>`;
      return;
    }
    const book = state.book;
    const snap = state.snapshot;
    if (!book || !snap) return;

    const isLocked = snap.aaState.isLocked;
    const statusLabel = isLocked ? '已锁单 · 结算中' : '记账进行中';

    const lockBannerHtml = isLocked
      ? `<div class="lock-banner" role="status">
          <span>发起人已锁单进入结算阶段 · 新增与改账已冻结，仅开放打款与确认收款。</span>
          ${state.isDemo ? '<button type="button" class="btn-soft" id="demo-toggle-lock">切回记账中</button>' : ''}
        </div>`
      : (state.isDemo
        ? `<div class="demo-banner">
            <span>纯前端交互样板（所有操作仅本地沙盒生效）</span>
            <button type="button" class="btn-soft" id="demo-toggle-lock">体验锁单态</button>
          </div>`
        : '');

    const identityChips = snap.primaryMembers.map((m) => `
      <button type="button" class="id-chip" data-pick-me="${esc(m)}" aria-pressed="${state.me === m}">${esc(m)}</button>
    `).join('');

    const shellChipHtml = snap.shellMembers.length
      ? (state.showShellIdentities
        ? snap.shellMembers.map((m) => `
            <button type="button" class="id-chip is-muted" data-pick-me="${esc(m)}" aria-pressed="${state.me === m}">${esc(m)} (建账号)</button>
          `).join('')
        : `<button type="button" class="id-chip is-muted" id="toggle-shell-ids">更多 (${snap.shellMembers.length})</button>`)
      : '';

    const addMemberBtnHtml = !isLocked
      ? `<button type="button" class="id-chip is-add" id="toggle-add-member">＋ 新同伴</button>`
      : '';

    const addMemberFormHtml = state.showAddMember && !isLocked
      ? `<div class="inline-add-row">
          <input type="text" class="field-input" id="new-member-input" maxlength="20" placeholder="输入你的昵称（如：小陈）" />
          <button type="button" class="btn-primary" id="new-member-submit" style="flex:none;">加入</button>
        </div>`
      : '';

    const tabContent = state.tab === 'members'
      ? renderMembersTab(snap)
      : state.tab === 'logs'
        ? renderLogsTab(snap)
        : renderBillsTab(snap);

    appEl.innerHTML = `
      <header class="topbar">
        <button type="button" class="top-icon-btn" id="btn-go-home">‹ 账本</button>
        <div class="top-title-wrap">
          <div class="top-title">${esc(book.name)}</div>
          <div class="top-sub">${state.isDemo ? '样板体验 · ' : `邀请码 ${esc(book.inviteCode)} · `}净支出 ${fmtCents(snap.rawPlan.totalExpenseCents)}</div>
        </div>
        <div class="top-right">
          <span class="stage-tag${isLocked ? ' is-locked' : ''}">${esc(statusLabel)}</span>
          ${!state.isDemo ? `<button type="button" class="top-icon-btn" id="btn-refresh" aria-label="刷新"${state.busy ? ' disabled' : ''}>↻</button>` : ''}
        </div>
      </header>

      ${lockBannerHtml}

      <section class="card identity-bar" aria-label="选择我的身份">
        <div class="section-label">
          <span>${state.me ? '当前查看身份' : '点选你的名字开始对账'}</span>
          <span>${snap.primaryMembers.length} 位同行人</span>
        </div>
        <div class="identity-row">
          ${identityChips}
          ${shellChipHtml}
          ${addMemberBtnHtml}
        </div>
        ${addMemberFormHtml}
      </section>

      ${renderHeroReceipt(snap)}

      ${renderSettlementCard(snap)}

      <div class="action-bar">
        <button type="button" class="btn-primary" id="btn-add-bill"${isLocked ? ' disabled' : ''}>${isLocked ? '已锁单 · 暂不可记账' : '＋ 记一笔'}</button>
        <button type="button" class="btn-secondary" id="btn-open-poster">生成群结算单</button>
      </div>

      <div class="seg-tabs" role="tablist" aria-label="账本内容">
        <button type="button" class="seg-tab" role="tab" data-tab="bills" aria-selected="${state.tab === 'bills'}">消费明细 <em>${snap.billsDesc.length}</em></button>
        <button type="button" class="seg-tab" role="tab" data-tab="members" aria-selected="${state.tab === 'members'}">成员与合并 <em>${snap.members.length}</em></button>
        <button type="button" class="seg-tab" role="tab" data-tab="logs" aria-selected="${state.tab === 'logs'}">操作动态 <em>${snap.logs.length}</em></button>
      </div>

      <section class="card" aria-label="账本详细内容">
        ${tabContent}
      </section>
    `;

    bindBookEvents();
  }

  function bindBookEvents() {
    const snap = state.snapshot;
    document.getElementById('btn-go-home')?.addEventListener('click', goHome);
    document.getElementById('btn-refresh')?.addEventListener('click', () => openBook(state.inviteCode, { silent: true }));
    document.getElementById('demo-toggle-lock')?.addEventListener('click', () => {
      state.book.aaState.isLocked = !state.book.aaState.isLocked;
      state.snapshot = computeSnapshot(state.book);
      toast(state.book.aaState.isLocked ? '已切换为「锁单结算中」体验态' : '已切回「记账进行中」');
      renderAll();
    });

    appEl.querySelectorAll('[data-pick-me]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.pickMe || '';
        state.me = name;
        state.showAddMember = false;
        saveIdentity(state.book.bookUid, name);
        saveRecentBook(state.book, snap, name);
        renderAll();
      });
    });

    document.getElementById('toggle-shell-ids')?.addEventListener('click', () => {
      state.showShellIdentities = true;
      renderAll();
    });

    document.getElementById('toggle-add-member')?.addEventListener('click', () => {
      state.showAddMember = !state.showAddMember;
      renderAll();
      if (state.showAddMember) document.getElementById('new-member-input')?.focus();
    });

    const commitJoin = async () => {
      const input = document.getElementById('new-member-input');
      const name = cleanName(input?.value || '');
      if (!name) {
        toast('请输入 1-20 位有效昵称（不能含逗号或引号）');
        input?.focus();
        return;
      }
      state.me = name;
      state.showAddMember = false;
      saveIdentity(state.book.bookUid, name);
      const ok = await submitAction('join');
      if (ok) toast(`欢迎 ${name} 加入对账`);
    };
    document.getElementById('new-member-submit')?.addEventListener('click', commitJoin);
    document.getElementById('new-member-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitJoin(); }
    });

    document.getElementById('open-my-receipt')?.addEventListener('click', () => {
      state.sheet = { type: 'receipt', showExcluded: false };
      renderSheet();
    });

    document.getElementById('open-my-payinfo')?.addEventListener('click', openPayInfoSheet);
    document.getElementById('open-payinfo-from-tab')?.addEventListener('click', openPayInfoSheet);

    appEl.querySelectorAll('[data-open-settle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [fromMember, toMember] = (btn.dataset.openSettle || '').split('|');
        const debtCents = Number(btn.dataset.settleAmt || 0);
        if (!fromMember || !toMember || debtCents <= 0) return;
        openSettleSheet(fromMember, toMember, debtCents);
      });
    });

    appEl.querySelectorAll('[data-confirm-pending]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.confirmPending;
        if (!sid) return;
        const ok = await submitAction('confirm_settlement', { payload: { settlementId: sid } });
        if (ok) toast('已确认收款并完成平账');
      });
    });

    appEl.querySelectorAll('[data-cancel-settlement]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.cancelSettlement;
        if (!sid) return;
        const ok = await submitAction('cancel_settlement', { payload: { settlementId: sid } });
        if (ok) toast('已撤回转出标记');
      });
    });

    document.getElementById('toggle-full-plan')?.addEventListener('click', () => {
      state.showFullPlan = !state.showFullPlan;
      renderAll();
    });

    document.getElementById('btn-add-bill')?.addEventListener('click', () => openBillSheet(null));
    document.getElementById('btn-open-poster')?.addEventListener('click', () => {
      state.sheet = { type: 'poster' };
      renderSheet();
    });

    appEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.tab || 'bills';
        renderAll();
      });
    });

    appEl.querySelectorAll('[data-bill-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.billFilter = btn.dataset.billFilter || 'all';
        renderAll();
      });
    });

    appEl.querySelectorAll('[data-edit-bill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.editBill;
        const bill = snap.billsDesc.find((b) => b.key === key);
        if (!bill) return;
        if (bill.isReimbursed) {
          toast('该账单已在 App 核销报销，不计入 AA 分摊');
          return;
        }
        openBillSheet(bill);
      });
    });

    appEl.querySelectorAll('[data-undo-bill]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const billKey = btn.dataset.undoBill;
        const settId = btn.dataset.settId || '';
        const ok = await submitAction('cancel_settlement', {
          itemKey: settId ? null : billKey,
          payload: settId ? { settlementId: settId } : null,
        });
        if (ok) toast('已撤销平账记录');
      });
    });

    appEl.querySelectorAll('[data-merge-member]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const memberName = sel.dataset.mergeMember;
        const mergedInto = sel.value || null;
        const ok = await submitAction('set_merge', { payload: { memberName, mergedInto } });
        if (ok) toast(mergedInto ? `${memberName} 已归入 ${mergedInto} 合并结算` : `已解除 ${memberName} 的合并结算`);
        else renderAll();
      });
    });

    appEl.querySelectorAll('[data-pref-member]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const memberName = cb.dataset.prefMember;
        const ok = await submitAction('set_member_pref', {
          payload: { memberName, defaultParticipate: cb.checked },
        });
        if (!ok) renderAll();
      });
    });
  }

  // ---------- Sheet 1: Personal Itemized Receipt ----------
  function renderReceiptSheet() {
    const snap = state.snapshot;
    const r = buildPersonalReceipt(state.me, snap);

    const partHtml = r.participated.length
      ? r.participated.map(({ bill, myShareCents, ruleText }) => `
          <div class="receipt-line">
            <div class="receipt-line-desc">
              <strong>${esc(bill.merchant)}</strong>
              <small>${esc([fmtShortDate(bill.occurredAt), `总额 ${fmtCents(bill.amountCents)}`, `${bill.payer} ${bill.entryKind === 'REFUND' ? '收退' : '垫付'}`, ruleText].join(' · '))}</small>
            </div>
            <span class="receipt-line-amt">${bill.entryKind === 'REFUND' ? '−' : ''}${fmtCents(myShareCents)}</span>
          </div>
        `).join('')
      : '<div class="settle-meta">暂无我参与分摊的消费记录</div>';

    const exclHtml = r.excluded.length
      ? `
        <div class="receipt-block">
          <button type="button" class="section-label" id="receipt-toggle-excl" style="width:100%;">
            <span>我未参与的消费（${r.excluded.length} 笔 · 我占 ¥0.00）</span>
            <span>${state.sheet.showExcluded ? '收起 ▴' : '展开核对 ▾'}</span>
          </button>
          ${state.sheet.showExcluded ? r.excluded.map(({ bill, reason }) => `
            <div class="receipt-line">
              <div class="receipt-line-desc">
                <strong>${esc(bill.merchant)}</strong>
                <small>${esc([fmtShortDate(bill.occurredAt), `总额 ${fmtCents(bill.amountCents)}`, reason].join(' · '))}</small>
              </div>
              <span class="receipt-line-amt" style="color:var(--muted);">¥0.00</span>
            </div>
          `).join('') : ''}
        </div>
      `
      : '';

    const paidHtml = r.paidItems.length
      ? r.paidItems.map((b) => `
          <div class="receipt-line">
            <div class="receipt-line-desc">
              <strong>${esc(b.merchant)}</strong>
              <small>${esc([fmtShortDate(b.occurredAt), b.entryKind === 'REFUND' ? '我收到退款抵扣' : '我先垫付'].join(' · '))}</small>
            </div>
            <span class="receipt-line-amt">${b.entryKind === 'REFUND' ? '−' : '+'}${fmtCents(b.amountCents)}</span>
          </div>
        `).join('')
      : '<div class="settle-meta">本次暂未先行垫付或收退</div>';

    const mergeHtml = r.mergeInfo
      ? (r.mergeInfo.role === 'child'
        ? `<div class="receipt-block">
            <h3>同伴合并结算</h3>
            <div class="receipt-line">
              <div class="receipt-line-desc">
                <strong>已归入「${esc(r.mergeInfo.headName)}」统一结算</strong>
                <small>你的个人账目已自动计入对方账单，无需个人单独向群友转账</small>
              </div>
              <span class="receipt-line-amt">${fmtCents(r.mergeInfo.myRawNetCents, true)}</span>
            </div>
          </div>`
        : `<div class="receipt-block">
            <h3>合并同伴账目</h3>
            ${r.mergeInfo.children.map((c) => `
              <div class="receipt-line">
                <div class="receipt-line-desc">
                  <strong>代「${esc(c.name)}」合并结算</strong>
                  <small>对方个人净额已并入你的最终收付总额</small>
                </div>
                <span class="receipt-line-amt">${fmtCents(c.rawNetCents, true)}</span>
              </div>
            `).join('')}
          </div>`)
      : '';

    const settledHtml = r.settledItems.length
      ? `<div class="receipt-block">
          <h3>已入账平账流水</h3>
          ${r.settledItems.map((b) => `
            <div class="receipt-line">
              <div class="receipt-line-desc">
                <strong>${esc(b.payer)} → ${esc(b.settleTo)}</strong>
                <small>${esc([fmtShortDate(b.occurredAt), b.note].filter(Boolean).join(' · '))}</small>
              </div>
              <span class="receipt-line-amt">${b.payer === r.memberName ? '+' : '−'}${fmtCents(b.amountCents)}</span>
            </div>
          `).join('')}
        </div>`
      : '';

    const crossHtml = r.crossDebtNotes.map((txt) => `<div class="cross-debt-note">${esc(txt)}</div>`).join('');

    const finalLabel = r.headBal.netCents > 0
      ? (r.mergeInfo?.role === 'head' ? '合并后应收回' : '最终应收回')
      : r.headBal.netCents < 0
        ? (r.mergeInfo?.role === 'child' ? `由 ${r.mergeInfo.headName} 合并代付` : '最终需支付')
        : '当前已结清';

    return {
      title: `个人对账小票 · ${r.memberName}`,
      body: `
        <div class="receipt-block">
          <h3>① 我参与的分摊（${r.participated.length} 笔）</h3>
          ${partHtml}
        </div>
        ${exclHtml}
        <div class="receipt-block">
          <h3>② 我的垫付 & 经手退款（${r.paidItems.length} 笔）</h3>
          ${paidHtml}
        </div>
        ${mergeHtml}
        ${settledHtml}
        <div class="receipt-formula">
          <div class="formula-row"><span>我已垫付（含已结调减）</span><strong>${fmtCents(r.rawBal.paidCents)}</strong></div>
          <div class="formula-row"><span>− 我的应摊总额</span><strong>${fmtCents(r.rawBal.shouldPayCents)}</strong></div>
          <div class="formula-row"><span>= 我个人净额</span><strong>${fmtCents(r.rawBal.netCents, true)}</strong></div>
          ${r.mergeInfo ? `<div class="formula-row"><span>± 合并结算账户总净额（${esc(r.meHead)}）</span><strong>${fmtCents(r.headBal.netCents, true)}</strong></div>` : ''}
          <div class="formula-row is-total">
            <span>${esc(finalLabel)}</span>
            <span>${r.headBal.netCents === 0 ? '¥0.00' : fmtCents(Math.abs(r.headBal.netCents))}</span>
          </div>
        </div>
        ${crossHtml}
      `,
      foot: `<button type="button" class="btn-primary full-width" id="receipt-copy-text">复制我的对账明细</button>`,
      bind: () => {
        document.getElementById('receipt-toggle-excl')?.addEventListener('click', () => {
          state.sheet.showExcluded = !state.sheet.showExcluded;
          renderSheet();
        });
        document.getElementById('receipt-copy-text')?.addEventListener('click', () => {
          const lines = [
            `【${state.book.name}】${r.memberName} 的个人对账小票`,
            `已垫付 ${fmtCents(r.rawBal.paidCents)} − 应摊 ${fmtCents(r.rawBal.shouldPayCents)} = 个人净额 ${fmtCents(r.rawBal.netCents, true)}`,
            ...r.participated.map((p) => `• ${p.bill.merchant}（总额 ${fmtCents(p.bill.amountCents)}）我占 ${fmtCents(p.myShareCents)}｜${p.ruleText}`),
            ...r.crossDebtNotes,
          ];
          copyText(lines.join('\n'), '已复制个人对账明细');
        });
      },
    };
  }

  // ---------- Sheet 2: Add / Edit Bill & Split ----------
  function openBillSheet(existingBill) {
    const snap = state.snapshot;
    if (snap.aaState.isLocked) {
      toast('账本已锁单进入结算阶段，暂不可新增或改账');
      return;
    }
    const members = snap.members;
    const defaultActive = members.filter((m) => snap.profileMap.get(m)?.defaultParticipate !== false);
    const activeSeed = defaultActive.length ? defaultActive : members;

    if (!existingBill) {
      state.sheet = {
        type: 'bill',
        isEdit: false,
        canEditCore: true,
        billKey: genUuid(),
        expectedRevision: null,
        kind: 'EXPENSE',
        amountText: '',
        merchant: '',
        note: '',
        payer: state.me || activeSeed[0] || members[0] || '我',
        splitMode: 'EQUAL', // 'EQUAL' | 'DEDUCT' | 'SHARES' | 'AMOUNTS'
        eqMembers: [...activeSeed],
        deductionTexts: Object.fromEntries(members.map((m) => [m, ''])),
        deductEqMembers: [...activeSeed],
        shares: Object.fromEntries(members.map((m) => [m, activeSeed.includes(m) ? 10 : 0])),
        amountTexts: Object.fromEntries(members.map((m) => [m, ''])),
        armedDelete: false,
      };
    } else {
      const canEditCore = state.me === existingBill.authorName || state.me === existingBill.payer;
      const isRecipe = !!existingBill.recipe;
      let splitMode = isRecipe ? 'DEDUCT' : existingBill.splitMode;
      if (existingBill.entryKind === 'EXCLUDED') splitMode = 'EQUAL';

      const eqMembers = existingBill.splitMembers.length ? [...existingBill.splitMembers] : [...activeSeed];
      const deductionTexts = Object.fromEntries(members.map((m) => {
        const c = existingBill.recipe?.deductions?.[m] || 0;
        return [m, c > 0 ? fmtPlainYuan(c) : ''];
      }));
      const deductEqMembers = existingBill.recipe?.equalMembers?.length
        ? [...existingBill.recipe.equalMembers]
        : [...activeSeed];
      const shares = Object.fromEntries(members.map((m) => [
        m,
        existingBill.splitMode === 'SHARES'
          ? Number(existingBill.shareWeights?.[m] || 0)
          : (eqMembers.includes(m) ? 10 : 0),
      ]));
      const amountTexts = Object.fromEntries(members.map((m) => {
        const c = existingBill.exactAmounts?.[m] || 0;
        return [m, c > 0 ? fmtPlainYuan(c) : ''];
      }));

      state.sheet = {
        type: 'bill',
        isEdit: true,
        canEditCore,
        billKey: existingBill.key,
        expectedRevision: existingBill.revision,
        occurredAt: existingBill.occurredAt,
        authorName: existingBill.authorName,
        kind: existingBill.entryKind,
        amountText: fmtPlainYuan(existingBill.amountCents),
        merchant: existingBill.rawMerchant || existingBill.merchant,
        note: existingBill.note || '',
        payer: existingBill.payer,
        splitMode,
        eqMembers,
        deductionTexts,
        deductEqMembers,
        shares,
        amountTexts,
        armedDelete: false,
      };
    }
    renderSheet();
  }

  function computeBillPreview(d) {
    const amountCents = parseYuanInput(d.amountText);
    if (d.kind === 'EXCLUDED') return { valid: amountCents > 0, amountCents, msg: '个人自费，不参与群内 AA 分摊' };
    if (amountCents <= 0) return { valid: false, amountCents: 0, msg: '请输入大于 0 的金额' };

    if (d.splitMode === 'EQUAL') {
      if (!d.eqMembers.length) return { valid: false, amountCents, msg: '请至少勾选 1 位参与分摊成员' };
      const per = Math.round(amountCents / d.eqMembers.length);
      return { valid: true, amountCents, msg: `${d.eqMembers.length} 人均摊，每人约 ${fmtCents(per)}` };
    }
    if (d.splitMode === 'DEDUCT') {
      let dedSum = 0;
      for (const m of Object.keys(d.deductionTexts)) {
        const c = parseYuanInput(d.deductionTexts[m]);
        if (c < 0) return { valid: false, amountCents, msg: `${m} 的自费金额格式有误` };
        dedSum += c;
      }
      if (dedSum > amountCents) return { valid: false, amountCents, msg: '个人自费合计不能超过账单总额' };
      const rest = amountCents - dedSum;
      if (rest > 0 && !d.deductEqMembers.length) {
        return { valid: false, amountCents, msg: `剩余公共部分 ${fmtCents(rest)} 需至少勾选 1 人均摊` };
      }
      const perPub = d.deductEqMembers.length ? Math.round(rest / d.deductEqMembers.length) : 0;
      return {
        valid: true,
        amountCents,
        msg: dedSum > 0
          ? `先扣自费 ${fmtCents(dedSum)}，余 ${fmtCents(rest)} ÷ ${d.deductEqMembers.length || 1}人（约 ${fmtCents(perPub)}/人）`
          : `无人自费，全额由 ${d.deductEqMembers.length} 人均摊（约 ${fmtCents(perPub)}/人）`,
      };
    }
    if (d.splitMode === 'SHARES') {
      const totalW = Object.values(d.shares).reduce((a, b) => a + b, 0);
      if (totalW <= 0) return { valid: false, amountCents, msg: '请至少给 1 位成员分配大于 0 的份数' };
      return { valid: true, amountCents, msg: `共 ${fmtTenths(totalW)}，按比例自动算清` };
    }
    let exactSum = 0;
    for (const m of Object.keys(d.amountTexts)) {
      const c = parseYuanInput(d.amountTexts[m]);
      if (c < 0) return { valid: false, amountCents, msg: `${m} 的分摊金额格式有误` };
      exactSum += c;
    }
    const diff = amountCents - exactSum;
    if (diff !== 0) {
      return {
        valid: false,
        amountCents,
        msg: diff > 0 ? `还差 ${fmtCents(diff)} 未分配` : `已超出总额 ${fmtCents(-diff)}`,
      };
    }
    return { valid: true, amountCents, msg: '指定金额已配平' };
  }

  function renderBillSheet() {
    const d = state.sheet;
    const snap = state.snapshot;
    const members = snap.members;
    const preview = computeBillPreview(d);

    const coreBanner = !d.canEditCore
      ? `<div class="lock-hint-box">总金额、收支类型与垫付人仅原记录人（${esc(d.authorName)}）或垫付人可修改；你可以协同调整下方分摊参与人。</div>`
      : '';

    const kindSeg = `
      <div class="seg-2" role="group" aria-label="记录类型">
        <button type="button" class="seg-opt" data-bill-kind="EXPENSE" aria-pressed="${d.kind === 'EXPENSE'}"${d.canEditCore ? '' : ' disabled'}>消费垫付</button>
        <button type="button" class="seg-opt" data-bill-kind="REFUND" aria-pressed="${d.kind === 'REFUND'}"${d.canEditCore ? '' : ' disabled'}>退款冲抵</button>
      </div>
    `;

    let splitPanelHtml = '';
    if (d.kind === 'EXCLUDED') {
      splitPanelHtml = '<div class="lock-hint-box">已标记为「个人自费」，不参与群内 AA 分摊。</div>';
    } else if (d.splitMode === 'EQUAL') {
      splitPanelHtml = `
        <div class="split-member-list">
          ${members.map((m) => {
            const checked = d.eqMembers.includes(m);
            return `
              <label class="split-member-row">
                <span class="split-member-check">
                  <input type="checkbox" data-eq-member="${esc(m)}"${checked ? ' checked' : ''} />
                  <span>${esc(m)}</span>
                </span>
                <span class="settle-meta">${checked ? '参与均摊' : '不参与'}</span>
              </label>
            `;
          }).join('')}
        </div>
      `;
    } else if (d.splitMode === 'DEDUCT') {
      splitPanelHtml = `
        <div class="lock-hint-box">先填入某位同伴单独消费的金额（如独自点的烟酒/房型升级），剩余公共部分将由下方勾选成员均摊。</div>
        <div class="split-member-list">
          ${members.map((m) => {
            const checked = d.deductEqMembers.includes(m);
            return `
              <div class="split-member-row">
                <label class="split-member-check">
                  <input type="checkbox" data-deduct-eq="${esc(m)}"${checked ? ' checked' : ''} />
                  <span>${esc(m)}</span>
                </label>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span class="settle-meta">自费 ¥</span>
                  <input type="text" inputmode="decimal" class="inline-money-input" data-deduct-amt="${esc(m)}" placeholder="0.00" value="${esc(d.deductionTexts[m] || '')}" />
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (d.splitMode === 'SHARES') {
      splitPanelHtml = `
        <div class="split-member-list">
          ${members.map((m) => {
            const w = Number(d.shares[m] || 0);
            return `
              <div class="split-member-row">
                <span class="split-member-check">${esc(m)}</span>
                <div class="stepper">
                  <button type="button" class="step-btn" data-share-step="${esc(m)}" data-delta="-5">−</button>
                  <span class="step-val" data-share-val="${esc(m)}">${w > 0 ? fmtTenths(w) : '0份'}</span>
                  <button type="button" class="step-btn" data-share-step="${esc(m)}" data-delta="5">+</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      splitPanelHtml = `
        <div class="split-member-list">
          ${members.map((m) => `
            <div class="split-member-row">
              <span class="split-member-check">${esc(m)}</span>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="settle-meta">¥</span>
                <input type="text" inputmode="decimal" class="inline-money-input" data-exact-amt="${esc(m)}" placeholder="0.00" value="${esc(d.amountTexts[m] || '')}" />
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }

    return {
      title: d.isEdit ? '编辑账单与分摊' : '记一笔 AA 账单',
      body: `
        ${coreBanner}
        ${kindSeg}
        <div class="form-group">
          <div class="form-label"><span>金额（元）</span></div>
          <div class="amount-input-wrap">
            <span class="amount-prefix">¥</span>
            <input type="text" inputmode="decimal" id="bill-amount-input" class="amount-input" placeholder="0.00" value="${esc(d.amountText)}"${d.canEditCore ? '' : ' disabled'} />
          </div>
        </div>
        <div class="form-group">
          <div class="form-label"><span>消费事项 / 名称</span></div>
          <input type="text" id="bill-merchant-input" class="field-input" maxlength="40" placeholder="例如：康定火锅、住宿、门票" value="${esc(d.merchant)}" />
          <div class="quick-tags">
            ${QUICK_MERCHANTS.map((tag) => `<button type="button" class="quick-tag" data-quick-tag="${esc(tag)}" aria-pressed="${d.merchant === tag}">${esc(tag)}</button>`).join('')}
          </div>
        </div>
        <div class="form-group">
          <div class="form-label"><span>${d.kind === 'REFUND' ? '收款人（收到退款）' : '垫付人'}</span></div>
          <div class="identity-row">
            ${members.map((m) => `<button type="button" class="id-chip" data-bill-payer="${esc(m)}" aria-pressed="${d.payer === m}"${d.canEditCore ? '' : ' disabled'}>${esc(m)}</button>`).join('')}
          </div>
        </div>
        <div class="form-group">
          <div class="form-label">
            <span>分摊方式</span>
            ${d.canEditCore ? `<button type="button" class="btn-link" id="bill-toggle-excluded">${d.kind === 'EXCLUDED' ? '恢复参与 AA' : '设为个人自费'}</button>` : ''}
          </div>
          ${d.kind !== 'EXCLUDED' ? `
            <div class="seg-4" role="group" aria-label="分摊方式">
              <button type="button" class="seg-opt" data-split-mode="EQUAL" aria-pressed="${d.splitMode === 'EQUAL'}">按人均摊</button>
              <button type="button" class="seg-opt" data-split-mode="DEDUCT" aria-pressed="${d.splitMode === 'DEDUCT'}">扣自费均摊</button>
              <button type="button" class="seg-opt" data-split-mode="SHARES" aria-pressed="${d.splitMode === 'SHARES'}">按份数</button>
              <button type="button" class="seg-opt" data-split-mode="AMOUNTS" aria-pressed="${d.splitMode === 'AMOUNTS'}">指定金额</button>
            </div>
          ` : ''}
          ${splitPanelHtml}
          <div id="bill-preview-msg" class="settle-meta" style="padding-top:2px;">${esc(preview.msg)}</div>
        </div>
        <div class="form-group">
          <div class="form-label"><span>备注（选填）</span></div>
          <input type="text" id="bill-note-input" class="field-input" maxlength="80" placeholder="如：林舟没喝酒、两间大床房" value="${esc(d.note)}" />
        </div>
      `,
      foot: `
        ${d.isEdit && d.canEditCore
          ? `<button type="button" class="btn-danger-outline" id="bill-delete-btn"${state.busy ? ' disabled' : ''}>${d.armedDelete ? '确认删除' : '删除'}</button>`
          : ''}
        <button type="button" class="btn-primary full-width" id="bill-save-btn"${state.busy ? ' disabled' : ''}>保存账单</button>
      `,
      bind: () => {
        const dRef = state.sheet;
        const refreshPreview = () => {
          const p = computeBillPreview(dRef);
          const el = document.getElementById('bill-preview-msg');
          if (el) el.textContent = p.msg;
        };

        document.getElementById('bill-amount-input')?.addEventListener('input', (e) => {
          dRef.amountText = e.target.value;
          refreshPreview();
        });
        document.getElementById('bill-merchant-input')?.addEventListener('input', (e) => {
          dRef.merchant = e.target.value;
        });
        document.getElementById('bill-note-input')?.addEventListener('input', (e) => {
          dRef.note = e.target.value;
        });

        sheetRootEl.querySelectorAll('[data-quick-tag]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.merchant = btn.dataset.quickTag;
            renderSheet();
          });
        });

        sheetRootEl.querySelectorAll('[data-bill-kind]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.kind = btn.dataset.billKind;
            renderSheet();
          });
        });

        document.getElementById('bill-toggle-excluded')?.addEventListener('click', () => {
          dRef.kind = dRef.kind === 'EXCLUDED' ? 'EXPENSE' : 'EXCLUDED';
          renderSheet();
        });

        sheetRootEl.querySelectorAll('[data-bill-payer]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.payer = btn.dataset.billPayer;
            renderSheet();
          });
        });

        sheetRootEl.querySelectorAll('[data-split-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.splitMode = btn.dataset.splitMode;
            renderSheet();
          });
        });

        sheetRootEl.querySelectorAll('[data-eq-member]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const m = cb.dataset.eqMember;
            const set = new Set(dRef.eqMembers);
            if (cb.checked) set.add(m);
            else set.delete(m);
            dRef.eqMembers = snap.members.filter((x) => set.has(x));
            refreshPreview();
            const label = cb.closest('.split-member-row')?.querySelector('.settle-meta');
            if (label) label.textContent = cb.checked ? '参与均摊' : '不参与';
          });
        });

        sheetRootEl.querySelectorAll('[data-deduct-eq]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const m = cb.dataset.deductEq;
            const set = new Set(dRef.deductEqMembers);
            if (cb.checked) set.add(m);
            else set.delete(m);
            dRef.deductEqMembers = snap.members.filter((x) => set.has(x));
            refreshPreview();
          });
        });

        sheetRootEl.querySelectorAll('[data-deduct-amt]').forEach((inp) => {
          inp.addEventListener('input', () => {
            dRef.deductionTexts[inp.dataset.deductAmt] = inp.value;
            refreshPreview();
          });
        });

        sheetRootEl.querySelectorAll('[data-share-step]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const m = btn.dataset.shareStep;
            const delta = Number(btn.dataset.delta || 0);
            const cur = Number(dRef.shares[m] || 0);
            const next = Math.max(0, Math.min(10000, cur + delta));
            dRef.shares[m] = next;
            const valEl = sheetRootEl.querySelector(`[data-share-val="${CSS.escape(m)}"]`);
            if (valEl) valEl.textContent = next > 0 ? fmtTenths(next) : '0份';
            refreshPreview();
          });
        });

        sheetRootEl.querySelectorAll('[data-exact-amt]').forEach((inp) => {
          inp.addEventListener('input', () => {
            dRef.amountTexts[inp.dataset.exactAmt] = inp.value;
            refreshPreview();
          });
        });

        document.getElementById('bill-delete-btn')?.addEventListener('click', async () => {
          if (!dRef.armedDelete) {
            dRef.armedDelete = true;
            renderSheet();
            return;
          }
          const ok = await submitAction('delete_bill', { itemKey: dRef.billKey });
          if (ok) {
            state.sheet = null;
            renderSheet();
            toast('已删除该笔账单');
          }
        });

        document.getElementById('bill-save-btn')?.addEventListener('click', async () => {
          const check = computeBillPreview(dRef);
          if (!check.valid) {
            toast(check.msg);
            return;
          }
          const amountCents = check.amountCents;
          const merchant = String(dRef.merchant || '').trim() || (dRef.kind === 'REFUND' ? '退款入账' : '消费支出');
          const direction = dRef.kind === 'REFUND' ? 'INCOME' : 'EXPENSE';

          let aaMeta;
          let payload = {};
          if (dRef.kind === 'EXCLUDED') {
            aaMeta = { kind: 'EXCLUDED', payer: dRef.payer, mode: 'EQUAL' };
          } else if (dRef.splitMode === 'EQUAL') {
            aaMeta = { kind: dRef.kind, payer: dRef.payer, mode: 'EQUAL', members: dRef.eqMembers };
          } else if (dRef.splitMode === 'SHARES') {
            const shares = {};
            for (const m of snap.members) {
              const w = Math.trunc(Number(dRef.shares[m] || 0));
              if (w > 0) shares[m] = w;
            }
            aaMeta = { kind: dRef.kind, payer: dRef.payer, mode: 'SHARES', shares };
          } else if (dRef.splitMode === 'AMOUNTS') {
            const amounts = {};
            for (const m of snap.members) {
              const c = parseYuanInput(dRef.amountTexts[m]);
              if (c > 0) amounts[m] = c;
            }
            aaMeta = { kind: dRef.kind, payer: dRef.payer, mode: 'AMOUNTS', amounts };
          } else {
            // DEDUCT mode -> compile to AMOUNTS + save recipe
            const deductions = {};
            let dedTotal = 0;
            for (const m of snap.members) {
              const c = parseYuanInput(dRef.deductionTexts[m]);
              if (c > 0) {
                deductions[m] = c;
                dedTotal += c;
              }
            }
            const rest = amountCents - dedTotal;
            const eqAlloc = rest > 0
              ? allocateEqual(rest, dRef.deductEqMembers, snap.members, snap.members, 0, 0)
              : {};
            const amounts = {};
            for (const m of snap.members) {
              const total = Number(deductions[m] || 0) + Number(eqAlloc[m] || 0);
              if (total > 0) amounts[m] = total;
            }
            aaMeta = { kind: dRef.kind, payer: dRef.payer, mode: 'AMOUNTS', amounts };
            payload = {
              recipe: {
                type: 'deduct_equal',
                deductions,
                equalMembers: dRef.deductEqMembers,
              },
            };
          }

          const now = Date.now();
          const occurredAt = dRef.isEdit && dRef.occurredAt ? dRef.occurredAt : now;
          const record = {
            uid: dRef.billKey,
            bookUid: state.book.bookUid,
            source: 'MANUAL',
            origin: '77记账 H5',
            text: `${merchant} ${(amountCents / 100).toFixed(2)}`,
            receivedAt: occurredAt,
            occurredAt,
            amount: amountCents,
            direction,
            merchant,
            category: dRef.kind === 'REFUND' ? '退款' : (QUICK_MERCHANTS.includes(merchant) ? merchant : '其他'),
            transactionId: null,
            reliable: true,
            timeExplicit: true,
            state: 'POSTED',
            reason: 'AA 共记',
            note: String(dRef.note || '').trim().slice(0, 120),
            identities: [],
            authorName: dRef.isEdit ? dRef.authorName : state.me,
            aaMeta,
          };

          const ok = await submitAction('upsert_bill', {
            itemKey: dRef.billKey,
            record,
            payload,
            expectedRevision: dRef.isEdit ? dRef.expectedRevision : null,
          });
          if (ok) {
            state.sheet = null;
            renderSheet();
            toast(dRef.isEdit ? '已保存修改' : '已记入账本');
          }
        });
      },
    };
  }

  // ---------- Sheet 3: Settle & Rounding & Payee Collection Info ----------
  function buildRoundingPresets(debtCents) {
    const presets = [{ label: `精确 ${fmtCents(debtCents)}`, cents: debtCents }];
    const seen = new Set([debtCents]);
    const pushIfValid = (label, cents) => {
      const diff = Math.abs(cents - debtCents);
      const maxRound = Math.max(1000, Math.floor(debtCents / 10));
      if (cents > 0 && !seen.has(cents) && diff <= maxRound) {
        seen.add(cents);
        presets.push({ label: `${label} ${fmtCents(cents)}`, cents });
      }
    };
    const floorDime = Math.floor(debtCents / 10) * 10;
    const floorYuan = Math.floor(debtCents / 100) * 100;
    const ceilYuan = Math.ceil(debtCents / 100) * 100;
    pushIfValid('抹分', floorDime);
    pushIfValid('抹零到元', floorYuan);
    pushIfValid('凑整', ceilYuan);
    return presets;
  }

  function openSettleSheet(fromMember, toMember, debtCents) {
    state.sheet = {
      type: 'settle',
      fromMember,
      toMember,
      debtCents,
      settleMode: 'full', // 'full' | 'partial'
      actualText: fmtPlainYuan(debtCents),
      note: '',
    };
    renderSheet();
  }

  function renderSettleSheet() {
    const d = state.sheet;
    const snap = state.snapshot;
    const meHead = state.me ? (snap.mergeMap.get(state.me) || state.me) : '';
    const isPayer = meHead === d.fromMember;
    const isPayee = meHead === d.toMember;
    const payeeProf = snap.profileMap.get(d.toMember);

    const presets = d.settleMode === 'full' ? buildRoundingPresets(d.debtCents) : [];
    const actualCents = parseYuanInput(d.actualText);
    const diffCents = d.settleMode === 'full' && actualCents > 0 ? actualCents - d.debtCents : 0;
    const diffMsg = d.settleMode === 'partial'
      ? (actualCents > 0 && actualCents < d.debtCents
        ? `先转部分，剩余 ${fmtCents(d.debtCents - actualCents)} 待后续结清`
        : '请输入小于应结总额的金额')
      : (diffCents === 0
        ? '按精确金额全额结清'
        : diffCents < 0
          ? `抹零减免 ${fmtCents(-diffCents)}（确认收款后本笔两清）`
          : `向上凑整多付 ${fmtCents(diffCents)}（确认收款后本笔两清）`);

    const transferMemo = `${state.book.name}AA-${d.fromMember}结清给${d.toMember}`.slice(0, 36);

    const qrBlockHtml = payeeProf?.qrDataUrl
      ? `
        <div class="qr-box">
          <img class="qr-img" src="${esc(payeeProf.qrDataUrl)}" alt="${esc(d.toMember)} 收款码" />
          <div class="settle-meta">微信内长按上方收款码，可直接识别转账</div>
          ${payeeProf.payNote ? `<div class="settle-meta">收款说明：${esc(payeeProf.payNote)}</div>` : ''}
        </div>
      `
      : `
        <div class="qr-box">
          <div style="font-size:13px;font-weight:600;">${esc(d.toMember)} 的收款说明</div>
          <div class="settle-meta">${payeeProf?.payNote ? esc(payeeProf.payNote) : '对方暂未上传收款码，可复制下方金额与附言在微信群内转账'}</div>
          ${isPayee ? '<button type="button" class="btn-soft" id="settle-goto-payinfo">上传我的收款码</button>' : ''}
        </div>
      `;

    let footHtml = '';
    if (isPayer) {
      footHtml = `<button type="button" class="btn-primary full-width" id="settle-mark-sent"${state.busy ? ' disabled' : ''}>我已转出 ${actualCents > 0 ? fmtCents(actualCents) : ''}，通知 ${esc(d.toMember)} 确认</button>`;
    } else if (isPayee) {
      footHtml = `<button type="button" class="btn-primary is-emerald full-width" id="settle-direct-confirm"${state.busy ? ' disabled' : ''}>我已收到 ${actualCents > 0 ? fmtCents(actualCents) : ''}，确认结清</button>`;
    } else {
      footHtml = `<div class="lock-hint-box" style="width:100%;text-align:center;">请先点选「${esc(d.fromMember)}」标记转出，或由「${esc(d.toMember)}」确认收款</div>`;
    }

    return {
      title: `结清转账 · ${d.fromMember} → ${d.toMember}`,
      body: `
        <div class="seg-2" role="group" aria-label="结清方式">
          <button type="button" class="seg-opt" data-settle-mode="full" aria-pressed="${d.settleMode === 'full'}">结清本笔（可抹零）</button>
          <button type="button" class="seg-opt" data-settle-mode="partial" aria-pressed="${d.settleMode === 'partial'}">先转一部分</button>
        </div>

        <div class="settle-big-box">
          <div class="settle-big-top">
            <span class="settle-meta">应结净额 ${fmtCents(d.debtCents)}</span>
            <span class="settle-big-amt" id="settle-big-preview">${actualCents > 0 ? fmtCents(actualCents) : '¥0.00'}</span>
          </div>
          ${presets.length ? `
            <div class="quick-tags">
              ${presets.map((p) => `<button type="button" class="quick-tag" data-round-cents="${p.cents}" aria-pressed="${actualCents === p.cents}">${esc(p.label)}</button>`).join('')}
            </div>
          ` : ''}
          <div class="form-group">
            <div class="form-label"><span>实转金额（可手动微调）</span></div>
            <input type="text" inputmode="decimal" id="settle-actual-input" class="field-input" value="${esc(d.actualText)}" />
          </div>
          <div class="settle-meta" id="settle-diff-msg">${esc(diffMsg)}</div>
          <div class="copy-grid">
            <button type="button" class="btn-soft" id="settle-copy-amt">复制金额 ${actualCents > 0 ? fmtPlainYuan(actualCents) : ''}</button>
            <button type="button" class="btn-soft" id="settle-copy-memo">复制转账附言</button>
          </div>
        </div>

        ${qrBlockHtml}

        <div class="form-group">
          <div class="form-label"><span>结清备注（选填）</span></div>
          <input type="text" id="settle-note-input" class="field-input" maxlength="80" placeholder="如：微信已转、零头抹掉" value="${esc(d.note)}" />
        </div>
      `,
      foot: footHtml,
      bind: () => {
        const dRef = state.sheet;
        const updateLiveSettle = () => {
          const cur = parseYuanInput(dRef.actualText);
          const curTxt = cur > 0 ? fmtCents(cur) : '';
          const bigEl = document.getElementById('settle-big-preview');
          const diffEl = document.getElementById('settle-diff-msg');
          const copyBtn = document.getElementById('settle-copy-amt');
          const sentBtn = document.getElementById('settle-mark-sent');
          const confBtn = document.getElementById('settle-direct-confirm');
          if (bigEl) bigEl.textContent = cur > 0 ? fmtCents(cur) : '¥0.00';
          if (copyBtn) copyBtn.textContent = `复制金额 ${cur > 0 ? fmtPlainYuan(cur) : ''}`;
          if (sentBtn) sentBtn.textContent = `我已转出 ${curTxt}，通知 ${dRef.toMember} 确认`;
          if (confBtn) confBtn.textContent = `我已收到 ${curTxt}，确认结清`;
          if (diffEl) {
            if (dRef.settleMode === 'partial') {
              diffEl.textContent = cur > 0 && cur < dRef.debtCents
                ? `先转部分，剩余 ${fmtCents(dRef.debtCents - cur)} 待后续结清`
                : '请输入小于应结总额的金额';
            } else {
              const df = cur > 0 ? cur - dRef.debtCents : 0;
              diffEl.textContent = df === 0
                ? '按精确金额全额结清'
                : df < 0
                  ? `抹零减免 ${fmtCents(-df)}（确认收款后本笔两清）`
                  : `向上凑整多付 ${fmtCents(df)}（确认收款后本笔两清）`;
            }
          }
        };

        sheetRootEl.querySelectorAll('[data-settle-mode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.settleMode = btn.dataset.settleMode;
            if (dRef.settleMode === 'full') {
              dRef.actualText = fmtPlainYuan(dRef.debtCents);
            } else {
              dRef.actualText = fmtPlainYuan(Math.max(100, Math.floor(dRef.debtCents / 2)));
            }
            renderSheet();
          });
        });

        sheetRootEl.querySelectorAll('[data-round-cents]').forEach((btn) => {
          btn.addEventListener('click', () => {
            dRef.actualText = fmtPlainYuan(Number(btn.dataset.roundCents));
            renderSheet();
          });
        });

        document.getElementById('settle-actual-input')?.addEventListener('input', (e) => {
          dRef.actualText = e.target.value;
          updateLiveSettle();
        });
        document.getElementById('settle-note-input')?.addEventListener('input', (e) => {
          dRef.note = e.target.value;
        });

        document.getElementById('settle-copy-amt')?.addEventListener('click', () => {
          const c = parseYuanInput(dRef.actualText);
          if (c <= 0) { toast('请先输入有效金额'); return; }
          copyText(fmtPlainYuan(c), `已复制金额 ${fmtPlainYuan(c)}`);
        });

        document.getElementById('settle-copy-memo')?.addEventListener('click', () => {
          copyText(transferMemo, `已复制附言：${transferMemo}`);
        });

        document.getElementById('settle-goto-payinfo')?.addEventListener('click', openPayInfoSheet);

        const buildPayload = () => {
          const actual = parseYuanInput(dRef.actualText);
          if (actual <= 0) {
            toast('请输入大于 0 的转账金额');
            return null;
          }
          if (dRef.settleMode === 'full') {
            const maxRound = Math.max(1000, Math.floor(dRef.debtCents / 10));
            if (Math.abs(actual - dRef.debtCents) > maxRound) {
              toast('抹零/凑整幅度过大，如需分批先转请切换「先转一部分」');
              return null;
            }
          } else if (actual >= dRef.debtCents) {
            toast('部分还款金额需小于应结总额');
            return null;
          }
          const applied = dRef.settleMode === 'full' ? dRef.debtCents : actual;
          const breakdown = buildSettlementBreakdown(
            dRef.fromMember,
            dRef.toMember,
            applied,
            snap.rawBalancesMap,
            snap.mergeMap,
          );
          return {
            fromMember: dRef.fromMember,
            toMember: dRef.toMember,
            debtCents: dRef.debtCents,
            actualCents: actual,
            settleMode: dRef.settleMode,
            note: String(dRef.note || '').trim().slice(0, 120),
            breakdown,
          };
        };

        document.getElementById('settle-mark-sent')?.addEventListener('click', async () => {
          const payload = buildPayload();
          if (!payload) return;
          const ok = await submitAction('mark_transfer_sent', { payload });
          if (ok) {
            state.sheet = null;
            renderSheet();
            toast(`已标记转出 ${fmtCents(payload.actualCents)}，等待 ${payload.toMember} 确认`);
          }
        });

        document.getElementById('settle-direct-confirm')?.addEventListener('click', async () => {
          const payload = buildPayload();
          if (!payload) return;
          const ok = await submitAction('confirm_settlement', { payload });
          if (ok) {
            state.sheet = null;
            renderSheet();
            toast(`已确认收到 ${payload.fromMember} 的结清款`);
          }
        });
      },
    };
  }

  // ---------- Sheet 4: Payee Collection Info (Note + Compressed QR) ----------
  function openPayInfoSheet() {
    if (!state.me) {
      toast('请先在顶部选择你的名字');
      return;
    }
    const prof = state.snapshot.profileMap.get(state.me);
    state.sheet = {
      type: 'pay_info',
      memberName: state.me,
      payNote: prof?.payNote || '',
      qrDataUrl: prof?.qrDataUrl || null,
      qrChanged: false,
    };
    renderSheet();
  }

  function renderPayInfoSheet() {
    const d = state.sheet;
    return {
      title: `收款设置 · ${d.memberName}`,
      body: `
        <div class="lock-hint-box">群友点击向你平账时，会看到这里的收款说明与收款码；微信内长按收款码即可直接识别转账。</div>
        <div class="form-group">
          <div class="form-label"><span>收款说明（如微信号、群内转账提示）</span></div>
          <input type="text" id="payinfo-note-input" class="field-input" maxlength="120" placeholder="例如：微信群内直接转我，或支付宝 138xxxx" value="${esc(d.payNote)}" />
        </div>
        <div class="form-group">
          <div class="form-label"><span>收款码图片（自动压缩，仅保存在当前账本）</span></div>
          <div class="qr-box">
            ${d.qrDataUrl
              ? `<img class="qr-img" src="${esc(d.qrDataUrl)}" alt="我的收款码预览" />`
              : '<div class="settle-meta">尚未上传收款码图片</div>'}
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
              <label class="btn-soft" style="cursor:pointer;">
                <span>${d.qrDataUrl ? '更换收款码' : '选择收款码图片'}</span>
                <input type="file" id="payinfo-qr-file" accept="image/*" hidden />
              </label>
              ${d.qrDataUrl ? '<button type="button" class="btn-soft" id="payinfo-qr-clear">移除图片</button>' : ''}
            </div>
          </div>
        </div>
      `,
      foot: `<button type="button" class="btn-primary full-width" id="payinfo-save-btn"${state.busy ? ' disabled' : ''}>保存收款设置</button>`,
      bind: () => {
        const dRef = state.sheet;
        document.getElementById('payinfo-note-input')?.addEventListener('input', (e) => {
          dRef.payNote = e.target.value;
        });
        document.getElementById('payinfo-qr-file')?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            dRef.qrDataUrl = await compressQrImage(file);
            dRef.qrChanged = true;
            renderSheet();
            toast('收款码已自动压缩就绪');
          } catch (err) {
            toast(err.message || '图片处理失败');
          }
        });
        document.getElementById('payinfo-qr-clear')?.addEventListener('click', () => {
          dRef.qrDataUrl = null;
          dRef.qrChanged = true;
          renderSheet();
        });
        document.getElementById('payinfo-save-btn')?.addEventListener('click', async () => {
          const payload = {
            memberName: dRef.memberName,
            payNote: String(dRef.payNote || '').trim().slice(0, 120),
          };
          if (dRef.qrChanged) payload.qrDataUrl = dRef.qrDataUrl;
          const ok = await submitAction('update_pay_info', { payload });
          if (ok) {
            state.sheet = null;
            renderSheet();
            toast('已更新我的收款方式');
          }
        });
      },
    };
  }

  // ---------- Sheet 5: Group Poster & Share Copy ----------
  function renderPosterSheet() {
    const book = state.book;
    const snap = state.snapshot;
    const dataUrl = renderPosterDataUrl(book, snap);
    const inWechat = isWechatBrowser();

    const buildShareText = () => {
      const link = state.isDemo ? location.href : `${location.origin}/pwa/?join=${encodeURIComponent(book.inviteCode)}`;
      const lines = [
        `【${book.name}】AA 结算单（${snap.aaState.isLocked ? '已锁单结算中' : '记账中'}）`,
        `总净支出 ${fmtCents(snap.rawPlan.totalExpenseCents)}（共 ${snap.rawPlan.billCount} 笔）`,
        '',
        ...(snap.mergedTransfers.length
          ? snap.mergedTransfers.map((t) => {
            const p = snap.pendingByPair.get(`${t.fromMember}→${t.toMember}`);
            return p
              ? `• ${t.fromMember} → ${t.toMember}：已转 ${fmtCents(p.actualCents)}（待确认）`
              : `• ${t.fromMember} → ${t.toMember}：${fmtCents(t.amountCents)}`;
          })
          : ['• 全员已平账，当前无需转账']),
        '',
        `点链接选自己名字看「个人对账小票」与收款码：${link}`,
      ];
      return lines.join('\n');
    };

    return {
      title: '分享群结算单',
      body: `
        <div class="settle-meta" style="text-align:center;">
          ${inWechat ? '微信内长按下方结算单图片，可直接「发送给朋友」或「保存到相册」' : '可长按/右键保存下方结算单长图，或直接复制文字发微信群'}
        </div>
        <img class="poster-img" src="${dataUrl}" alt="群 AA 结算单长图" />
      `,
      foot: `
        ${!inWechat ? `<a class="btn-secondary" href="${dataUrl}" download="${esc(book.name || 'AA结算单')}.png" style="text-decoration:none;">下载长图</a>` : ''}
        <button type="button" class="btn-primary full-width" id="poster-copy-btn">复制群催收与对账文案</button>
      `,
      bind: () => {
        document.getElementById('poster-copy-btn')?.addEventListener('click', () => {
          copyText(buildShareText(), '已复制群结算文案（含直达链接）');
        });
      },
    };
  }

  // ---------- Sheet Controller ----------
  function renderSheet() {
    if (!state.sheet) {
      sheetRootEl.hidden = true;
      sheetRootEl.innerHTML = '';
      return;
    }

    let spec = null;
    if (state.sheet.type === 'receipt') spec = renderReceiptSheet();
    else if (state.sheet.type === 'bill') spec = renderBillSheet();
    else if (state.sheet.type === 'settle') spec = renderSettleSheet();
    else if (state.sheet.type === 'pay_info') spec = renderPayInfoSheet();
    else if (state.sheet.type === 'poster') spec = renderPosterSheet();

    if (!spec) {
      sheetRootEl.hidden = true;
      return;
    }

    sheetRootEl.hidden = false;
    sheetRootEl.innerHTML = `
      <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(spec.title)}">
        <div class="sheet-head">
          <h2>${esc(spec.title)}</h2>
          <button type="button" class="sheet-close" id="sheet-close-btn" aria-label="关闭">×</button>
        </div>
        <div class="sheet-body">${spec.body}</div>
        ${spec.foot ? `<div class="sheet-foot">${spec.foot}</div>` : ''}
      </div>
    `;

    document.getElementById('sheet-close-btn')?.addEventListener('click', closeSheet);
    sheetRootEl.onclick = (e) => {
      if (e.target === sheetRootEl) closeSheet();
    };
    spec.bind?.();
  }

  function closeSheet() {
    state.sheet = null;
    renderSheet();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.sheet) closeSheet();
  });

  // ---------- Error View ----------
  function renderErrorView() {
    appEl.innerHTML = `
      <section class="card card-pad" style="margin-top:24px;">
        <div class="empty-state">
          <strong>无法打开 AA 账本</strong>
          <span>${esc(state.errorMsg || '请检查邀请码是否有效或联系发起人重新分享')}</span>
          <button type="button" class="btn-primary" id="err-go-home" style="margin-top:8px;">返回账本首页</button>
        </div>
      </section>
    `;
    document.getElementById('err-go-home')?.addEventListener('click', goHome);
  }

  function renderAll() {
    if (state.view === 'home') renderHomeView();
    else if (state.view === 'book') renderBookView();
    else renderErrorView();
    if (state.sheet) renderSheet();
  }

  // ---------- Bootstrap ----------
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/pwa/sw.js').catch(() => {});
    }
  }

  function init() {
    registerServiceWorker();
    const params = new URLSearchParams(location.search || '');
    const joinRaw = params.get('join') || params.get('code') || '';
    const demoFlag = params.get('demo');

    if (demoFlag === '1' || demoFlag === 'true') {
      openDemoBook();
      return;
    }
    const code = extractInviteCode(joinRaw);
    if (code) {
      openBook(code);
      return;
    }
    if (joinRaw.trim()) {
      toast('链接中的邀请码格式无效，可重新粘贴群分享文案');
    }
    renderAll();
  }

  init();
})();
