'use strict';

(() => {
  const MAX_QUERY_LEN = 200;
  const INSPIRATIONS = [
    { text: '今年喝咖啡花了多少', tone: 'peach' },
    { text: '上个月周末开销', tone: 'sky' },
    { text: '近三个月深夜外卖', tone: 'lavender' },
    { text: '超过 300 元的购物', tone: 'butter' },
    { text: '这个月小额消费几笔', tone: 'mint' },
    { text: '待报销账单汇总', tone: 'peach' },
  ];

  const CLUSTERS = [
    {
      id: 'coffee_tea',
      label: '咖啡茶饮',
      trigger: /(?:肥宅快乐水|快乐水|冰美式|生椰拿铁|卡布奇诺|星冰乐|柠檬茶|气泡水|手冲|咖啡|拿铁|美式|摩卡|奶茶|果茶|茶饮|喝茶|下午茶)/i,
      terms: ['瑞幸', 'luckin', '星巴克', 'starbucks', 'manner', '库迪', 'cotti', 'm stand', 'mstand', 'tims', 'seesaw', '皮爷', '喜茶', 'heytea', '霸王茶姬', 'chagee', '奈雪', 'nayuki', '古茗', '茶百道', '蜜雪冰城', 'mixue', '一点点', 'coco', '沪上阿姨', '茶颜悦色', '书亦', '益禾堂', '柠季', '乐乐茶', '咖啡', '拿铁', '美式', '摩卡', '奶茶', '果茶', '柠檬茶', '茶饮', '快乐水', '可乐', '百事', '雪碧', '元气森林'],
      catKeys: ['咖啡', '奶茶', '茶饮', '饮品'],
      excludeTerms: ['热狗', '美式汉堡', '美式炸鸡', '美式烤肉', '美式牛排', '美式快餐'],
    },
    {
      id: 'commute_taxi',
      label: '打车通勤',
      trigger: /(?:网约车|出租车|打车|叫车|顺风车|通勤|坐地铁|乘地铁|坐公交|出行)/i,
      terms: ['滴滴', 'didi', '高德打车', '高德易行', '曹操', 't3', '享道', '如祺', '花小猪', '首汽', '嘀嗒', '顺风车', '出租车', '网约车', '打车', '地铁', '公交', '巴士', '一卡通', '交通卡', '共享单车', '哈啰', '青桔', '美团单车', '通勤', '出行'],
      catKeys: ['交通', '通勤', '出行'],
      excludeTerms: ['机票', '航空', '航班', '高铁', '火车票', '12306', '动车'],
    },
    {
      id: 'takeout',
      label: '外卖',
      trigger: /(?:点外卖|叫外卖|外卖)/i,
      terms: ['美团外卖', '饿了么', '淘宝闪购', '京东秒送', '美团闪购', '肯德基宅急送', '麦乐送', '必胜客宅急送', '外卖', '点餐'],
      catKeys: ['外卖'],
      channelPrefixes: ['美团外卖', '饿了么', '美团-', '美团—', '美团 ', '饿了么-', '饿了么 '],
    },
    {
      id: 'medical',
      label: '医疗买药',
      trigger: /(?:买药|看病|医药费|医疗费|医疗|看牙|牙科|口腔|挂号|体检|医院|药店|药房)/i,
      terms: ['药房', '大药房', '药店', '买药', '美团买药', '京东健康', '阿里健康', '叮当快药', '海王星辰', '老百姓', '益丰', '一心堂', '同仁堂', '医院', '诊所', '门诊', '社康', '挂号', '体检', '牙科', '口腔', '医保', '感冒', '布洛芬', '医疗', '医药', '看病'],
      catKeys: ['医疗', '医药', '看病'],
      excludeCats: ['宠物', '毛孩子'],
      excludeTerms: ['宠物医院', '动物医院', '兽医', '宠物诊所'],
    },
    {
      id: 'pet',
      label: '宠物',
      trigger: /(?:猫主子|铲屎|毛孩子|修勾|宠物医院|宠物|猫咪|猫粮|猫砂|猫罐|猫条|狗狗|狗粮|遛狗|养猫|养狗)/i,
      terms: ['宠物', '猫咪', '猫粮', '猫砂', '猫罐', '猫条', '猫抓板', '驱虫', '绝育', '宠物医院', '瑞鹏', '瑞派', '芭比堂', '波奇', 'pidan', '皇家', '渴望', '爱肯拿', '麦富迪', '狗狗', '狗粮', '遛狗', '铲屎', '毛孩子', '修勾'],
      catKeys: ['宠物', '猫', '狗'],
    },
    {
      id: 'clothing',
      label: '服饰穿搭',
      trigger: /(?:买衣服|买鞋|衣服|穿搭|服饰|服装|外套|羽绒服|卫衣|裤子|牛仔裤|裙子|鞋子|球鞋|运动鞋|靴子)/i,
      terms: ['优衣库', 'uniqlo', 'zara', 'ur', 'h&m', '无印良品', 'muji', 'nike', '耐克', 'adidas', '阿迪', 'lululemon', '迪卡侬', '波司登', '李宁', '安踏', '斐乐', 'fila', '得物', '唯品会', '衣服', '女装', '男装', '外套', '羽绒服', '卫衣', '裤子', '牛仔裤', '裙子', '球鞋', '运动鞋', '靴子', '服饰', '穿搭'],
      catKeys: ['服饰', '穿搭', '服装'],
    },
    {
      id: 'subscription',
      label: '会员订阅',
      trigger: /(?:充会员|开会员|续费|会员|订阅|自动续费|连续包月|连续包年)/i,
      terms: ['会员', '订阅', '连续包月', '连续包年', '自动续费', 'vip', 'svip', '88vip', 'icloud', 'app store', 'apple services', 'netflix', 'spotify', 'youtube', 'chatgpt', 'openai', 'claude', 'copilot', 'cursor', 'notion', 'wps', '百度网盘', '夸克网盘', '爱奇艺', '腾讯视频', '优酷', '芒果tv', 'bilibili', '大会员', 'qq音乐', '网易云音乐'],
      catKeys: ['会员', '订阅'],
    },
    {
      id: 'shopping',
      label: '购物消费',
      trigger: /(?:网购|购物|买东西)/i,
      terms: ['淘宝', '天猫', '京东', '拼多多', '抖音', '小红书', '唯品会', '得物', '网购', '购物', '百货', '商城'],
      catKeys: ['购物', '网购'],
    },
    {
      id: 'groceries_daily',
      label: '买菜日用',
      trigger: /(?:买菜|菜市场|超市|便利店|日用品|日用|生鲜)/i,
      terms: ['买菜', '菜市场', '生鲜', '朴朴', '叮咚买菜', '小象超市', '美团买菜', '盒马', '山姆', '永辉', '大润发', '沃尔玛', '超市', '便利店', '711', '7-eleven', '全家', '罗森', '日用', '日用品'],
      catKeys: ['日用', '买菜'],
    },
    {
      id: 'dining',
      label: '餐饮饮食',
      trigger: /(?:餐饮|吃饭|下馆子|聚餐|食堂|早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|宵夜)/i,
      terms: ['餐饮', '吃饭', '聚餐', '餐厅', '火锅', '烧烤', '烤肉', '面馆', '食堂', '早饭', '早餐', '午饭', '午餐', '晚饭', '晚餐', '夜宵', '宵夜', '零食', '水果', '甜品', '面包'],
      catKeys: ['餐饮', '美食', '夜宵'],
    },
  ];

  const RIGID_LATTE_CATEGORIES = new Set(['交通', '居住', '医疗', '教育', '通讯']);
  const COMMUTE_UTILITY_TOKENS = [
    '地铁', '公交', '巴士', '一卡通', '交通卡', '滴滴', '高德打车', '曹操', 't3', '出租车',
    '共享单车', '哈啰', '青桔', '加油', '停车', '高速', '过路费',
    '房租', '租金', '物业', '电费', '水费', '燃气', '煤气', '话费', '宽带', '话费充值',
  ];
  const FIXED_HOUSING_KEYWORDS = ['房租', '租金', '房贷', '按揭', '物业费', '取暖费', '供暖费', '房屋押金'];
  const FALSE_PET_TERMS = ['天猫', '猫眼', '猫屎', '酷狗', '搜狗', '热狗', '狗不理'];

  const state = {
    allBooks: false,
    removedChips: [],
    forceStats: false,
    presetFilter: null,
    lastQuery: '',
    lastResult: null,
    observerBound: false,
    controlsBound: false,
  };

  let fallbackCorpus = [];

  function resolveOfflineCorpus() {
    const curRecords = typeof records !== 'undefined' && Array.isArray(records) ? records : [];
    const snapAll = Array.isArray(window.__ledgerBookSnapshot?.allRecords) ? window.__ledgerBookSnapshot.allRecords : [];
    const curQuery = typeof query !== 'undefined' ? String(query || '').trim() : '';
    const isSearching = typeof searching !== 'undefined' ? searching : Boolean(el('ledger')?.classList.contains('life-searching'));
    if (!curQuery && !isSearching && !state.presetFilter && curRecords.length === 0 && snapAll.length === 0) {
      fallbackCorpus = [];
      return [];
    }
    if (!fallbackCorpus.length && !snapAll.length && !curRecords.length) return [];
    const map = new Map();
    for (const r of fallbackCorpus) {
      if (r && r.id != null) map.set(r.id, r);
    }
    for (const r of snapAll) {
      if (r && r.id != null) map.set(r.id, r);
    }
    for (const r of curRecords) {
      if (r && r.id != null) map.set(r.id, r);
    }
    fallbackCorpus = [...map.values()].slice(0, 2000);
    return fallbackCorpus;
  }

  function el(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtYuanCompact(cents) {
    const s = (Math.abs(Number(cents || 0)) / 100).toFixed(2);
    return s.endsWith('.00') ? s.slice(0, -3) : s;
  }

  function fmtAvgYuan(cents) {
    const abs = Math.abs(Number(cents || 0));
    const v = (abs / 100).toFixed(1);
    return v.endsWith('.0') ? v.slice(0, -2) : v;
  }

  function activeBookNameFallback() {
    try {
      if (window.LedgerBooks?.activeBookName) return window.LedgerBooks.activeBookName();
      if (window.__ledgerBookSnapshot?.activeBookName) return window.__ledgerBookSnapshot.activeBookName;
    } catch (_) {}
    return '日常账本';
  }

  function ensureHost() {
    const paper = document.querySelector('#ledger .ledger-paper');
    const entries = el('entries');
    if (!paper || !entries) return null;
    let host = el('ask-ledger-host');
    if (!host || host.parentElement !== paper) {
      host?.remove();
      host = document.createElement('div');
      host.id = 'ask-ledger-host';
      host.className = 'ask-ledger-host';
      host.hidden = true;
      entries.before(host);
    }
    return host;
  }

  function resetAskSession({ resetAllBooks = false } = {}) {
    state.removedChips = [];
    state.forceStats = false;
    state.presetFilter = null;
    state.lastResult = null;
    if (resetAllBooks) state.allBooks = false;
  }

  function hideHost() {
    const host = el('ask-ledger-host');
    if (host) {
      host.hidden = true;
      host.innerHTML = '';
    }
  }

  function parseSmallCnInt(token) {
    const s = String(token || '').trim();
    if (/^\d+$/.test(s)) return Number(s);
    const map = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10, '十一': 11, '十二': 12 };
    if (map[s] != null) return map[s];
    if (s.startsWith('十') && s.length === 2 && map[s[1]] != null) return 10 + map[s[1]];
    return null;
  }

  function parseSimpleNum(token) {
    const s = String(token || '').trim().replace(/,/g, '');
    if (!s) return null;
    if (/^\d+(?:\.\d{1,2})?$/.test(s)) return Number(s);
    const digits = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    const units = { '十': 10, '百': 100, '千': 1000, '万': 10000 };
    let total = 0;
    let cur = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (digits[ch] != null) {
        cur = digits[ch];
      } else if (units[ch] != null) {
        if (ch === '十' && cur === 0) cur = 1;
        total += cur * units[ch];
        cur = 0;
      } else {
        return null;
      }
    }
    return total + cur;
  }

  function monthWindowMs(year, month1) {
    const start = new Date(year, month1 - 1, 1, 0, 0, 0, 0).getTime();
    const end = new Date(year, month1, 1, 0, 0, 0, 0).getTime() - 1;
    return { startMs: start, endMs: end };
  }

  function dayWindowMs(d) {
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime() - 1;
    return { startMs: start, endMs: end };
  }

  function buildMonthRange(ymStr, label) {
    const [y, m] = String(ymStr).split('-').map(Number);
    const w = monthWindowMs(y, m);
    return { startMs: w.startMs, endMs: w.endMs, label: label || `${y}年${m}月`, spanMonths: 1 };
  }

  function parseQueryOffline(rawQuery, removedSet, forceStats, preset) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const removed = new Set(removedSet || []);

    if (preset) {
      const dateRange = !removed.has('date') && /^\d{4}-\d{2}$/.test(preset.month || '')
        ? buildMonthRange(preset.month, `${Number(preset.month.slice(0, 4))}年${Number(preset.month.slice(5))}月`)
        : null;
      const dayPattern = !removed.has('day_pattern') ? (preset.dayPattern || null) : null;
      const timeWindow = !removed.has('time_window') ? (preset.timeWindow || null) : null;
      const maxAmountCents = !removed.has('amount') && preset.maxAmountCents != null ? Number(preset.maxAmountCents) : null;
      const amountLabel = maxAmountCents != null ? `¥${fmtYuanCompact(maxAmountCents)} 以内` : null;
      const excludeRigidMode = !removed.has('rigid') ? (preset.excludeRigidMode || 'NONE') : 'NONE';
      const direction = !removed.has('direction') ? (preset.direction || 'EXPENSE') : null;
      const chips = buildJsChips({
        dateRange,
        dayPattern,
        timeWindow,
        maxAmountCents,
        amountLabel,
        excludeRigidMode,
        direction,
        tags: [],
        freeKeywords: [],
        onlyRefunded: false,
        onlyReimbursePending: false,
        sortBy: 'TIME_DESC',
        cluster: null,
      });
      return {
        rawQuery,
        intent: 'ASK_STATS',
        isAskStats: true,
        dateRange,
        dayPattern,
        timeWindow,
        cluster: null,
        tags: [],
        freeKeywords: [],
        minAmountCents: null,
        maxAmountCents,
        amountLabel,
        direction,
        sortBy: 'TIME_DESC',
        onlyRefunded: false,
        onlyReimbursePending: false,
        excludePaymentPlan: Boolean(preset.excludePaymentPlan) && !removed.has('time_window'),
        excludeReimbursed: Boolean(preset.excludeReimbursed),
        excludeRigidMode,
        chips,
      };
    }

    const normalized = String(rawQuery || '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LEN);
    let working = normalized;

    const tags = [];
    working = working.replace(/#([^\s#,，;；/、#]{1,20})/g, (_, t) => {
      if (t && !tags.includes(t)) tags.push(t);
      return ' ';
    });

    let timeWindow = null;
    let implicitTopicId = null;
    const nightMatch = working.match(/(22\s*[:：]?\s*00\s*[以之]?后|22\s*点\s*[以之]?后|晚上?\s*[1十]0\s*点\s*[以之]?后|深夜|夜宵|宵夜|半夜|夜间|夜里)/);
    if (nightMatch) {
      timeWindow = 'LATE_NIGHT';
      if (nightMatch[1] === '夜宵' || nightMatch[1] === '宵夜') implicitTopicId = 'dining';
      working = working.replace(nightMatch[0], ' ');
    } else {
      const morningMatch = working.match(/(早餐时段|早高峰|早上|早晨|清晨|早餐|早饭|早点|今早|昨早|今晨|昨晨)/);
      if (morningMatch) {
        timeWindow = 'MORNING';
        if (['早餐', '早饭', '早点'].includes(morningMatch[1])) implicitTopicId = 'dining';
        if (morningMatch[1].startsWith('今')) working = working.replace(morningMatch[0], ' 今天 ');
        else if (morningMatch[1].startsWith('昨')) working = working.replace(morningMatch[0], ' 昨天 ');
        else working = working.replace(morningMatch[0], ' ');
      }
    }

    let dayPattern = null;
    const dpMatch = working.match(/(周六日|双休日|礼拜六日|周末|工作日|周内|上班日)/);
    if (dpMatch) {
      dayPattern = /工作日|周内|上班日/.test(dpMatch[1]) ? 'WORKDAY' : 'WEEKEND';
      working = working.replace(dpMatch[0], ' ');
    }

    let dateRange = null;
    const setDate = (token, dr) => {
      if (!dateRange) {
        dateRange = dr;
        working = working.replace(token, ' ');
      }
    };

    let m = working.match(/((?:19|20)\d{2})\s*年\s*([一二三四五六七八九十0-9]{1,2})\s*月(?:份)?/);
    if (m) {
      const yr = Number(m[1]);
      const mo = parseSmallCnInt(m[2]);
      if (mo >= 1 && mo <= 12) {
        const w = monthWindowMs(yr, mo);
        setDate(m[0], { ...w, label: `${yr}年${mo}月`, spanMonths: 1 });
      }
    }
    if (!dateRange && (m = working.match(/(前两个月|前2个月|近两个月|最近两个月|近2个月|近三个月|最近三个月|过去三个月|近3个月|最近3个月|半年内|近半年|最近半年|过去半年|近六个月|近6个月)/))) {
      const t = m[1];
      if (t.startsWith('前')) {
        const s = new Date(today.getFullYear(), today.getMonth() - 2, 1, 0, 0, 0, 0).getTime();
        const e = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0).getTime() - 1;
        setDate(m[0], { startMs: s, endMs: e, label: '前两个月', spanMonths: 2 });
      } else if (t.includes('半') || t.includes('六') || t.includes('6')) {
        const s = new Date(today.getFullYear(), today.getMonth() - 6, today.getDate(), 0, 0, 0, 0).getTime();
        const e = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 0, 0).getTime() - 1;
        setDate(m[0], { startMs: s, endMs: e, label: '半年内', spanMonths: 6 });
      } else if (t.includes('两') || t.includes('2')) {
        const s = new Date(today.getFullYear(), today.getMonth() - 2, today.getDate(), 0, 0, 0, 0).getTime();
        const e = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 0, 0).getTime() - 1;
        setDate(m[0], { startMs: s, endMs: e, label: '近两个月', spanMonths: 3 });
      } else {
        const s = new Date(today.getFullYear(), today.getMonth() - 3, today.getDate(), 0, 0, 0, 0).getTime();
        const e = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 0, 0, 0).getTime() - 1;
        setDate(m[0], { startMs: s, endMs: e, label: '近三个月', spanMonths: 3 });
      }
    }
    if (!dateRange && (m = working.match(/(上上个月|上个月|上月|这个月|本月|当月)/))) {
      const offset = m[1] === '上上个月' ? -2 : (m[1].startsWith('上') ? -1 : 0);
      const target = new Date(today.getFullYear(), today.getMonth() + offset, 1);
      const w = monthWindowMs(target.getFullYear(), target.getMonth() + 1);
      setDate(m[0], { ...w, label: offset === 0 ? '这个月' : m[1], spanMonths: 1 });
    }
    if (!dateRange && (m = working.match(/((?:19|20)\d{2})\s*年/))) {
      const yr = Number(m[1]);
      setDate(m[0], {
        startMs: new Date(yr, 0, 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(yr + 1, 0, 1, 0, 0, 0, 0).getTime() - 1,
        label: `${yr}年`,
        spanMonths: 12,
      });
    }
    if (!dateRange && (m = working.match(/(今年|本年|去年|上一年|前年)/))) {
      const delta = m[1] === '前年' ? -2 : (m[1] === '去年' || m[1] === '上一年') ? -1 : 0;
      const yr = today.getFullYear() + delta;
      setDate(m[0], {
        startMs: new Date(yr, 0, 1, 0, 0, 0, 0).getTime(),
        endMs: new Date(yr + 1, 0, 1, 0, 0, 0, 0).getTime() - 1,
        label: delta === 0 ? '今年' : delta === -1 ? '去年' : '前年',
        spanMonths: 12,
      });
    }
    if (!dateRange && (m = working.match(/(上个?周|上星期|上礼拜|这周|本周|这星期|本星期|这礼拜)/))) {
      const dow = (today.getDay() + 6) % 7; // Mon=0..Sun=6
      const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dow);
      const isLast = m[1].startsWith('上');
      const startDay = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - (isLast ? 7 : 0));
      const endDay = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + 7);
      setDate(m[0], {
        startMs: startDay.getTime(),
        endMs: endDay.getTime() - 1,
        label: isLast ? '上周' : '这周',
        spanMonths: startDay.getMonth() === new Date(endDay.getTime() - 1).getMonth() ? 1 : 2,
      });
    }
    if (!dateRange && (m = working.match(/(大前天|前天|昨天|昨日|今天|今日)/))) {
      const delta = m[1] === '大前天' ? -3 : m[1] === '前天' ? -2 : (m[1].startsWith('昨') ? -1 : 0);
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + delta);
      const w = dayWindowMs(d);
      setDate(m[0], { ...w, label: delta === 0 ? '今天' : delta === -1 ? '昨天' : m[1], spanMonths: 1 });
    }
    if (!dateRange && (m = working.match(/(十二|十一|十|[一二三四五六七八九]|1[0-2]|0?[1-9])\s*月(?:份)?/))) {
      const mo = parseSmallCnInt(m[1]);
      if (mo >= 1 && mo <= 12) {
        const yr = mo > (today.getMonth() + 1) ? today.getFullYear() - 1 : today.getFullYear();
        const w = monthWindowMs(yr, mo);
        setDate(m[0], { ...w, label: yr === today.getFullYear() ? `${mo}月` : `${yr}年${mo}月`, spanMonths: 1 });
      }
    }

    let sortBy = 'TIME_DESC';
    const sortM = working.match(/(?:最贵的?|最高的一笔|最大的一笔|最贵一笔|单笔最高)/);
    if (sortM) {
      sortBy = 'AMOUNT_DESC';
      working = working.replace(sortM[0], ' ');
    }

    let onlyRefunded = false;
    const refM = working.match(/(?:退过款的?|有退款的?|含退款的?|退了款的?|部分退款|退款的?)/);
    if (refM) {
      onlyRefunded = true;
      working = working.replace(refM[0], ' ');
    }

    let onlyReimbursePending = false;
    const reimbM = working.match(/(?:待报销的?|未报销的?|可报销的?|要报销的?|需报销的?)/);
    if (reimbM) {
      onlyReimbursePending = true;
      working = working.replace(reimbM[0], ' ');
    }

    let directionExplicit = false;
    let explicitDir = null;
    if (/(?:收入|赚了多少|挣了多少|赚了|挣了|进账|入账|工资多少|奖金多少)/.test(working)) {
      directionExplicit = true;
      explicitDir = 'INCOME';
      working = working.replace(/(?:收入|赚了多少|挣了多少|赚了|挣了|进账|入账|工资多少|奖金多少)/g, ' ');
    }

    const hasCue = /(?:多少|花掉|花了|花费|开销|消费|支出|赚了|挣了|几次|几笔|哪家|哪个|最贵|最高|均价|平均|汇总|统计|一共|总共|合计|总计|累计)/.test(normalized) || directionExplicit;

    let minAmountCents = null;
    let maxAmountCents = null;
    let amountLabel = null;
    const numPat = '(?:[0-9]{1,9}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?|[零一二两三四五六七八九十百千万]+)';

    const gtM = working.match(new RegExp(`(?:超过|大于|高于|多于)\\s*(${numPat})\\s*(?:元|块|圆)?`));
    if (gtM) {
      const v = parseSimpleNum(gtM[1]);
      if (v > 0) {
        minAmountCents = Math.round(v * 100) + 1;
        amountLabel = `超过 ¥${fmtYuanCompact(Math.round(v * 100))}`;
        working = working.replace(gtM[0], ' ');
      }
    }
    const geM = working.match(new RegExp(`(?:满|至少|不少于)\\s*(${numPat})\\s*(?:元|块|圆)?`))
      || working.match(new RegExp(`(${numPat})\\s*(?:元|块|圆)?\\s*(?:以上|及以上)`));
    if (minAmountCents == null && geM) {
      const v = parseSimpleNum(geM[1]);
      if (v > 0) {
        minAmountCents = Math.round(v * 100);
        amountLabel = `满 ¥${fmtYuanCompact(minAmountCents)}`;
        working = working.replace(geM[0], ' ');
      }
    }
    const ltM = working.match(new RegExp(`(?:不到|低于|少于|小于|不足)\\s*(${numPat})\\s*(?:元|块|圆)?`));
    if (ltM) {
      const v = parseSimpleNum(ltM[1]);
      if (v > 0) {
        maxAmountCents = Math.max(1, Math.round(v * 100) - 1);
        amountLabel = `不到 ¥${fmtYuanCompact(Math.round(v * 100))}`;
        working = working.replace(ltM[0], ' ');
      }
    }
    const leM = working.match(new RegExp(`(?:不超过|至多|最多)\\s*(${numPat})\\s*(?:元|块|圆)?`))
      || working.match(new RegExp(`(${numPat})\\s*(?:元|块|圆)?\\s*(?:以内|以下|及以下)`));
    if (maxAmountCents == null && leM) {
      const v = parseSimpleNum(leM[1]);
      if (v > 0) {
        maxAmountCents = Math.round(v * 100);
        amountLabel = `¥${fmtYuanCompact(maxAmountCents)} 以内`;
        working = working.replace(leM[0], ' ');
      }
    }
    const smallM = working.match(/小额(?:消费|支出|账单)?/);
    if (smallM) {
      if (minAmountCents == null && maxAmountCents == null) {
        maxAmountCents = 3500;
        amountLabel = '小额 ≤¥35';
      }
      working = working.replace(smallM[0], ' ');
    }

    let cluster = null;
    for (const c of CLUSTERS) {
      const hit = working.match(c.trigger);
      if (hit) {
        cluster = c;
        working = working.replace(new RegExp(c.trigger.source, 'gi'), ' ');
        break;
      }
    }
    if (!cluster && implicitTopicId) {
      cluster = CLUSTERS.find(c => c.id === implicitTopicId) || null;
    }

    let freeCleaned = working
      .replace(/(?:请问|帮我|查一下|查查|看看|算算|统计一下|统计|汇总|一共|总共|合计|总计|累计|花掉|花了|花费|花销|开销|消费|支出|赚了|挣了|进账|入账|多少钱|多少|有哪些|哪些|有什么|什么|有几笔|有几次|哪几笔|哪几次|哪几个|几笔|几次|哪家|哪个|最贵的?|最高|均价|平均|时候|时段|之间|块钱|账单|记录|明细|去吃|去喝|去买|去坐|吃过|喝过|买过|点过|坐过|我们)/g, ' ')
      .replace(/[？?！!。，,、·~～:：；;()（）\[\]【】"'“”‘’]+/g, ' ');
    let prevFree = '';
    while (prevFree !== freeCleaned) {
      prevFree = freeCleaned;
      freeCleaned = freeCleaned
        .replace(/(^|[^\u4e00-\u9fa5A-Za-z0-9])(?:我|在|的|了|吗|呢|啊|吧|呀|哦|嘛|里|内|中|元|块|圆|笔|次|钱|都|是|有|去|买|喝|吃|坐|点|看|查|算)(?=[^\u4e00-\u9fa5A-Za-z0-9]|$)/g, '$1 ')
        .replace(/(?:的|了|吗|呢)(?=\s|$)/g, ' ');
    }
    freeCleaned = freeCleaned.replace(/\s+/g, ' ').trim();
    const freeKeywords = freeCleaned ? freeCleaned.split(/\s+/).filter(Boolean) : [];

    const hasSignal = Boolean(
      dateRange || dayPattern || timeWindow || minAmountCents != null || maxAmountCents != null ||
      onlyRefunded || onlyReimbursePending || sortBy === 'AMOUNT_DESC' || directionExplicit || hasCue,
    );
    const isAskStats = Boolean(forceStats || hasSignal);
    const rawDirection = directionExplicit ? explicitDir : (isAskStats ? 'EXPENSE' : null);

    const eff = {
      dateRange: removed.has('date') ? null : dateRange,
      dayPattern: removed.has('day_pattern') ? null : dayPattern,
      timeWindow: removed.has('time_window') ? null : timeWindow,
      cluster: removed.has('topic') ? null : cluster,
      tags: tags.filter(t => !removed.has(`tag:${t}`) && !removed.has('tag')),
      freeKeywords: removed.has('keyword') ? [] : freeKeywords,
      minAmountCents: removed.has('amount') ? null : minAmountCents,
      maxAmountCents: removed.has('amount') ? null : maxAmountCents,
      amountLabel: removed.has('amount') ? null : amountLabel,
      onlyRefunded: removed.has('refund') ? false : onlyRefunded,
      onlyReimbursePending: removed.has('reimburse') ? false : onlyReimbursePending,
      sortBy: removed.has('sort') ? 'TIME_DESC' : sortBy,
      direction: removed.has('direction') ? null : rawDirection,
      excludePaymentPlan: false,
      excludeReimbursed: false,
      excludeRigidMode: 'NONE',
    };
    return {
      rawQuery,
      intent: isAskStats ? 'ASK_STATS' : 'KEYWORD_SEARCH',
      isAskStats,
      ...eff,
      chips: buildJsChips(eff),
    };
  }

  function buildJsChips(spec) {
    const chips = [];
    if (spec.dateRange) chips.push({ key: 'date', label: spec.dateRange.label, tone: 'peach', removable: true });
    if (spec.dayPattern) chips.push({ key: 'day_pattern', label: spec.dayPattern === 'WEEKEND' ? '周末' : '工作日', tone: 'sky', removable: true });
    if (spec.timeWindow) chips.push({ key: 'time_window', label: spec.timeWindow === 'LATE_NIGHT' ? '深夜 22:00-05:00' : '早上 06:00-09:30', tone: 'lavender', removable: true });
    if (spec.cluster) chips.push({ key: 'topic', label: spec.cluster.label, tone: 'mint', removable: true });
    for (const tag of spec.tags || []) chips.push({ key: `tag:${tag}`, label: `#${tag}`, tone: 'sky', removable: true });
    if (spec.freeKeywords?.length) chips.push({ key: 'keyword', label: spec.freeKeywords.join(' '), tone: 'peach', removable: true });
    if (spec.amountLabel) chips.push({ key: 'amount', label: spec.amountLabel, tone: 'butter', removable: true });
    if (spec.onlyRefunded) chips.push({ key: 'refund', label: '含退款', tone: 'mint', removable: true });
    if (spec.onlyReimbursePending) chips.push({ key: 'reimburse', label: '待报销', tone: 'butter', removable: true });
    if (spec.sortBy === 'AMOUNT_DESC') chips.push({ key: 'sort', label: '最贵优先', tone: 'peach', removable: true });
    if (spec.excludeRigidMode === 'LATTE_NON_COMMUTE') chips.push({ key: 'rigid', label: '非交通刚需', tone: 'butter', removable: true });
    if (spec.excludeRigidMode === 'FIXED_HOUSING_INSTALLMENT') chips.push({ key: 'rigid', label: '不含房租分期', tone: 'sky', removable: true });
    if (spec.direction) chips.push({ key: 'direction', label: spec.direction === 'INCOME' ? '收入' : '净支出', tone: spec.direction === 'INCOME' ? 'mint' : 'peach', removable: true });
    return chips;
  }

  function isLatteEligibleJs(r) {
    if (!r || r.direction !== 'EXPENSE' || Number(r.amountCents || 0) <= 0) return false;
    if (r.origin === 'payment-plan') return false;
    const cat = String(r.category || '').trim();
    if (RIGID_LATTE_CATEGORIES.has(cat)) return false;
    const text = `${r.merchant || ''} ${r.note || ''}`.toLowerCase();
    return !COMMUTE_UTILITY_TOKENS.some(t => text.includes(t));
  }

  function isDailyNonFixedJs(r) {
    if (!r || r.direction !== 'EXPENSE' || Number(r.amountCents || 0) <= 0) return false;
    if (r.installment || r.isInstallmentPrincipal) return false;
    if (r.origin === 'payment-plan') return false;
    const cat = String(r.category || '').trim();
    if (cat === '居住' || cat === '住房') return false;
    const text = `${r.merchant || ''} ${r.note || ''}`.toLowerCase();
    return !FIXED_HOUSING_KEYWORDS.some(t => text.includes(t));
  }

  function askOfflineFallback(payload) {
    const startNs = performance.now();
    const spec = parseQueryOffline(payload.query, payload.removedChips, payload.forceStats, payload.presetFilter);
    const activeBookNorm = (window.LedgerBooks?.activeBookUid?.() ?? null) || null;
    const allBooks = Boolean(payload.allBooks);
    const allRecords = resolveOfflineCorpus();

    const matched = allRecords.filter(r => {
      if (!r || r.state !== 'POSTED') return false;
      if (r.direction === 'INCOME' && r.reimburseOffsetBatchUid) return false;
      if (!allBooks && (r.bookUid || null) !== activeBookNorm) return false;
      if (spec.direction && r.direction !== spec.direction) return false;
      const amt = Number(r.amountCents || 0);
      if (!spec.onlyRefunded && amt <= 0) return false;
      if (spec.minAmountCents != null && amt < spec.minAmountCents) return false;
      if (spec.maxAmountCents != null && amt > spec.maxAmountCents) return false;
      if (spec.onlyRefunded && !(r.refund && Number(r.refund.refundedCents || 0) > 0)) return false;
      if (spec.onlyReimbursePending && r.reimburseStatus !== 'PENDING') return false;
      if (spec.excludePaymentPlan && r.origin === 'payment-plan') return false;
      if (spec.excludeReimbursed && r.reimburseStatus === 'REIMBURSED') return false;
      if (spec.excludeRigidMode === 'LATTE_NON_COMMUTE' && !isLatteEligibleJs(r)) return false;
      if (spec.excludeRigidMode === 'FIXED_HOUSING_INSTALLMENT' && !isDailyNonFixedJs(r)) return false;
      if (spec.dateRange && (r.occurredAt < spec.dateRange.startMs || r.occurredAt > spec.dateRange.endMs)) return false;
      if (spec.dayPattern) {
        const dow = new Date(r.occurredAt).getDay();
        const isWknd = dow === 0 || dow === 6;
        if (spec.dayPattern === 'WEEKEND' && !isWknd) return false;
        if (spec.dayPattern === 'WORKDAY' && isWknd) return false;
      }
      if (spec.timeWindow) {
        const d = new Date(r.occurredAt);
        const mins = d.getHours() * 60 + d.getMinutes();
        if (spec.timeWindow === 'LATE_NIGHT' && !(d.getHours() >= 22 || d.getHours() < 5)) return false;
        if (spec.timeWindow === 'MORNING' && !(mins >= 360 && mins <= 570)) return false;
      }
      if (spec.tags.length) {
        const note = String(r.note || '').toLowerCase();
        if (spec.tags.some(t => !note.includes(`#${t.toLowerCase()}`))) return false;
      }
      if (spec.cluster) {
        const merch = String(r.merchant || '').toLowerCase();
        const cat = String(r.category || '').toLowerCase();
        const note = String(r.note || '').toLowerCase();
        let full = `${merch} ${cat} ${note}`;
        if (spec.cluster.id === 'pet') {
          for (const bad of FALSE_PET_TERMS) full = full.split(bad).join(' ');
        }
        if (spec.cluster.excludeCats?.some(c => cat === c.toLowerCase())) return false;
        if (spec.cluster.excludeTerms?.some(t => merch.includes(t))) return false;
        const catHit = spec.cluster.catKeys.some(k => cat.includes(k));
        const termHit = spec.cluster.terms.some(t => full.includes(t.toLowerCase()));
        const prefixHit = spec.cluster.channelPrefixes?.some(p => merch.startsWith(p.toLowerCase()) && cat === '餐饮');
        if (!catHit && !termHit && !prefixHit) return false;
      }
      if (spec.freeKeywords.length) {
        const hay = `${r.merchant || ''} ${r.category || ''} ${r.note || ''} ${r.transactionId || ''}`.toLowerCase();
        if (spec.freeKeywords.some(kw => !hay.includes(kw.toLowerCase()))) return false;
      }
      return true;
    }).sort((a, b) => spec.sortBy === 'AMOUNT_DESC'
      ? (Number(b.amountCents || 0) - Number(a.amountCents || 0) || b.occurredAt - a.occurredAt)
      : (b.occurredAt - a.occurredAt || b.id - a.id));

    let expenseCount = 0;
    let incomeCount = 0;
    let totalExpenseCents = 0;
    let totalIncomeCents = 0;
    let totalRefundedCents = 0;
    for (const r of matched) {
      if (r.direction === 'INCOME') {
        incomeCount += 1;
        totalIncomeCents += Number(r.amountCents || 0);
      } else {
        expenseCount += 1;
        totalExpenseCents += Number(r.amountCents || 0);
        totalRefundedCents += Number(r.refund?.refundedCents || 0);
      }
    }
    const primaryTotalCents = spec.direction === 'INCOME'
      ? totalIncomeCents
      : spec.direction === 'EXPENSE'
        ? totalExpenseCents
        : (totalExpenseCents - totalIncomeCents);
    const relCount = spec.direction === 'INCOME' ? incomeCount : spec.direction === 'EXPENSE' ? expenseCount : matched.length;
    const avgAmountCents = relCount > 0 ? Math.round(primaryTotalCents / relCount) : 0;
    const maxItem = matched.reduce((best, r) => (!best || Number(r.amountCents || 0) > Number(best.amountCents || 0)) ? r : best, null);
    const distribution = computeJsDistribution(matched, spec);

    return {
      ok: true,
      query: payload.query || '',
      intent: spec.intent,
      isAskStats: spec.isAskStats,
      allBooks,
      activeBookName: activeBookNameFallback(),
      direction: spec.direction || 'ALL',
      hasTopicExpansion: Boolean(spec.cluster),
      elapsedMs: Math.round((performance.now() - startNs) * 10) / 10,
      chips: spec.chips,
      summary: {
        matchedCount: matched.length,
        expenseCount,
        incomeCount,
        totalExpenseCents,
        totalIncomeCents,
        totalRefundedCents,
        primaryTotalCents,
        avgAmountCents,
        maxSingle: maxItem ? {
          id: maxItem.id,
          merchant: maxItem.merchant || maxItem.category || '未命名商户',
          category: maxItem.category || '其他',
          amountCents: Number(maxItem.amountCents || 0),
          occurredAt: maxItem.occurredAt,
        } : null,
      },
      distribution,
      hasMore: false,
      items: matched.slice(0, 150),
    };
  }

  function computeJsDistribution(matched, spec) {
    if (!matched.length) return { mode: 'NONE', buckets: [] };
    const monthSet = new Set();
    for (const r of matched) {
      const d = new Date(r.occurredAt);
      monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const months = [...monthSet].sort();
    const multiMonth = (spec.dateRange && spec.dateRange.spanMonths >= 2) || months.length >= 2;
    const tones = ['peach', 'butter', 'mint', 'sky', 'lavender'];

    if (multiMonth) {
      const axis = [];
      if (spec.dateRange && spec.dateRange.spanMonths >= 2) {
        const s = new Date(spec.dateRange.startMs);
        const e = new Date(spec.dateRange.endMs);
        let curY = s.getFullYear();
        let curM = s.getMonth() + 1;
        const endKey = e.getFullYear() * 12 + (e.getMonth() + 1);
        while (curY * 12 + curM <= endKey && axis.length < 12) {
          axis.push(`${curY}-${String(curM).padStart(2, '0')}`);
          curM += 1;
          if (curM > 12) { curM = 1; curY += 1; }
        }
      } else {
        axis.push(...months.slice(0, 12));
      }
      const map = new Map(axis.map(k => [k, { sum: 0, count: 0 }]));
      for (const r of matched) {
        const d = new Date(r.occurredAt);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const prev = map.get(k);
        if (prev) {
          prev.sum += Number(r.amountCents || 0);
          prev.count += 1;
        }
      }
      const total = Math.max(1, [...map.values()].reduce((a, b) => a + b.sum, 0));
      return {
        mode: 'MONTHLY_BARS',
        buckets: [...map.entries()].map(([k, v]) => ({
          key: k,
          label: `${Number(k.slice(5))}月`,
          amountCents: v.sum,
          count: v.count,
          sharePct: Math.round((v.sum * 1000) / total) / 10,
          tone: 'peach',
        })),
      };
    }

    const byCat = new Map();
    for (const r of matched) {
      const cat = String(r.category || '').trim() || '其他';
      const prev = byCat.get(cat) || { sum: 0, count: 0 };
      prev.sum += Number(r.amountCents || 0);
      prev.count += 1;
      byCat.set(cat, prev);
    }
    if (byCat.size >= 2) {
      const sorted = [...byCat.entries()].sort((a, b) => b[1].sum - a[1].sum);
      const total = Math.max(1, sorted.reduce((s, [, v]) => s + v.sum, 0));
      const buckets = sorted.slice(0, 4).map(([k, v], idx) => ({
        key: k,
        label: k,
        amountCents: v.sum,
        count: v.count,
        sharePct: Math.round((v.sum * 1000) / total) / 10,
        tone: tones[idx % tones.length],
      }));
      if (sorted.length > 4) {
        const restSum = sorted.slice(4).reduce((s, [, v]) => s + v.sum, 0);
        const restCnt = sorted.slice(4).reduce((s, [, v]) => s + v.count, 0);
        buckets.push({
          key: '其他',
          label: '其他',
          amountCents: restSum,
          count: restCnt,
          sharePct: Math.round((restSum * 1000) / total) / 10,
          tone: 'lavender',
        });
      }
      return { mode: 'CATEGORY_SHARE', buckets };
    }

    const weekLabels = ['1-7日', '8-14日', '15-21日', '22-28日', '29日+'];
    const buckets = weekLabels.slice(0, 4).map((label, idx) => ({
      key: `w${idx + 1}`,
      label,
      amountCents: 0,
      count: 0,
      sharePct: 0,
      tone: tones[idx % tones.length],
    }));
    let hasDay29 = false;
    for (const r of matched) {
      const day = new Date(r.occurredAt).getDate();
      if (day >= 29 && !hasDay29) {
        hasDay29 = true;
        buckets.push({ key: 'w5', label: weekLabels[4], amountCents: 0, count: 0, sharePct: 0, tone: 'lavender' });
      }
      const idx = Math.min(buckets.length - 1, Math.floor((day - 1) / 7));
      buckets[idx].amountCents += Number(r.amountCents || 0);
      buckets[idx].count += 1;
    }
    const total = Math.max(1, buckets.reduce((s, b) => s + b.amountCents, 0));
    buckets.forEach(b => { b.sharePct = Math.round((b.amountCents * 1000) / total) / 10; });
    return { mode: 'WEEKLY_BARS', buckets };
  }

  function computeFallbackHabitFingerprints(monthStr) {
    if (!/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/.test(String(monthStr || '').trim())) return [];
    const [y, m] = monthStr.split('-').map(Number);
    const activeBook = (window.LedgerBooks?.activeBookUid?.() ?? null) || null;
    const rawList = resolveOfflineCorpus();
    const list = rawList.filter(r => {
      if (!r || r.state !== 'POSTED' || r.direction !== 'EXPENSE' || Number(r.amountCents || 0) <= 0) return false;
      if (r.reimburseStatus === 'REIMBURSED') return false;
      if ((r.bookUid || null) !== activeBook) return false;
      const d = new Date(Number(r.occurredAt || 0));
      return d.getFullYear() === y && (d.getMonth() + 1) === m;
    });
    if (!list.length) return [];

    const cards = [];
    // 1. Late night >= 3
    const night = list.filter(r => {
      if (r.origin === 'payment-plan') return false;
      const h = new Date(r.occurredAt).getHours();
      return h >= 22 || h < 5;
    });
    if (night.length >= 3) {
      const totalCents = night.reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const sceneMap = new Map();
      for (const r of night) {
        const text = `${r.merchant || ''} ${r.note || ''}`;
        const sc = /外卖|美团|饿了么/.test(text) ? '外卖' : (r.category === '购物' || /淘宝|京东|拼多多/.test(text) ? '网购' : (r.category || '日常消费'));
        sceneMap.set(sc, (sceneMap.get(sc) || 0) + 1);
      }
      const topScenes = [...sceneMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
      const sceneText = topScenes.length >= 2 ? `${topScenes[0]}与${topScenes[1]}` : (topScenes[0] || '日常消费');
      cards.push({
        id: 'fp_late_night',
        kind: 'LATE_NIGHT',
        tone: 'lavender',
        badge: '夜间足迹',
        title: `深夜时段共有 ${night.length} 笔消费`,
        summary: `本月 22:00 后共有 ${night.length} 笔夜间消费（¥${fmtYuanCompact(totalCents)}），主要为${sceneText}。`,
        metricLabel: `¥${fmtYuanCompact(totalCents)}`,
        count: night.length,
        totalCents,
        askQuery: `${y}年${m}月深夜消费`,
        presetFilter: { month: monthStr, direction: 'EXPENSE', timeWindow: 'LATE_NIGHT', excludePaymentPlan: true, excludeReimbursed: true, excludeRigidMode: 'NONE' },
      });
    }

    // 2. Latte factor <= 35元, >= 10 bills
    const small = list.filter(r => Number(r.amountCents || 0) <= 3500 && isLatteEligibleJs(r));
    if (small.length >= 10) {
      const totalCents = small.reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const brandMap = new Map();
      for (const r of small) {
        const name = String(r.merchant || r.category || '日常小店').trim();
        brandMap.set(name, (brandMap.get(name) || 0) + 1);
      }
      const topBrands = [...brandMap.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
      const suffix = topBrands.length ? `，常去${topBrands.join('、')}` : '';
      cards.push({
        id: 'fp_latte_factor',
        kind: 'LATTE_FACTOR',
        tone: 'butter',
        badge: '日常小确幸',
        title: `¥35 以内小确幸共 ${small.length} 笔`,
        summary: `单笔 ¥35 以内的小确幸共 ${small.length} 笔，悄悄攒出了 ¥${fmtYuanCompact(totalCents)}${suffix}。`,
        metricLabel: `¥${fmtYuanCompact(totalCents)}`,
        count: small.length,
        totalCents,
        askQuery: `${y}年${m}月35元以内小额消费`,
        presetFilter: { month: monthStr, direction: 'EXPENSE', maxAmountCents: 3500, excludeReimbursed: true, excludeRigidMode: 'LATTE_NON_COMMUTE' },
      });
    }

    // 3. Weekend ratio >= 1.6x
    const daily = list.filter(isDailyNonFixedJs);
    const wknd = [];
    const wkdy = [];
    let maxDay = 1;
    for (const r of daily) {
      const d = new Date(r.occurredAt);
      if (d.getDate() > maxDay) maxDay = d.getDate();
      if (d.getDay() === 0 || d.getDay() === 6) wknd.push(r);
      else wkdy.push(r);
    }
    if (wknd.length && wkdy.length) {
      const now = new Date();
      const daysInMonth = new Date(y, m, 0).getDate();
      const ymCur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const effDays = monthStr < ymCur ? daysInMonth : (monthStr === ymCur ? Math.max(now.getDate(), maxDay) : maxDay);
      let wkndDays = 0;
      let wkdyDays = 0;
      for (let day = 1; day <= effDays; day++) {
        const dow = new Date(y, m - 1, day).getDay();
        if (dow === 0 || dow === 6) wkndDays += 1;
        else wkdyDays += 1;
      }
      const wkndSum = wknd.reduce((s, r) => s + Number(r.amountCents || 0), 0);
      const wkdySum = wkdy.reduce((s, r) => s + Number(r.amountCents || 0), 0);
      if (wkndDays >= 1 && wkdyDays >= 1 && wkndSum >= 5000 && wkdySum > 0) {
        const wkndAvg = wkndSum / wkndDays;
        const wkdyAvg = wkdySum / wkdyDays;
        if (wkndAvg >= wkdyAvg * 1.6) {
          const ratioText = (wkndAvg / wkdyAvg).toFixed(1);
          cards.push({
            id: 'fp_weekend_ratio',
            kind: 'WEEKEND_RATIO',
            tone: 'sky',
            badge: '周末节律',
            title: `周末日均开销约为工作日 ${ratioText} 倍`,
            summary: `剔除房租分期等固定项后，本月周末日均 ¥${fmtYuanCompact(Math.round(wkndAvg))}（共 ${wknd.length} 笔 · ¥${fmtYuanCompact(wkndSum)}），工作日日均 ¥${fmtYuanCompact(Math.round(wkdyAvg))}，周末生活更有烟火气。`,
            metricLabel: `${ratioText}×`,
            count: wknd.length,
            totalCents: wkndSum,
            askQuery: `${y}年${m}月周末日常开销`,
            presetFilter: { month: monthStr, direction: 'EXPENSE', dayPattern: 'WEEKEND', excludeReimbursed: true, excludeRigidMode: 'FIXED_HOUSING_INSTALLMENT' },
          });
        }
      }
    }
    return cards.slice(0, 3);
  }

  function renderInspirations(host) {
    host.hidden = false;
    host.innerHTML = `
      <section class="ask-inspirations" aria-label="问账灵感词">
        <div class="ask-insp-head">
          <span class="ask-insp-title">试试这样问账</span>
          <button type="button" class="ask-insp-adv" id="ask-open-advanced">高级筛选 ›</button>
        </div>
        <div class="ask-insp-chips">
          ${INSPIRATIONS.map(item => `
            <button type="button" class="ask-insp-chip is-${esc(item.tone)}" data-ask-sample="${esc(item.text)}">${esc(item.text)}</button>
          `).join('')}
        </div>
      </section>`;

    host.querySelectorAll('[data-ask-sample]').forEach(btn => {
      btn.onclick = () => {
        const sample = btn.dataset.askSample;
        if (!sample) return;
        const input = el('ledger-search');
        const clearBtn = el('search-clear');
        resetAskSession();
        state.lastQuery = sample;
        if (input) input.value = sample;
        if (clearBtn) clearBtn.hidden = false;
        if (typeof window.applySearch === 'function') window.applySearch();
        input?.blur();
      };
    });

    const advBtn = el('ask-open-advanced');
    if (advBtn) {
      advBtn.onclick = () => {
        if (typeof window.NextGenGrowth?.openAdvancedSearchDialog === 'function') {
          window.NextGenGrowth.openAdvancedSearchDialog();
        } else {
          el('search-adv-trigger')?.click();
        }
      };
    }
  }

  function renderDistributionHtml(dist) {
    if (!dist || !Array.isArray(dist.buckets) || !dist.buckets.length || dist.mode === 'NONE') return '';

    if (dist.mode === 'CATEGORY_SHARE') {
      const segments = dist.buckets.filter(b => Number(b.amountCents || 0) > 0);
      if (!segments.length) return '';
      return `
        <div class="ask-dist-block">
          <div class="ask-dist-share-bar" role="img" aria-label="分类占比分布">
            ${segments.map(b => `<span class="ask-dist-seg is-${esc(b.tone || 'peach')}" style="width:${Math.max(4, Number(b.sharePct || 0)).toFixed(1)}%"></span>`).join('')}
          </div>
          <div class="ask-dist-legend">
            ${segments.map(b => `
              <span class="ask-dist-leg-item">
                <i class="is-${esc(b.tone || 'peach')}" aria-hidden="true"></i>
                <b>${esc(b.label)}</b>
                <small>${Number(b.sharePct || 0).toFixed(0)}%</small>
              </span>`).join('')}
          </div>
        </div>`;
    }

    const buckets = dist.buckets;
    const peak = Math.max(1, ...buckets.map(b => Number(b.amountCents || 0)));
    const dense = buckets.length >= 8;
    const compactMonth = dist.mode === 'MONTHLY_BARS' && buckets.length > 6;
    return `
      <div class="ask-dist-block">
        <div class="ask-dist-bars${dense ? ' is-dense' : ''}" style="--ask-bar-cols:${buckets.length}" role="img" aria-label="${dist.mode === 'MONTHLY_BARS' ? '月度消费分布' : '周次消费分布'}">
          ${buckets.map(b => {
            const amt = Number(b.amountCents || 0);
            const isPeak = amt > 0 && amt === peak;
            const hPct = amt <= 0 ? 6 : Math.max(18, Math.round((amt * 100) / peak));
            const labelText = compactMonth ? String(b.label || '').replace(/月$/, '') : String(b.label || '');
            return `
              <div class="ask-dist-col${isPeak ? ' is-peak' : ''}${amt <= 0 ? ' is-empty' : ''}" title="${esc(b.label)}">
                <div class="ask-dist-track"><span style="height:${hPct}%"></span></div>
                <small>${esc(labelText)}</small>
              </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  function renderHeroCard(host, res) {
    host.hidden = false;
    const sum = res.summary || {};
    const chips = Array.isArray(res.chips) ? res.chips : [];
    const dir = res.direction || 'EXPENSE';
    const primaryLabel = dir === 'INCOME' ? '累计实收总额' : dir === 'ALL' ? '累计净支出' : '累计净实付总额';
    const primaryCents = Number(sum.primaryTotalCents || 0);
    const negPrefix = primaryCents < 0 ? '−' : '';
    const count = Number(sum.matchedCount || 0);
    const avgCents = Number(sum.avgAmountCents || 0);
    const refundedCents = Number(sum.totalRefundedCents || 0);
    const maxSingle = sum.maxSingle || null;

    const formatted = fmtMoney(primaryCents);
    const dot = formatted.indexOf('.');
    const intPart = dot >= 0 ? formatted.slice(0, dot) : formatted;
    const decPart = dot >= 0 ? formatted.slice(dot) : '';

    host.innerHTML = `
      <article class="ask-hero-card" aria-label="问账直答卡">
        <div class="ask-hero-top">
          <span class="ask-hero-badge">智能直答</span>
          <div class="ask-book-seg" role="group" aria-label="账本统计范围">
            <button type="button" data-ask-books="current" aria-pressed="${String(!state.allBooks)}">当前账本</button>
            <button type="button" data-ask-books="all" aria-pressed="${String(state.allBooks)}">全部账本</button>
          </div>
        </div>
        ${chips.length || state.removedChips.length ? `
          <div class="ask-chips-row" role="group" aria-label="已识别筛选条件，点击可移除">
            ${chips.map(c => `
              <button type="button" class="ask-cond-chip is-${esc(c.tone || 'peach')}" data-ask-remove="${esc(c.key)}" aria-label="移除筛选条件：${esc(c.label)}">
                <span>${esc(c.label)}</span>
                <span class="ask-chip-x" aria-hidden="true">×</span>
              </button>`).join('')}
            ${state.removedChips.length ? '<button type="button" class="ask-chips-reset" id="ask-chips-reset">重置条件</button>' : ''}
          </div>` : ''}
        <div class="ask-hero-answer">
          <div class="ask-hero-label-row">
            <span class="ask-hero-label">${esc(primaryLabel)}</span>
            ${refundedCents > 0 ? `<span class="ask-refund-note">已扣减退款 ¥${esc(fmtYuanCompact(refundedCents))}</span>` : ''}
          </div>
          <div class="ask-hero-amount"><small>${negPrefix}¥</small><span>${esc(intPart)}</span>${decPart ? `<small class="ask-hero-dec">${esc(decPart)}</small>` : ''}</div>
          <div class="ask-hero-submetrics">
            <span>共 <b>${count}</b> 笔</span>
            <span class="ask-dot" aria-hidden="true">·</span>
            <span>单笔均价 <b>¥${esc(fmtAvgYuan(avgCents))}</b></span>
            ${maxSingle ? `<button type="button" class="ask-max-btn" data-ask-max-id="${Number(maxSingle.id)}">最高 ¥${esc(fmtYuanCompact(maxSingle.amountCents))}（${esc(maxSingle.merchant)}）</button>` : ''}
          </div>
        </div>
        ${renderDistributionHtml(res.distribution)}
      </article>`;

    host.querySelectorAll('[data-ask-books]').forEach(btn => {
      btn.onclick = () => {
        const nextAll = btn.dataset.askBooks === 'all';
        if (state.allBooks === nextAll) return;
        state.allBooks = nextAll;
        syncLedgerSearch({ fromAskAction: true });
      };
    });

    host.querySelectorAll('[data-ask-remove]').forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.askRemove;
        if (!key || state.removedChips.includes(key)) return;
        state.removedChips = [...state.removedChips, key];
        state.forceStats = true;
        syncLedgerSearch({ fromAskAction: true });
      };
    });

    const resetBtn = el('ask-chips-reset');
    if (resetBtn) {
      resetBtn.onclick = () => {
        state.removedChips = [];
        syncLedgerSearch({ fromAskAction: true });
      };
    }

    const maxBtn = host.querySelector('[data-ask-max-id]');
    if (maxBtn) {
      maxBtn.onclick = () => {
        const id = Number(maxBtn.dataset.askMaxId);
        const row = (state.lastResult?.items || []).find(item => Number(item.id) === id);
        if (id && typeof window.openRecord === 'function') {
          window.openRecord(id, { trigger: maxBtn, summary: row });
        }
      };
    }
  }

  function renderMatchedEntries(res) {
    const entriesEl = el('entries');
    if (!entriesEl || typeof window.ledgerRecordRow !== 'function') return;
    const rows = Array.isArray(res.items) ? res.items : [];
    const groups = new Map();
    for (const r of rows) {
      const key = typeof window.localTime === 'function' ? window.localTime(r.occurredAt).slice(0, 10) : new Date(r.occurredAt).toISOString().slice(0, 10);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }

    const nowMs = Date.now();
    const todayKey = typeof window.localTime === 'function' ? window.localTime(nowMs).slice(0, 10) : '';
    const yestKey = typeof window.localTime === 'function' ? window.localTime(nowMs - 86400000).slice(0, 10) : '';
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

    const timelineMarkup = [...groups.entries()].map(([key, dayRows]) => {
      const d = new Date(dayRows[0].occurredAt);
      const label = key === todayKey ? '今天' : key === yestKey ? '昨天' : weekdays[d.getDay()];
      const mmdd = `${key.slice(5, 7)}月${key.slice(8, 10)}日`;
      const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
      const relTag = key === todayKey ? '今天' : key === yestKey ? '昨天' : '';
      const daySums = typeof window.sums === 'function'
        ? window.sums(dayRows)
        : { expense: dayRows.reduce((s, x) => s + (x.direction !== 'INCOME' ? Number(x.amountCents || 0) : 0), 0), income: dayRows.reduce((s, x) => s + (x.direction === 'INCOME' ? Number(x.amountCents || 0) : 0), 0) };
      const captionVal = res.direction === 'INCOME'
        ? `+¥${fmtMoney(daySums.income)}`
        : (res.direction === 'ALL' && daySums.income > 0 && daySums.expense === 0 ? `+¥${fmtMoney(daySums.income)}` : `¥${fmtMoney(daySums.expense)}`);
      const rowHtml = dayRows.map(r => window.ledgerRecordRow(r)).join('');
      if (typeof window.LedgerThemes?.component === 'function') {
        return window.LedgerThemes.component('app-timeline-markup-2', {
          key,
          d,
          query: '1',
          label,
          mmdd,
          weekday,
          relTag,
          pending: 0,
          hasPosted: true,
          caption: captionVal,
          dayExpense: daySums.expense,
          dayIncome: daySums.income,
          filter: res.direction === 'INCOME' ? 'income' : (res.direction === 'EXPENSE' ? 'expense' : 'all'),
          money: fmtMoney,
          escapeText: esc,
          entries: rowHtml,
        });
      }
      return rowHtml;
    }).join('');

    const scopeBar = !res.isAskStats
      ? `<p class="search-scope">${res.allBooks ? '搜索全部账本 · 全部月份' : `${esc(res.activeBookName || activeBookNameFallback())} · 搜索全部月份`}</p>`
      : '';
    const emptyMsg = res.isAskStats
      ? '<div class="empty-state">未找到匹配的账单，可点击上方条件 × 放宽筛选</div>'
      : '<div class="empty-state">未找到匹配的账单</div>';

    const fullMarkup = scopeBar + (timelineMarkup || emptyMsg);
    if (typeof window.renderTimeline === 'function') {
      window.renderTimeline(fullMarkup);
    } else {
      entriesEl.innerHTML = fullMarkup;
    }

    const byId = new Map(rows.map(r => [Number(r.id), r]));
    entriesEl.querySelectorAll('.merchant-icon > img:not(.category-image)').forEach(img => {
      const failed = () => { img.parentElement.classList.remove('merchant-icon'); img.remove(); };
      img.onerror = failed;
      if (img.complete && !img.naturalWidth) failed();
    });
    entriesEl.querySelectorAll('[data-record],[data-pending]').forEach(btn => {
      const id = Number(btn.dataset.record || btn.dataset.pending);
      const row = byId.get(id);
      if (res.allBooks && row?.bookName && row.bookName !== res.activeBookName) {
        const meta = btn.querySelector('.record-meta, .entry-subtitle');
        if (meta && !meta.querySelector('.ask-book-badge')) {
          const span = document.createElement('span');
          span.className = 'tag ask-book-badge';
          span.textContent = row.bookName;
          meta.appendChild(span);
        }
      }
      btn.onclick = () => {
        if (window.LedgerBooks?.isBatchMode?.()) {
          window.LedgerBooks.toggleBatchRecord(id);
          return;
        }
        if (typeof window.openRecord === 'function') {
          window.openRecord(id, { trigger: btn, summary: row });
        }
      };
    });
    if (typeof window.bindSwipeRows === 'function') window.bindSwipeRows();
  }

  function syncLedgerSearch({ fromAskAction = false } = {}) {
    if (typeof page !== 'undefined' && page !== 'ledger') return;
    if (typeof expenseDetail !== 'undefined' && expenseDetail) {
      hideHost();
      return;
    }
    const isSearching = typeof searching !== 'undefined' ? searching : Boolean(el('ledger')?.classList.contains('life-searching'));
    if (!isSearching) {
      resetAskSession();
      hideHost();
      return;
    }

    const host = ensureHost();
    if (!host) return;
    const inputVal = (el('ledger-search')?.value ?? (typeof query !== 'undefined' ? query : '')).trim();
    if (!fromAskAction && !state.presetFilter && inputVal !== state.lastQuery) {
      state.removedChips = [];
      state.forceStats = false;
    }
    state.lastQuery = inputVal;

    if (!inputVal && !state.presetFilter) {
      renderInspirations(host);
      return;
    }

    const payload = {
      query: inputVal,
      allBooks: state.allBooks,
      removedChips: state.removedChips,
      forceStats: state.forceStats,
      limit: 150,
      ...(state.presetFilter ? { presetFilter: state.presetFilter } : {}),
    };

    const hasNativeAsk = Boolean(window.LedgerNative?.askLedgerBills);
    let res = null;
    if (hasNativeAsk) {
      try {
        res = JSON.parse(window.LedgerNative.askLedgerBills(JSON.stringify(payload)));
      } catch (_) {}
    }
    if (!res?.ok) {
      res = askOfflineFallback(payload);
    }
    state.lastResult = res;

    // Keep native app.js keyword search intact when running in browser mocks without askLedgerBills
    if (!hasNativeAsk && !res.isAskStats && !state.presetFilter && !res.hasTopicExpansion) {
      hideHost();
      return;
    }

    if (res.isAskStats) {
      renderHeroCard(host, res);
    } else {
      hideHost();
    }
    renderMatchedEntries(res);
  }

  function openWithQuery(rawQuery) {
    const clean = String(rawQuery || '').trim().slice(0, MAX_QUERY_LEN);
    if (Boolean(window.LedgerThemes?.isExtended?.()) && el('bill-search') && window.ThemeTwoBillSearch?.open) {
      window.ThemeTwoBillSearch.open({
        returnPage: typeof page === 'string' && page !== 'bill-search' ? page : 'ledger',
        query: clean,
        mode: clean ? 'results' : 'hub',
        focusInput: !clean,
      });
      return;
    }
    resetAskSession({ resetAllBooks: true });
    state.lastQuery = clean;
    if (typeof window.go === 'function') window.go('ledger');
    setTimeout(() => {
      if (typeof window.setSearchOpen === 'function') window.setSearchOpen(true, !clean);
      const input = el('ledger-search');
      const clearBtn = el('search-clear');
      if (input) input.value = clean;
      if (clearBtn) clearBtn.hidden = !clean;
      if (clean && window.LedgerNative?.askLedgerBills && parseQueryOffline(clean).isAskStats) {
        if (typeof query !== 'undefined') query = clean;
        syncLedgerSearch({ fromAskAction: true });
        input?.blur();
      } else if (clean && typeof window.applySearch === 'function') {
        window.applySearch();
        input?.blur();
      } else {
        syncLedgerSearch();
      }
    }, 30);
  }

  function openFromFingerprint(fp) {
    if (!fp) return;
    const sheet = el('sheet');
    if (sheet?.open && typeof window.closeSheet === 'function') window.closeSheet(false);
    const fpAskText = String(fp.askQuery || fp.title || '').trim().slice(0, MAX_QUERY_LEN);
    if (Boolean(window.LedgerThemes?.isExtended?.()) && el('bill-search') && window.ThemeTwoBillSearch?.open) {
      window.ThemeTwoBillSearch.open({
        returnPage: typeof page === 'string' && page !== 'bill-search' ? page : 'stats',
        query: fpAskText,
        presetFilter: fp.presetFilter || null,
        allBooks: false,
        mode: 'results',
      });
      return;
    }
    resetAskSession({ resetAllBooks: true });
    state.allBooks = false;
    state.forceStats = true;
    state.presetFilter = fp.presetFilter || null;
    const askText = String(fp.askQuery || fp.title || '').trim().slice(0, MAX_QUERY_LEN);
    state.lastQuery = askText;

    if (typeof window.go === 'function') window.go('ledger');
    setTimeout(() => {
      if (typeof window.setSearchOpen === 'function') window.setSearchOpen(true, false);
      state.allBooks = false;
      state.forceStats = true;
      state.removedChips = [];
      state.presetFilter = fp.presetFilter || null;
      state.lastQuery = askText;
      const input = el('ledger-search');
      const clearBtn = el('search-clear');
      if (input) input.value = askText;
      if (clearBtn) clearBtn.hidden = !askText;
      if (typeof query !== 'undefined') query = askText;
      syncLedgerSearch({ fromAskAction: true });
      input?.blur();
    }, 35);
  }

  function bindControls() {
    if (state.controlsBound) return;
    state.controlsBound = true;

    const searchInput = el('ledger-search');
    if (searchInput) {
      searchInput.addEventListener('focus', () => {
        if (typeof searching !== 'undefined' && searching) syncLedgerSearch();
      });
      searchInput.addEventListener('input', () => {
        if (state.presetFilter) {
          state.presetFilter = null;
          state.forceStats = false;
        }
        state.removedChips = [];
      });
    }

    const searchToggle = el('search-toggle');
    if (searchToggle) {
      searchToggle.addEventListener('click', () => {
        if (Boolean(window.LedgerThemes?.isExtended?.()) && el('bill-search')) return;
        setTimeout(() => syncLedgerSearch(), 0);
      });
    }

    const clearBtn = el('search-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        resetAskSession();
        state.lastQuery = '';
        setTimeout(() => syncLedgerSearch(), 0);
      });
    }

    const cancelBtn = el('search-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        resetAskSession();
        state.lastQuery = '';
        hideHost();
      });
    }

    const ledgerScreen = el('ledger');
    if (ledgerScreen && !state.observerBound && typeof MutationObserver === 'function') {
      state.observerBound = true;
      let wasSearching = ledgerScreen.classList.contains('life-searching');
      new MutationObserver(() => {
        const nowSearching = ledgerScreen.classList.contains('life-searching');
        if (nowSearching === wasSearching) return;
        wasSearching = nowSearching;
        if (nowSearching) {
          syncLedgerSearch();
        } else {
          resetAskSession();
          hideHost();
        }
      }).observe(ledgerScreen, { attributes: true, attributeFilter: ['class'] });
    }

    window.LedgerLifecycle?.on?.('render', detail => {
      if (detail?.page === 'ledger') syncLedgerSearch();
    });
    window.LedgerLifecycle?.on?.('page', detail => {
      if (detail?.id !== 'ledger') {
        resetAskSession();
        hideHost();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindControls);
  } else {
    bindControls();
  }

  window.AskLedgerUI = {
    syncLedgerSearch,
    openWithQuery,
    openFromFingerprint,
    computeFallbackHabitFingerprints,
    askOfflineFallback,
    parseQueryOffline,
  };
})();
