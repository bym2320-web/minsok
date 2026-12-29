(function () {
  'use strict';

  const COLLECTION = 'frozenInventory';

  // 한우 기본 품목 구성
  const HANWOO_BYPRODUCT_CUT_ITEMS = [
    '사골', '잡뼈', '우족', '꼬리', '반골', '마구리'
  ];

  const HANWOO_BYPRODUCT_BOX_ITEMS = [
    '우지방', '4각머리(두)', '우설X머리', '택배머리', '골발머리', '알꼬리', '골발우설X', '한우우설(냉동)'
  ];

  const HANWOO_MEAT_ITEMS = [
    '냉동양지', '냉동우둔', '냉동사태', '냉동목심',
    '냉동설도', '냉동앞다리', '냉동통사태', '냉동차돌박이'
  ];

  const HANWOO_GRADES = ['1++', '1+', '1', '2', '3'];

  // 한돈 기본 23개 품목
  const DEFAULT_HANDON_ITEMS = [
    '꽃삼겹(냉동/비닐포장)',
    '삼겹살(냉동/진공)',
    '미박삼겹살(냉동/진공)',
    '수육용목심(냉동/진공)',
    '앞다리(냉동/진공)',
    '미박앞다리(냉동/진공)',
    '뼈삼겹(냉동/미박/박피)',
    '목심(냉동)',
    '뒷다리(냉동)',
    '갈비(냉동/진공)',
    '갈매기살(냉동)',
    '안심(냉동/진공)',
    '등심(냉동)',
    '미박뒷사태(속사태/냉동)',
    '등심덧살(냉동)',
    '항정살(냉동)',
    '장족(냉동)',
    '등갈비(냉동)',
    '미니족(냉동/단족)',
    '돼지등뼈(냉동)',
    '냉동돈피(돼지껍질)',
    '냉동지방A',
    '돼지사골'
  ];

  function createDefaultHanwooData() {
    const cut = {};
    HANWOO_BYPRODUCT_CUT_ITEMS.forEach(function (name) {
      cut[name] = { uncut: '', cut: '' };
    });
    const box = {};
    HANWOO_BYPRODUCT_BOX_ITEMS.forEach(function (name) {
      box[name] = '';
    });
    const meat = {};
    HANWOO_MEAT_ITEMS.forEach(function (name) {
      meat[name] = { '1++': '', '1+': '', '1': '', '2': '', '3': '' };
    });
    return {
      cut: cut,
      box: box,
      meat: meat,
      updatedAt: null,
      updatedBy: null
    };
  }

  function createDefaultHandonData() {
    return {
      items: DEFAULT_HANDON_ITEMS.map(function (name, idx) {
        return { id: 'hd_' + (idx + 1), name: name, qty: '', extQty: '' };
      }),
      dailyChanges: {},
      updatedAt: null,
      updatedBy: null
    };
  }

  // 냉장한돈 25개 품목 (엑셀 합계 박스 <-> 쇼핑몰 친한돈 냉장 매칭 및 품목별 부족 기준 '이하')
  const CHILLED_HANDON_CONFIG = [
    // 삼겹 · 목심 (10개)
    { group: 'belly', name: '삼겹살', excelNames: ['삼겹'], shopNames: ['삼겹살'], limit: 20 },
    { group: 'belly', name: '삼겹살 (암돼지)', excelNames: ['암삼겹'], shopNames: ['삼겹살(암돼지)'], limit: 20 },
    { group: 'belly', name: '명품삼겹', excelNames: ['명품삼겹'], shopNames: ['친한돈명품삼겹(선별/2판/미추리제거)', '친한돈명품삼겹'], limit: 10 },
    { group: 'belly', name: '미박삼겹살', excelNames: ['미삼겹'], shopNames: ['미박삼겹살'], limit: 10 },
    { group: 'belly', name: '미박삼겹살 (암돼지)', excelNames: ['암미삼겹'], shopNames: ['미박삼겹살(암돼지)'], limit: 10 },
    { group: 'belly', name: '수육용 미박삼겹살', alias: '미삼B', excelNames: ['미삼B'], shopNames: ['수육용 미박삼겹살'], limit: 15 },
    { group: 'belly', name: '미박삼겹 (3분할)', alias: '미삼B 분할', excelNames: ['미삼B 분할', '미삼B분할'], shopNames: ['미박삼겹(3분할)'], limit: 10 },
    { group: 'belly', name: '목심', excelNames: ['목심'], shopNames: ['목심'], limit: 20 },
    { group: 'belly', name: '목심 (암돼지)', excelNames: ['암목심'], shopNames: ['목심(암돼지)'], limit: 20 },
    { group: 'belly', name: '수육용 목심', alias: '목심B', excelNames: ['목심B'], shopNames: ['수육용 목심'], limit: 20 },

    // 정육 · 특수부위 (15개)
    { group: 'butcher', name: '앞다리', excelNames: ['앞다리'], shopNames: ['앞다리'], limit: 25 },
    { group: 'butcher', name: '미박앞다리', excelNames: ['미박앞다리'], shopNames: ['미박앞다리'], limit: 25 },
    { group: 'butcher', name: '도깨비살', excelNames: ['도깨비살'], shopNames: ['앞다리(도깨비살)'], limit: 10 },
    { group: 'butcher', name: '갈비', excelNames: ['갈비'], shopNames: ['갈비'], limit: 15 },
    { group: 'butcher', name: '후지 (뒷다리)', excelNames: ['뒷다리'], shopNames: ['뒷다리'], limit: 10 },
    { group: 'butcher', name: '미후지 (미박뒷다리)', excelNames: ['미박뒷다리'], shopNames: ['미박뒷다리'], limit: 10 },
    { group: 'butcher', name: '등심', excelNames: ['등심'], shopNames: ['등심'], limit: 10 },
    { group: 'butcher', name: '안심', excelNames: ['안심'], shopNames: ['안심'], limit: 10 },
    { group: 'butcher', name: '뒷사태 (속사태)', excelNames: ['뒷사태'], shopNames: ['뒷사태(속사태)'], limit: 10 },
    { group: 'butcher', name: '미박뒷사태 (속사태)', excelNames: ['미박뒷사태'], shopNames: ['미박뒷사태(속사태)'], limit: 15 },
    { group: 'butcher', name: '등갈비', excelNames: ['등갈비'], shopNames: ['등갈비'], limit: 10 },
    { group: 'butcher', name: '등심덧살', excelNames: ['등심덧살'], shopNames: ['등심덧살'], limit: 10 },
    { group: 'butcher', name: '갈매기살', excelNames: ['갈매기'], shopNames: ['갈매기살'], limit: 10 },
    { group: 'butcher', name: '항정살', excelNames: ['항정'], shopNames: ['항정살'], limit: 10 },
    { group: 'butcher', name: '돈정육 (잡육)', excelNames: ['정육'], shopNames: ['돈정육(잡육/냉장)', '돈정육'], limit: 10 }
  ];

  const invState = {
    subTab: 'chilled', // 'chilled' | 'hanwoo' | 'handon'
    hanwooFilter: 'all', // 'all' | 'hasStock' | 'shortage'
    handonFilter: 'all', // 'all' | 'changed' | 'hasStock' | 'extStock' | 'shortage'
    chilledFilter: 'all', // 'all' | 'hasStock' | 'shortage'
    hanwoo: createDefaultHanwooData(),
    handon: createDefaultHandonData(),
    handonSavedQtyMap: {},
    hanwooDirty: false,
    handonDirty: false,
    handonReorderMode: false,
    handonMoveSourceId: null,
    dragSourceId: null,
    // 온라인 사이트(minsokmeat.com/shopin) 및 회사 PC 엑셀 실시간 재고 비교 상태
    shopStock: null, // { fetchedAt, hanwoo: [], handon: [], chilledShop: [], chilledExcel: [], chilledExcelMtime: 0 }
    shopStockLoading: false,
    shopStockError: '',
    shopStockLastTryAt: 0,
    initialized: false,
    listenersBound: false
  };

  // =========================================================
  // 온라인 사이트(minsokmeat.com/shopin) 실시간 냉동재고 매칭 로직
  // =========================================================
  function parseStockQty(val) {
    const s = String(val == null ? '' : val).trim();
    if (!s || /^[-xX없음품절]+$/.test(s)) return 0;
    if (s.includes('+')) {
      return s.split('+').reduce(function (acc, part) {
        const m = part.match(/\d+(?:\.\d+)?/);
        return acc + (m ? Number(m[0]) : 0);
      }, 0);
    }
    const m = s.match(/\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : 0;
  }

  function normStockName(name) {
    return String(name || '')
      .replace(/-(sale|new)\s*$/i, '')
      .replace(/-+\s*$/, '')
      .replace(/\s+/g, '')
      .toLowerCase();
  }

  function formatStockNum(n) {
    if (!Number.isFinite(n)) return '0';
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
  }

  function formatClockOnly(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  function getTodayDateKey(ts) {
    const d = ts ? new Date(ts) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatHourMin(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function getHandonExtQty(it) {
    return parseStockQty(it && it.extQty);
  }

  function getHandonTotalQty(it) {
    return parseStockQty(it && it.qty) + getHandonExtQty(it);
  }

  function syncHandonSavedQtyMap(items) {
    const map = {};
    (items || []).forEach(function (it) {
      if (it && it.id) {
        map[it.id] = {
          qty: it.qty != null ? String(it.qty) : '',
          extQty: it.extQty != null ? String(it.extQty) : ''
        };
      }
    });
    invState.handonSavedQtyMap = map;
  }

  function getActiveHandonDailyChanges() {
    const todayKey = getTodayDateKey();
    const raw = (invState.handon && invState.handon.dailyChanges) || {};
    const validIds = {};
    ((invState.handon && invState.handon.items) || []).forEach(function (it) {
      if (it && it.id) validIds[it.id] = true;
    });
    const active = {};
    Object.keys(raw).forEach(function (id) {
      const rec = raw[id];
      if (rec && rec.dateKey === todayKey && validIds[id]) {
        active[id] = rec;
      }
    });
    return active;
  }

  function formatHandonDiffBadge(prevQty, newQty, compact) {
    const p = parseStockQty(prevQty);
    const n = parseStockQty(newQty);
    const diff = n - p;
    const sizeCls = compact ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]';
    if (diff > 0) {
      return `<span class="inline-flex items-center ${sizeCls} rounded-md bg-emerald-100 text-emerald-700 font-extrabold leading-none">+${formatStockNum(diff)}</span>`;
    }
    if (diff < 0) {
      return `<span class="inline-flex items-center ${sizeCls} rounded-md bg-rose-100 text-[#B30E2A] font-extrabold leading-none">${formatStockNum(diff)}</span>`;
    }
    return `<span class="inline-flex items-center ${sizeCls} rounded-md bg-slate-100 text-slate-600 font-bold leading-none">변경</span>`;
  }

  function findWebItem(list, keywordsOrExact) {
    if (!Array.isArray(list) || list.length === 0) return null;
    const targets = Array.isArray(keywordsOrExact) ? keywordsOrExact : [keywordsOrExact];
    for (let i = 0; i < targets.length; i++) {
      const want = normStockName(targets[i]);
      if (!want) continue;
      const exact = list.find(function (it) { return normStockName(it.name) === want || normStockName(it.rawName) === want; });
      if (exact) return exact;
    }
    for (let i = 0; i < targets.length; i++) {
      const want = normStockName(targets[i]);
      if (!want) continue;
      const partial = list.find(function (it) { return normStockName(it.name).includes(want); });
      if (partial) return partial;
    }
    return null;
  }

  // 한돈 '삼겹살(냉동/진공)' 합산 그룹 판별: 삼겹(암) + 정삼겹(삼겹/진공) + B삼겹 (+ 기본 삼겹살(냉동/진공))
  function isHandonSamgyeopGroupItem(itemName) {
    const n = normStockName(itemName);
    if (!n) return false;
    if (n.includes('꽃삼겹') || n.includes('미박삼겹') || n.includes('뼈삼겹') || n.includes('갈비삼겹')) return false;
    return (
      n.includes('삼겹(암)') ||
      n.includes('암삼겹') ||
      n.includes('정삼겹') ||
      n.includes('b삼겹') ||
      n === normStockName('삼겹살(냉동/진공)')
    );
  }

  // 한돈 '뼈삼겹(냉동/미박/박피)' 합산 그룹 판별: 박피 갈비삼겹(냉동) + 미박 갈비삼겹(냉동) (+ 기본 뼈삼겹)
  function isHandonBoneSamgyeopGroupItem(itemName) {
    const n = normStockName(itemName);
    if (!n) return false;
    return (
      n.includes('갈비삼겹') ||
      n.includes('뼈삼겹')
    );
  }

  // 한우 앱 재고 vs 온라인 웹 재고 비교표 생성 (기준: 앱 재고 > 0 이고 쇼핑몰 재고 15 미만이면 표시)
  const DEFAULT_LOW_STOCK_THRESHOLD = 15;
  const HANDON_SAMGYEOP_THRESHOLD = 55;

  function evaluateHanwooComparison() {
    const webList = invState.shopStock && Array.isArray(invState.shopStock.hanwoo)
      ? invState.shopStock.hanwoo
      : null;
    if (!webList) return { byKey: {}, alerts: [] };

    const data = invState.hanwoo;
    const byKey = {};
    const alerts = [];

    // 1. 냉동부산물 (절단/비절단)
    const cutWebMap = {
      '사골': { webNames: ['사골'], mode: 'sum' },
      '잡뼈': { webNames: ['잡뼈'], mode: 'sum' },
      '우족': { webNames: ['우족'], mode: 'sum' },
      '꼬리': { webNames: ['반골꼬리'], mode: 'sum' },
      '반골': { webNames: ['절단 반골뼈(알꼬리제외)', '절단반골뼈'], mode: 'cutOnly' },
      '마구리': { webNames: ['한우갈비 마구리(냉동)', '마구리'], mode: 'sum' }
    };

    HANWOO_BYPRODUCT_CUT_ITEMS.forEach(function (name) {
      const cfg = cutWebMap[name];
      if (!cfg) return;
      const webItem = findWebItem(webList, cfg.webNames);
      if (!webItem) return;
      const row = (data.cut && data.cut[name]) || { uncut: '', cut: '' };
      const uncutN = parseStockQty(row.uncut);
      const cutN = parseStockQty(row.cut);
      const appQty = cfg.mode === 'cutOnly' ? cutN : (uncutN + cutN);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = appQty > 0 && webItem.qty < threshold;
      const info = {
        appQty: appQty,
        webQty: webItem.qty,
        webName: webItem.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: webItem.qty <= 0
      };
      byKey['cut:' + name] = info;
      if (needUpload) {
        alerts.push({
          label: cfg.mode === 'cutOnly' ? `${name}(절단)` : name,
          appQty: appQty,
          webName: webItem.name,
          webQty: webItem.qty,
          threshold: threshold
        });
      }
    });

    // 2. 냉동부산물 (박스) — 택배머리, 골발우설X는 비교 제외 / 4각머리(두)+우설X머리 합산 매칭
    const somuriWeb = findWebItem(webList, ['한우거세 소머리(택배불가)(23kg이상/4각절단)1두분', '4각절단']);
    if (somuriWeb) {
      const q1 = parseStockQty(data.box && data.box['4각머리(두)']);
      const q2 = parseStockQty(data.box && data.box['우설X머리']);
      const sumQ = q1 + q2;
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = sumQ > 0 && somuriWeb.qty < threshold;
      const sharedInfo = {
        appQty: sumQ,
        webQty: somuriWeb.qty,
        webName: '소머리(4각절단)',
        threshold: threshold,
        needUpload: needUpload,
        isZero: somuriWeb.qty <= 0
      };
      byKey['box:4각머리(두)'] = sharedInfo;
      byKey['box:우설X머리'] = sharedInfo;
      if (needUpload) {
        alerts.push({
          label: '4각머리(두) + 우설X머리',
          appQty: sumQ,
          webName: '소머리(4각절단)',
          webQty: somuriWeb.qty,
          threshold: threshold
        });
      }
    }

    const boxSingleMap = {
      '우지방': ['우지방(두태지방)', '우지방'],
      '골발머리': ['한우머리 골발(머리뼈 없음)1두분', '한우머리 골발'],
      '알꼬리': ['알꼬리(등급무관)', '알꼬리'],
      '한우우설(냉동)': ['한우우설(냉동)', '한우우설']
    };
    Object.keys(boxSingleMap).forEach(function (name) {
      const webItem = findWebItem(webList, boxSingleMap[name]);
      if (!webItem) return;
      const appQty = parseStockQty(data.box && data.box[name]);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = appQty > 0 && webItem.qty < threshold;
      byKey['box:' + name] = {
        appQty: appQty,
        webQty: webItem.qty,
        webName: webItem.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: webItem.qty <= 0
      };
      if (needUpload) {
        alerts.push({
          label: name,
          appQty: appQty,
          webName: webItem.name,
          webQty: webItem.qty,
          threshold: threshold
        });
      }
    });

    // 3. 냉동정육 (등급별 합계) — 냉동양지는 비교 제외
    const meatWebMap = {
      '냉동우둔': ['냉동우둔'],
      '냉동사태': ['냉동사태'],
      '냉동목심': ['냉동목심'],
      '냉동설도': ['냉동설도'],
      '냉동앞다리': ['냉동앞다리'],
      '냉동통사태': ['통사태(냉동)(뼈있음)', '통사태'],
      '냉동차돌박이': ['차돌박이(냉동)', '차돌박이']
    };
    Object.keys(meatWebMap).forEach(function (name) {
      const webItem = findWebItem(webList, meatWebMap[name]);
      if (!webItem) return;
      const row = (data.meat && data.meat[name]) || {};
      const appQty = HANWOO_GRADES.reduce(function (acc, g) {
        return acc + parseStockQty(row[g]);
      }, 0);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = appQty > 0 && webItem.qty < threshold;
      byKey['meat:' + name] = {
        appQty: appQty,
        webQty: webItem.qty,
        webName: webItem.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: webItem.qty <= 0
      };
      if (needUpload) {
        alerts.push({
          label: name,
          appQty: appQty,
          webName: webItem.name,
          webQty: webItem.qty,
          threshold: threshold
        });
      }
    });

    return { byKey: byKey, alerts: alerts };
  }

  // 한돈 앱 재고 vs 온라인 웹 재고 비교표 생성 (일반 15 미만 / 삼겹살 55 미만 표시)
  function evaluateHandonComparison() {
    const webList = invState.shopStock && Array.isArray(invState.shopStock.handon)
      ? invState.shopStock.handon
      : null;
    if (!webList) return { byId: {}, alerts: [] };

    const items = (invState.handon && invState.handon.items) || [];
    const byId = {};
    const alerts = [];

    // 삼겹살(냉동/진공) 3종 합산 그룹 계산 (회사 + 외부 합산, 기준: 55개 미만)
    const samgyeopWeb = findWebItem(webList, ['삼겹살(냉동/진공)']);
    const samgyeopItems = items.filter(function (it) { return isHandonSamgyeopGroupItem(it.name); });
    if (samgyeopWeb && samgyeopItems.length > 0) {
      const sumQ = samgyeopItems.reduce(function (acc, it) {
        return acc + getHandonTotalQty(it);
      }, 0);
      const extSumQ = samgyeopItems.reduce(function (acc, it) {
        return acc + getHandonExtQty(it);
      }, 0);
      const threshold = HANDON_SAMGYEOP_THRESHOLD;
      const needUpload = sumQ > 0 && samgyeopWeb.qty < threshold;
      const groupNames = samgyeopItems.map(function (it) { return it.name; }).join(' + ');
      const info = {
        appQty: sumQ,
        extQty: extSumQ,
        webQty: samgyeopWeb.qty,
        webName: samgyeopWeb.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: samgyeopWeb.qty <= 0
      };
      samgyeopItems.forEach(function (it) {
        byId[it.id] = info;
      });
      if (needUpload) {
        alerts.push({
          label: samgyeopItems.length > 1 ? `삼겹살 합계 (${groupNames})` : samgyeopItems[0].name,
          appQty: sumQ,
          extQty: extSumQ,
          webName: samgyeopWeb.name,
          webQty: samgyeopWeb.qty,
          threshold: threshold
        });
      }
    }

    // 뼈삼겹(냉동/미박/박피) 합산 그룹 계산: 박피 갈비삼겹(냉동) + 미박 갈비삼겹(냉동) (회사 + 외부 합산, 기준: 15개 미만)
    const boneSamgyeopWeb = findWebItem(webList, ['뼈삼겹(냉동/미박/박피)', '뼈삼겹']);
    const boneSamgyeopItems = items.filter(function (it) { return !byId[it.id] && isHandonBoneSamgyeopGroupItem(it.name); });
    if (boneSamgyeopWeb && boneSamgyeopItems.length > 0) {
      const sumQ = boneSamgyeopItems.reduce(function (acc, it) {
        return acc + getHandonTotalQty(it);
      }, 0);
      const extSumQ = boneSamgyeopItems.reduce(function (acc, it) {
        return acc + getHandonExtQty(it);
      }, 0);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = sumQ > 0 && boneSamgyeopWeb.qty < threshold;
      const groupNames = boneSamgyeopItems.map(function (it) { return it.name; }).join(' + ');
      const info = {
        appQty: sumQ,
        extQty: extSumQ,
        webQty: boneSamgyeopWeb.qty,
        webName: boneSamgyeopWeb.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: boneSamgyeopWeb.qty <= 0
      };
      boneSamgyeopItems.forEach(function (it) {
        byId[it.id] = info;
      });
      if (needUpload) {
        alerts.push({
          label: boneSamgyeopItems.length > 1 ? `뼈삼겹 합계 (${groupNames})` : boneSamgyeopItems[0].name,
          appQty: sumQ,
          extQty: extSumQ,
          webName: boneSamgyeopWeb.name,
          webQty: boneSamgyeopWeb.qty,
          threshold: threshold
        });
      }
    }

    // 나머지 한돈 품목 1:1 매칭 (회사 + 외부 합산, 기준: 15개 미만)
    items.forEach(function (it) {
      if (byId[it.id]) return;
      const webItem = findWebItem(webList, [it.name]);
      if (!webItem) return;
      const appQty = getHandonTotalQty(it);
      const extQty = getHandonExtQty(it);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = appQty > 0 && webItem.qty < threshold;
      byId[it.id] = {
        appQty: appQty,
        extQty: extQty,
        webQty: webItem.qty,
        webName: webItem.name,
        threshold: threshold,
        needUpload: needUpload,
        isZero: webItem.qty <= 0
      };
      if (needUpload) {
        alerts.push({
          label: it.name,
          appQty: appQty,
          extQty: extQty,
          webName: webItem.name,
          webQty: webItem.qty,
          threshold: threshold
        });
      }
    });

    return { byId: byId, alerts: alerts };
  }

  // 냉장한돈 엑셀 합계 박스 vs 쇼핑몰(친한돈 냉장) 비교표 생성 (기준: 보유 재고 > 0 이고 쇼핑몰 <= 품목별 기준)
  function evaluateChilledHandonComparison() {
    const stock = invState.shopStock;
    const excelList = stock && Array.isArray(stock.chilledExcel) ? stock.chilledExcel : [];
    const shopList = stock && Array.isArray(stock.chilledShop) ? stock.chilledShop : [];
    const hasData = Boolean(stock && (excelList.length > 0 || shopList.length > 0));

    const excelMap = {};
    excelList.forEach(function (it) {
      const k = normStockName(it.name);
      if (!k) return;
      const q = Number(it.qty);
      excelMap[k] = Number.isFinite(q) ? q : 0;
    });

    const shopMap = {};
    shopList.forEach(function (it) {
      const k1 = normStockName(it.name);
      const k2 = normStockName(it.rawName);
      const q = Number(it.qty);
      const safeQty = Number.isFinite(q) ? q : 0;
      if (k1 && !(k1 in shopMap)) shopMap[k1] = { name: it.name, qty: safeQty };
      if (k2 && !(k2 in shopMap)) shopMap[k2] = { name: it.name, qty: safeQty };
    });

    const rows = [];
    const alerts = [];

    CHILLED_HANDON_CONFIG.forEach(function (cfg) {
      let excelQty = 0;
      let excelFound = false;
      for (let i = 0; i < cfg.excelNames.length; i++) {
        const ek = normStockName(cfg.excelNames[i]);
        if (ek in excelMap) {
          excelQty = excelMap[ek];
          excelFound = true;
          break;
        }
      }

      let shopItem = null;
      for (let i = 0; i < cfg.shopNames.length; i++) {
        const sk = normStockName(cfg.shopNames[i]);
        if (sk in shopMap) {
          shopItem = shopMap[sk];
          break;
        }
      }
      // 명품삼겹·돈정육 등 괄호 설명이 바뀔 수 있는 긴 고유명만 보조 부분일치 허용
      if (!shopItem && shopList.length > 0) {
        for (let i = 0; i < cfg.shopNames.length; i++) {
          const sk = normStockName(cfg.shopNames[i]);
          if (sk.length >= 4) {
            const hit = shopList.find(function (it) {
              return normStockName(it.name).indexOf(sk) === 0;
            });
            if (hit) {
              shopItem = { name: hit.name, qty: Number.isFinite(Number(hit.qty)) ? Number(hit.qty) : 0 };
              break;
            }
          }
        }
      }

      const shopQty = shopItem ? shopItem.qty : null;
      const needUpload = excelQty > 0 && shopQty !== null && shopQty <= cfg.limit;
      const row = {
        group: cfg.group,
        name: cfg.name,
        alias: cfg.alias || '',
        limit: cfg.limit,
        stock: excelQty,
        excelFound: excelFound,
        shop: shopQty,
        shopName: shopItem ? shopItem.name : '',
        needUpload: needUpload
      };
      rows.push(row);
      if (needUpload) {
        alerts.push(row);
      }
    });

    return {
      rows: rows,
      alerts: alerts,
      hasData: hasData,
      excelCount: excelList.length,
      shopCount: shopList.length,
      excelMtime: stock ? Number(stock.chilledExcelMtime || 0) : 0
    };
  }

  function renderInlineWebBadge(info) {
    if (!info) return '';
    if (info.needUpload) {
      const label = info.isZero
        ? '쇼핑몰 등록필요 (0)'
        : `쇼핑몰 부족 (${formatStockNum(info.webQty)})`;
      const cls = info.isZero
        ? 'bg-red-600 text-white'
        : 'bg-rose-100 border border-rose-300 text-[#B30E2A]';
      return `<span class="inline-flex items-center px-1.5 py-0.5 rounded-md ${cls} text-[10px] font-extrabold whitespace-nowrap" title="재고 ${formatStockNum(info.appQty)} / 쇼핑몰(${esc(info.webName)}) ${formatStockNum(info.webQty)} (기준 ${info.threshold} 미만)">${label}</span>`;
    }
    return `<span class="inline-flex items-center px-1.5 py-0.5 rounded-md border bg-slate-100 border-slate-200 text-slate-600 text-[10px] font-bold whitespace-nowrap" title="쇼핑몰(${esc(info.webName)}): ${formatStockNum(info.webQty)} / 재고: ${formatStockNum(info.appQty)}">쇼핑몰 ${formatStockNum(info.webQty)}</span>`;
  }

  function isUserEditingFrozenPanel() {
    const panel = document.getElementById('frozenTabPanel');
    if (!panel) return false;
    if (invState.hanwooDirty || invState.handonDirty || invState.handonReorderMode) return true;
    const active = document.activeElement;
    if (active && panel.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return true;
    }
    return false;
  }

  function parseShopStockDocData(d) {
    if (!d) return null;
    let hw = [];
    let hd = [];
    let chilledShop = [];
    let chilledExcel = [];
    try {
      if (Array.isArray(d.hanwoo)) hw = d.hanwoo;
      else if (typeof d.hanwooJson === 'string' && d.hanwooJson) hw = JSON.parse(d.hanwooJson);
    } catch (e) {}
    try {
      if (Array.isArray(d.handon)) hd = d.handon;
      else if (typeof d.handonJson === 'string' && d.handonJson) hd = JSON.parse(d.handonJson);
    } catch (e) {}
    try {
      if (Array.isArray(d.chilledShop)) chilledShop = d.chilledShop;
      else if (typeof d.chilledShopJson === 'string' && d.chilledShopJson) chilledShop = JSON.parse(d.chilledShopJson);
    } catch (e) {}
    try {
      if (Array.isArray(d.chilledExcel)) chilledExcel = d.chilledExcel;
      else if (typeof d.chilledExcelJson === 'string' && d.chilledExcelJson) chilledExcel = JSON.parse(d.chilledExcelJson);
    } catch (e) {}
    return {
      fetchedAt: Number(d.fetchedAt || Date.now()),
      hanwoo: Array.isArray(hw) ? hw : [],
      handon: Array.isArray(hd) ? hd : [],
      chilledShop: Array.isArray(chilledShop) ? chilledShop : [],
      chilledExcel: Array.isArray(chilledExcel) ? chilledExcel : [],
      chilledExcelMtime: Number(d.chilledExcelMtime || 0)
    };
  }

  function fetchShopStock(force) {
    if (!force) return;
    const b = getBridge();
    const db = b ? b.getDb() : null;
    if (!db || invState.shopStockLoading) return;

    invState.shopStockLoading = true;
    invState.shopStockError = '';
    render();

    db.collection(COLLECTION).doc('shopStock').get()
      .then(function (doc) {
        if (doc.exists) {
          invState.shopStock = parseShopStockDocData(doc.data());
          invState.shopStockError = '';
          if (b) b.showToast('쇼핑몰 최신 재고를 불러왔습니다.');
        } else {
          invState.shopStockError = '회사 PC 자동 동기화 대기 중입니다.';
        }
      })
      .catch(function (err) {
        console.warn('쇼핑몰 재고 조회 오류:', err);
        invState.shopStockError = '쇼핑몰 재고를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
      })
      .finally(function () {
        invState.shopStockLoading = false;
        render();
      });
  }

  function renderShopSyncBanner(alerts, kindLabel) {
    const loading = invState.shopStockLoading;
    const stock = invState.shopStock;
    const err = invState.shopStockError;
    const count = alerts.length;

    let bodyHtml = '';
    if (loading && !stock) {
      bodyHtml = '<p class="text-xs font-bold text-slate-500">쇼핑몰 실시간 냉동재고를 자동으로 불러오는 중...</p>';
    } else if (err && !stock) {
      bodyHtml = `<p class="text-xs font-bold text-red-600">${esc(err)}</p>`;
    } else if (stock) {
      if (count > 0) {
        const chips = alerts.map(function (a) {
          const extPart = a.extQty > 0 ? ` · 외부 ${formatStockNum(a.extQty)}` : '';
          return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-700 text-[11px] font-extrabold shadow-2xs"><span>${esc(a.label)}</span><span class="text-slate-500 font-bold">(재고 ${formatStockNum(a.appQty)}${extPart} · 쇼핑몰 ${formatStockNum(a.webQty)})</span></span>`;
        }).join('');
        const titleSuffix = kindLabel === '냉동한돈' ? '' : ` (${count}건)`;
        bodyHtml = `
          <div class="rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
            <p class="text-xs font-extrabold text-[#B30E2A]">쇼핑몰 재고 보충 필요 · ${esc(kindLabel)}${titleSuffix}</p>
            <div class="flex flex-wrap gap-1.5">${chips}</div>
          </div>
        `;
      } else {
        bodyHtml = `
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-extrabold text-emerald-800">
            재고가 있는 ${esc(kindLabel)} 품목의 쇼핑몰 재고가 모두 기준 이상입니다.
          </div>
        `;
      }
    }

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-4 py-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <span class="text-xs font-extrabold text-slate-900">쇼핑몰 실시간 재고 비교</span>
            ${stock ? `<span class="text-[11px] font-semibold text-slate-400">${esc(formatClockOnly(stock.fetchedAt))} 자동 연동</span>` : ''}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-inv-refresh-shop="1"
              ${loading ? 'disabled' : ''}
              class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-extrabold cursor-pointer transition disabled:opacity-50"
            >
              ${loading ? '조회 중...' : '새로고침'}
            </button>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;
  }

  function getBridge() {
    return window.MinsokBridge || null;
  }

  function esc(val) {
    const b = getBridge();
    if (b && typeof b.escapeHtml === 'function') return b.escapeHtml(val);
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function canEditFrozenInventory() {
    const b = getBridge();
    if (!b) return false;
    if (typeof b.canEditCategory === 'function') {
      return b.canEditCategory('frozen');
    }
    if (typeof b.getCurrentUser !== 'function') return false;
    const user = b.getCurrentUser();
    if (!user) return false;
    const part = typeof b.normalizePartName === 'function' ? b.normalizePartName(user.part) : (user.part || '');
    return user.isAdmin === true || part === '냉동';
  }

  function formatUpdatedText(ts, by) {
    if (!ts) return '아직 저장된 기록이 없습니다.';
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `최종 수정: ${y}-${m}-${day} ${hh}:${mm}${by ? ` (${by})` : ''}`;
  }

  function mergeHanwooData(remote) {
    const base = createDefaultHanwooData();
    if (!remote) return base;

    if (remote.cut) {
      HANWOO_BYPRODUCT_CUT_ITEMS.forEach(function (name) {
        if (remote.cut[name]) {
          base.cut[name] = {
            uncut: remote.cut[name].uncut != null ? String(remote.cut[name].uncut) : '',
            cut: remote.cut[name].cut != null ? String(remote.cut[name].cut) : ''
          };
        }
      });
    }
    if (remote.box) {
      HANWOO_BYPRODUCT_BOX_ITEMS.forEach(function (name) {
        if (remote.box[name] != null) {
          base.box[name] = String(remote.box[name]);
        }
      });
    }
    if (remote.meat) {
      HANWOO_MEAT_ITEMS.forEach(function (name) {
        if (remote.meat[name]) {
          HANWOO_GRADES.forEach(function (g) {
            if (remote.meat[name][g] != null) {
              base.meat[name][g] = String(remote.meat[name][g]);
            }
          });
        }
      });
    }
    base.updatedAt = remote.updatedAt || null;
    base.updatedBy = remote.updatedBy || null;
    return base;
  }

  function mergeHandonData(remote) {
    if (!remote || !Array.isArray(remote.items) || remote.items.length === 0) {
      return createDefaultHandonData();
    }
    const dailyChanges = {};
    if (remote.dailyChanges && typeof remote.dailyChanges === 'object') {
      Object.keys(remote.dailyChanges).forEach(function (id) {
        const rec = remote.dailyChanges[id];
        if (rec && typeof rec === 'object' && rec.dateKey) {
          const entry = {
            prevQty: rec.prevQty != null ? String(rec.prevQty) : '',
            newQty: rec.newQty != null ? String(rec.newQty) : '',
            dateKey: String(rec.dateKey),
            changedAt: Number(rec.changedAt || 0),
            changedBy: rec.changedBy ? String(rec.changedBy) : ''
          };
          if (rec.prevExtQty != null || rec.newExtQty != null) {
            entry.prevExtQty = rec.prevExtQty != null ? String(rec.prevExtQty) : '';
            entry.newExtQty = rec.newExtQty != null ? String(rec.newExtQty) : '';
          }
          dailyChanges[id] = entry;
        }
      });
    }
    return {
      items: remote.items.map(function (it, idx) {
        return {
          id: it.id || ('hd_' + Date.now() + '_' + idx),
          name: String(it.name || ''),
          qty: it.qty != null ? String(it.qty) : '',
          extQty: it.extQty != null ? String(it.extQty) : ''
        };
      }),
      dailyChanges: dailyChanges,
      updatedAt: remote.updatedAt || null,
      updatedBy: remote.updatedBy || null
    };
  }

  function initFirestoreSync() {
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;

    // 한우 실시간 동기화
    db.collection(COLLECTION).doc('hanwoo').onSnapshot(function (doc) {
      if (invState.hanwooDirty) return;
      invState.hanwoo = doc.exists ? mergeHanwooData(doc.data()) : createDefaultHanwooData();
      render();
    }, function (err) {
      console.error('frozenInventory/hanwoo onSnapshot 오류:', err);
    });

    // 한돈 실시간 동기화
    db.collection(COLLECTION).doc('handon').onSnapshot(function (doc) {
      if (invState.handonDirty) return;
      invState.handon = doc.exists ? mergeHandonData(doc.data()) : createDefaultHandonData();
      syncHandonSavedQtyMap(invState.handon.items);
      render();
    }, function (err) {
      console.error('frozenInventory/handon onSnapshot 오류:', err);
    });

    // 회사 PC가 5분마다 자동 동기화하는 쇼핑몰 냉동재고 실시간 구독 (문서 1개 ~2KB)
    db.collection(COLLECTION).doc('shopStock').onSnapshot(function (doc) {
      if (doc.exists) {
        invState.shopStock = parseShopStockDocData(doc.data());
        invState.shopStockError = '';
      } else {
        invState.shopStock = null;
      }
      if (!isUserEditingFrozenPanel()) {
        render();
      }
    }, function (err) {
      console.warn('frozenInventory/shopStock onSnapshot 오류:', err);
    });
  }

  function notifyFrozenUpdated(b, senderName) {
    if (!b) return;
    if (typeof b.sendFcmPushForFrozenInventory === 'function') {
      b.sendFcmPushForFrozenInventory(senderName);
    } else if (typeof b.sendFcmPushForRibs === 'function') {
      b.sendFcmPushForRibs('냉동 재고 최신화 되었습니다.', senderName, '냉동 재고 현황');
    }
  }

  function saveHanwoo() {
    const b = getBridge();
    if (!b || !canEditFrozenInventory()) {
      if (b) b.showToast('관리자 또는 냉동 파트 인원만 수정할 수 있습니다.');
      return;
    }
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user) return;

    const payload = {
      cut: invState.hanwoo.cut,
      box: invState.hanwoo.box,
      meat: invState.hanwoo.meat,
      updatedAt: Date.now(),
      updatedBy: user.name
    };

    db.collection(COLLECTION).doc('hanwoo').set(payload)
      .then(function () {
        invState.hanwooDirty = false;
        invState.hanwoo.updatedAt = payload.updatedAt;
        invState.hanwoo.updatedBy = payload.updatedBy;
        render();
        b.showToast('한우 냉동재고가 저장되었습니다.');
        notifyFrozenUpdated(b, user.name);
      })
      .catch(function (err) {
        console.error('한우 재고 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다.');
      });
  }

  function saveHandon() {
    const b = getBridge();
    if (!b || !canEditFrozenInventory()) {
      if (b) b.showToast('관리자 또는 냉동 파트 인원만 수정할 수 있습니다.');
      return;
    }
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user) return;

    const now = Date.now();
    const todayKey = getTodayDateKey(now);
    const prevMap = invState.handonSavedQtyMap || {};
    const currentIdSet = {};
    (invState.handon.items || []).forEach(function (it) {
      if (it && it.id) currentIdSet[it.id] = true;
    });

    // 오늘 날짜의 기존 변경 기록만 유지 (자정이 지난 기록 및 삭제된 품목은 자동 정리)
    const nextDailyChanges = {};
    const existingChanges = (invState.handon && invState.handon.dailyChanges) || {};
    Object.keys(existingChanges).forEach(function (id) {
      const rec = existingChanges[id];
      if (rec && rec.dateKey === todayKey && currentIdSet[id]) {
        nextDailyChanges[id] = rec;
      }
    });

    // 직전 저장 개수와 달라진 품목 기록 (회사 재고 · 외부창고 재고 모두 추적)
    (invState.handon.items || []).forEach(function (it) {
      if (!it || !it.id) return;
      const savedEntry = prevMap[it.id] || { qty: '', extQty: '' };
      const before = String(savedEntry.qty != null ? savedEntry.qty : '').trim();
      const after = String(it.qty != null ? it.qty : '').trim();
      const beforeExt = String(savedEntry.extQty != null ? savedEntry.extQty : '').trim();
      const afterExt = String(it.extQty != null ? it.extQty : '').trim();
      if (before !== after || beforeExt !== afterExt) {
        nextDailyChanges[it.id] = {
          prevQty: before,
          newQty: after,
          prevExtQty: beforeExt,
          newExtQty: afterExt,
          dateKey: todayKey,
          changedAt: now,
          changedBy: user.name
        };
      }
    });

    const payload = {
      items: invState.handon.items,
      dailyChanges: nextDailyChanges,
      updatedAt: now,
      updatedBy: user.name
    };

    db.collection(COLLECTION).doc('handon').set(payload)
      .then(function () {
        invState.handonDirty = false;
        invState.handonReorderMode = false;
        invState.handonMoveSourceId = null;
        invState.handon.dailyChanges = nextDailyChanges;
        invState.handon.updatedAt = payload.updatedAt;
        invState.handon.updatedBy = payload.updatedBy;
        syncHandonSavedQtyMap(invState.handon.items);
        render();
        b.showToast('한돈 냉동재고가 저장되었습니다.');
        notifyFrozenUpdated(b, user.name);
      })
      .catch(function (err) {
        console.error('한돈 재고 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다.');
      });
  }

  function renderFrozenShopCellHtml(cmp, hasStock, compact) {
    if (!cmp) {
      return '<span class="text-slate-300">-</span>';
    }
    const numCls = cmp.needUpload
      ? 'font-extrabold text-[#B30E2A]'
      : (hasStock ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-500');
    const subLabel = compact ? `${cmp.threshold} 미만` : `기준 ${cmp.threshold} 미만`;
    return `
      <span class="${numCls}">${formatStockNum(cmp.webQty)}</span>
      <span class="block text-[10px] text-slate-400 font-medium">${subLabel}</span>
    `;
  }

  function renderFrozenStatusBadgeHtml(cmp, hasStock, compact) {
    const padCls = compact ? 'px-1.5 py-1 text-[10.5px]' : 'px-2.5 py-1 text-[11px]';
    if (cmp && cmp.needUpload) {
      return `<span class="inline-flex items-center justify-center ${padCls} rounded-lg font-extrabold bg-[#B30E2A] text-white shadow-xs">보충 필요</span>`;
    }
    if (hasStock) {
      if (!cmp) {
        return '<span class="text-[10.5px] font-semibold text-slate-400">보유 중</span>';
      }
      return `<span class="inline-flex items-center justify-center ${padCls} rounded-lg font-extrabold bg-emerald-600 text-white shadow-xs">충분</span>`;
    }
    return '<span class="text-[10.5px] text-slate-400">재고 없음</span>';
  }

  // 냉동한돈 품목명이 절대 잘리지 않도록 긴 괄호 설명은 바로 아래 줄에 작게 표시
  function renderHandonItemNameHtml(name, isShort) {
    const raw = String(name || '').trim();
    const m = raw.match(/^(.+?)\s*(\([^()]{3,}\))$/);
    if (m) {
      const subCls = isShort ? 'text-rose-500/80' : 'text-slate-400';
      return `<span class="block leading-snug break-keep">${esc(m[1])}</span><span class="block text-[10.5px] font-medium ${subCls} leading-tight mt-0.5 break-all">${esc(m[2])}</span>`;
    }
    return `<span class="block leading-snug break-keep">${esc(raw)}</span>`;
  }

  function renderHanwooHtml(editable, hwComp) {
    const data = invState.hanwoo;
    const byKey = (hwComp && hwComp.byKey) || {};
    const alerts = (hwComp && hwComp.alerts) || [];
    const filter = invState.hanwooFilter || 'all';
    const inputBaseCls = editable
      ? 'w-full px-1.5 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-[#B30E2A] focus:ring-2 focus:ring-[#B30E2A]/15 outline-none text-center text-xs sm:text-sm font-extrabold text-slate-900'
      : 'w-full px-1.5 py-1.5 rounded-lg bg-slate-50 text-center text-xs sm:text-sm font-bold text-slate-700';

    const matchFilter = function (hasStock, cmp) {
      if (filter === 'hasStock') return hasStock;
      if (filter === 'shortage') return !!(cmp && cmp.needUpload);
      return true;
    };

    const cutEntries = HANWOO_BYPRODUCT_CUT_ITEMS.map(function (name) {
      const row = data.cut[name] || { uncut: '', cut: '' };
      const cmp = byKey['cut:' + name];
      const hasStock = (parseStockQty(row.uncut) + parseStockQty(row.cut)) > 0;
      return { name: name, row: row, cmp: cmp, hasStock: hasStock };
    });

    const boxEntries = HANWOO_BYPRODUCT_BOX_ITEMS.map(function (name) {
      const val = data.box[name] || '';
      const cmp = byKey['box:' + name];
      const hasStock = parseStockQty(val) > 0;
      return { name: name, val: val, cmp: cmp, hasStock: hasStock };
    });

    const meatEntries = HANWOO_MEAT_ITEMS.map(function (name) {
      const row = data.meat[name] || {};
      const cmp = byKey['meat:' + name];
      const sumQty = HANWOO_GRADES.reduce(function (acc, g) { return acc + parseStockQty(row[g]); }, 0);
      return { name: name, row: row, cmp: cmp, hasStock: sumQty > 0 };
    });

    const allEntries = cutEntries.concat(boxEntries, meatEntries);
    const totalCount = allEntries.length;
    const hasStockCount = allEntries.filter(function (e) { return e.hasStock; }).length;

    const visCut = cutEntries.filter(function (e) { return matchFilter(e.hasStock, e.cmp); });
    const visBox = boxEntries.filter(function (e) { return matchFilter(e.hasStock, e.cmp); });
    const visMeat = meatEntries.filter(function (e) { return matchFilter(e.hasStock, e.cmp); });
    const visibleTotal = visCut.length + visBox.length + visMeat.length;

    // 표 1: 냉동부산물 (절단/비절단)
    const cutRows = visCut.map(function (e) {
      const isShort = !!(e.cmp && e.cmp.needUpload);
      const rowBg = isShort ? 'bg-rose-50/70' : 'bg-white hover:bg-slate-50';
      const nameCls = isShort ? 'font-extrabold text-[#B30E2A]' : (e.hasStock ? 'font-bold text-slate-900' : 'font-medium text-slate-500');
      return `
        <tr class="${rowBg} transition">
          <td class="py-2.5 pl-4 pr-2 text-xs sm:text-sm ${nameCls} whitespace-nowrap" title="${e.cmp ? '쇼핑몰: ' + esc(e.cmp.webName) : ''}">${esc(e.name)}</td>
          <td class="py-1.5 px-1.5" style="font-variant-numeric:tabular-nums;">
            ${editable
              ? `<input type="text" data-hw-group="cut" data-hw-item="${esc(e.name)}" data-hw-field="uncut" value="${esc(e.row.uncut)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${e.row.uncut ? 'text-center font-extrabold text-slate-900' : 'text-center text-slate-300'} text-xs sm:text-sm">${esc(e.row.uncut || '-')}</div>`}
          </td>
          <td class="py-1.5 px-1.5" style="font-variant-numeric:tabular-nums;">
            ${editable
              ? `<input type="text" data-hw-group="cut" data-hw-item="${esc(e.name)}" data-hw-field="cut" value="${esc(e.row.cut)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${e.row.cut ? 'text-center font-extrabold text-slate-900' : 'text-center text-slate-300'} text-xs sm:text-sm">${esc(e.row.cut || '-')}</div>`}
          </td>
          <td class="py-2 px-2 text-right whitespace-nowrap leading-tight text-xs sm:text-sm" style="font-variant-numeric:tabular-nums;">
            ${renderFrozenShopCellHtml(e.cmp, e.hasStock)}
          </td>
          <td class="py-2 pl-1.5 pr-3.5 text-center whitespace-nowrap">
            ${renderFrozenStatusBadgeHtml(e.cmp, e.hasStock)}
          </td>
        </tr>
      `;
    }).join('');

    // 표 2: 냉동부산물 (박스)
    const boxRows = visBox.map(function (e) {
      const isShort = !!(e.cmp && e.cmp.needUpload);
      const rowBg = isShort ? 'bg-rose-50/70' : 'bg-white hover:bg-slate-50';
      const nameCls = isShort ? 'font-extrabold text-[#B30E2A]' : (e.hasStock ? 'font-bold text-slate-900' : 'font-medium text-slate-500');
      return `
        <tr class="${rowBg} transition">
          <td class="py-2.5 pl-4 pr-2 text-xs sm:text-sm ${nameCls} truncate" title="${esc(e.name)}${e.cmp ? ' / 쇼핑몰: ' + esc(e.cmp.webName) : ''}">${esc(e.name)}</td>
          <td class="py-1.5 px-1.5" style="font-variant-numeric:tabular-nums;">
            ${editable
              ? `<input type="text" data-hw-group="box" data-hw-item="${esc(e.name)}" value="${esc(e.val)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${e.val ? 'text-center font-extrabold text-slate-900' : 'text-center text-slate-300'} text-xs sm:text-sm">${esc(e.val || '-')}</div>`}
          </td>
          <td class="py-2 px-2 text-right whitespace-nowrap leading-tight text-xs sm:text-sm" style="font-variant-numeric:tabular-nums;">
            ${renderFrozenShopCellHtml(e.cmp, e.hasStock)}
          </td>
          <td class="py-2 pl-1.5 pr-3.5 text-center whitespace-nowrap">
            ${renderFrozenStatusBadgeHtml(e.cmp, e.hasStock)}
          </td>
        </tr>
      `;
    }).join('');

    // 표 3: 냉동정육 (등급별)
    const meatRows = visMeat.map(function (e) {
      const isShort = !!(e.cmp && e.cmp.needUpload);
      const rowBg = isShort ? 'bg-rose-50/70' : 'bg-white hover:bg-slate-50';
      const stickyBg = isShort ? 'bg-rose-50' : 'bg-white';
      const nameCls = isShort ? 'font-extrabold text-[#B30E2A]' : (e.hasStock ? 'font-bold text-slate-900' : 'font-medium text-slate-500');
      const gradeCells = HANWOO_GRADES.map(function (g) {
        const val = e.row[g] || '';
        return `
          <td class="px-1.5 py-1.5 min-w-[54px]" style="font-variant-numeric:tabular-nums;">
            ${editable
              ? `<input type="text" data-hw-group="meat" data-hw-item="${esc(e.name)}" data-hw-field="${esc(g)}" value="${esc(val)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${val ? 'text-center font-extrabold text-slate-900' : 'text-center text-slate-300'} text-xs sm:text-sm">${esc(val || '-')}</div>`}
          </td>
        `;
      }).join('');

      return `
        <tr class="${rowBg} transition">
          <td class="py-2.5 pl-4 pr-2.5 text-xs sm:text-sm ${nameCls} ${stickyBg} whitespace-nowrap sticky left-0 z-10 border-r border-slate-100" title="${e.cmp ? '쇼핑몰: ' + esc(e.cmp.webName) : ''}">
            ${esc(e.name)}
          </td>
          ${gradeCells}
          <td class="py-2 px-2.5 text-right whitespace-nowrap leading-tight text-xs sm:text-sm border-l border-slate-100" style="font-variant-numeric:tabular-nums;">
            ${renderFrozenShopCellHtml(e.cmp, e.hasStock)}
          </td>
          <td class="py-2 pl-1.5 pr-4 text-center whitespace-nowrap">
            ${renderFrozenStatusBadgeHtml(e.cmp, e.hasStock)}
          </td>
        </tr>
      `;
    }).join('');

    const fBtnCls = function (key) {
      return filter === key
        ? 'px-3 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white cursor-pointer transition'
        : 'px-3 py-2 rounded-xl text-xs font-extrabold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer transition';
    };

    const tablesHtml = visibleTotal === 0
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm py-10 px-4 text-center">
          <p class="text-xs sm:text-sm font-bold text-slate-600">해당 조건의 품목이 없습니다.</p>
          <button type="button" data-hw-filter="all" class="mt-3 px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer transition">
            전체 품목 보기
          </button>
        </div>
      `
      : `
        ${(visCut.length > 0 || visBox.length > 0) ? `
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            ${visCut.length > 0 ? `
              <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
                  <h3 class="text-xs sm:text-sm font-extrabold">냉동부산물 · 절단/비절단</h3>
                  <span class="text-[11px] text-slate-300">${visCut.length}개 · 단위 두</span>
                </div>
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                        <th class="py-2 pl-4 pr-2 font-bold">품목</th>
                        <th class="py-2 px-1.5 font-bold text-center w-[62px]">비절단</th>
                        <th class="py-2 px-1.5 font-bold text-center w-[62px]">절단</th>
                        <th class="py-2 px-2 font-bold text-right w-[74px]">쇼핑몰</th>
                        <th class="py-2 pl-1.5 pr-3.5 font-bold text-center w-[72px]">상태</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">${cutRows}</tbody>
                  </table>
                </div>
              </section>
            ` : ''}

            ${visBox.length > 0 ? `
              <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
                  <h3 class="text-xs sm:text-sm font-extrabold">냉동부산물 · 박스</h3>
                  <span class="text-[11px] text-slate-300">${visBox.length}개 · 숫자/X 입력</span>
                </div>
                <table class="w-full text-left border-collapse table-fixed">
                  <thead>
                    <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                      <th class="py-2 pl-4 pr-2 font-bold">품목</th>
                      <th class="py-2 px-1.5 font-bold text-center w-[74px] sm:w-[82px]">보유 재고</th>
                      <th class="py-2 px-2 font-bold text-right w-[76px] sm:w-[84px]">쇼핑몰</th>
                      <th class="py-2 pl-1.5 pr-3.5 font-bold text-center w-[72px] sm:w-[80px]">상태</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">${boxRows}</tbody>
                </table>
              </section>
            ` : ''}
          </div>
        ` : ''}

        ${visMeat.length > 0 ? `
          <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
              <h3 class="text-xs sm:text-sm font-extrabold">냉동정육 · 등급별</h3>
              <span class="text-[11px] text-slate-300">${visMeat.length}개 · 좌우 스크롤 가능</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                    <th class="py-2 pl-4 pr-2.5 font-bold whitespace-nowrap sticky left-0 z-10 bg-slate-50 border-r border-slate-200">품목</th>
                    ${HANWOO_GRADES.map(function (g) {
                      return `<th class="py-2 px-1.5 font-bold text-center whitespace-nowrap">${esc(g)}</th>`;
                    }).join('')}
                    <th class="py-2 px-2.5 font-bold text-right whitespace-nowrap border-l border-slate-200">쇼핑몰</th>
                    <th class="py-2 pl-1.5 pr-4 font-bold text-center whitespace-nowrap">상태</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">${meatRows}</tbody>
              </table>
            </div>
          </section>
        ` : ''}
      `;

    return `
      ${renderShopSyncBanner(alerts, '냉동한우')}

      <!-- 상단 상태/저장 바 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
        <div class="min-w-0">
          <p class="text-xs font-bold text-slate-500">${esc(formatUpdatedText(data.updatedAt, data.updatedBy))}</p>
          ${invState.hanwooDirty ? '<p class="text-[11px] font-extrabold text-[#B30E2A] mt-0.5">● 변경된 내용이 있습니다. 저장 버튼을 눌러주세요.</p>' : ''}
        </div>
        ${editable ? `
          <button
            type="button"
            data-inv-save="hanwoo"
            class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] active:scale-[0.98] text-white text-xs font-extrabold shadow-sm cursor-pointer transition whitespace-nowrap"
          >
            한우 재고 저장
          </button>
        ` : ''}
      </div>

      <!-- 보기 필터 바 -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="inline-flex items-center gap-1.5 flex-wrap">
          <button type="button" data-hw-filter="all" class="${fBtnCls('all')}">전체 품목 (${totalCount})</button>
          <button type="button" data-hw-filter="hasStock" class="${fBtnCls('hasStock')}">재고 품목 (${hasStockCount})</button>
          <button type="button" data-hw-filter="shortage" class="${fBtnCls('shortage')}">보충 필요 품목 (${alerts.length})</button>
        </div>
        <span class="text-[11px] font-medium text-slate-400">* 보유 재고가 있고 쇼핑몰 수량이 15 미만일 때 보충 표시</span>
      </div>

      ${tablesHtml}
    `;
  }

  function moveHandonItemToIndex(sourceId, targetIndex) {
    const items = invState.handon.items || [];
    const fromIdx = items.findIndex(function (x) { return x.id === sourceId; });
    if (fromIdx === -1) return false;
    const clampedTarget = Math.max(0, Math.min(items.length - 1, targetIndex));
    if (fromIdx === clampedTarget) return false;
    const moved = items.splice(fromIdx, 1)[0];
    items.splice(clampedTarget, 0, moved);
    invState.handonDirty = true;
    return true;
  }

  function renderHandonHtml(editable, hdComp) {
    const data = invState.handon;
    const items = data.items || [];
    const byId = (hdComp && hdComp.byId) || {};
    const alerts = (hdComp && hdComp.alerts) || [];
    const isReorder = editable && invState.handonReorderMode;
    const filter = isReorder ? 'all' : (invState.handonFilter || 'all');
    const moveSourceItem = isReorder && invState.handonMoveSourceId
      ? items.find(function (x) { return x.id === invState.handonMoveSourceId; })
      : null;

    const hasStockCount = items.filter(function (it) { return getHandonTotalQty(it) > 0; }).length;
    const extStockCount = items.filter(function (it) { return getHandonExtQty(it) > 0; }).length;
    const activeChanges = getActiveHandonDailyChanges();
    const changedItems = items.filter(function (it) { return !!activeChanges[it.id]; });
    const filteredItems = items.filter(function (it) {
      const cmp = byId[it.id];
      const hasStock = getHandonTotalQty(it) > 0;
      const hasExt = getHandonExtQty(it) > 0;
      if (filter === 'changed') return !!activeChanges[it.id];
      if (filter === 'hasStock') return hasStock;
      if (filter === 'extStock') return hasExt;
      if (filter === 'shortage') return !!(cmp && cmp.needUpload);
      return true;
    });

    const fBtnCls = function (key) {
      if (key === 'changed') {
        if (filter === 'changed') {
          return 'px-3 py-2 rounded-xl text-xs font-extrabold bg-amber-500 text-white shadow-xs cursor-pointer transition';
        }
        return changedItems.length > 0
          ? 'px-3 py-2 rounded-xl text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 cursor-pointer transition'
          : 'px-3 py-2 rounded-xl text-xs font-extrabold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer transition';
      }
      if (key === 'extStock') {
        if (filter === 'extStock') {
          return 'px-3 py-2 rounded-xl text-xs font-extrabold bg-sky-600 text-white shadow-xs cursor-pointer transition';
        }
        return extStockCount > 0
          ? 'px-3 py-2 rounded-xl text-xs font-extrabold bg-sky-50 text-sky-800 border border-sky-300 hover:bg-sky-100 cursor-pointer transition'
          : 'px-3 py-2 rounded-xl text-xs font-extrabold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer transition';
      }
      return filter === key
        ? 'px-3 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white cursor-pointer transition'
        : 'px-3 py-2 rounded-xl text-xs font-extrabold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer transition';
    };

    const todayChangesBannerHtml = (!isReorder && changedItems.length > 0)
      ? `
        <section class="rounded-2xl border border-amber-300/80 bg-amber-50/70 shadow-sm px-4 py-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 flex-wrap min-w-0">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-extrabold">오늘 변경</span>
              <h3 class="text-xs sm:text-sm font-extrabold text-slate-900">오늘 수정된 품목 (${changedItems.length}건)</h3>
              <span class="text-[11px] font-medium text-slate-500">· 자정 지나면 자동 숨김</span>
            </div>
            <button
              type="button"
              data-hd-filter="${filter === 'changed' ? 'all' : 'changed'}"
              class="px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/70 text-amber-900 text-[11px] font-extrabold cursor-pointer transition whitespace-nowrap"
            >
              ${filter === 'changed' ? '전체 품목 보기' : '수정 품목만 보기'}
            </button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            ${changedItems.map(function (it) {
              const rec = activeChanges[it.id];
              const qtyChanged = rec.prevQty !== rec.newQty;
              const extChanged = rec.prevExtQty !== undefined && rec.prevExtQty !== rec.newExtQty;
              const prevLabel = rec.prevQty !== '' ? rec.prevQty : '0';
              const newLabel = rec.newQty !== '' ? rec.newQty : '0';
              const prevExtLabel = rec.prevExtQty ? rec.prevExtQty : '0';
              const newExtLabel = rec.newExtQty ? rec.newExtQty : '0';
              const metaParts = [];
              if (rec.changedAt) metaParts.push(formatHourMin(rec.changedAt));
              if (rec.changedBy) metaParts.push(rec.changedBy);
              const diffRows = [];
              if (qtyChanged || !extChanged) {
                diffRows.push(`
                  <div class="flex items-center justify-end gap-1.5" style="font-variant-numeric:tabular-nums;">
                    ${extChanged ? '<span class="px-1 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">회사</span>' : ''}
                    <span class="text-[11px] font-semibold text-slate-400 line-through">${esc(prevLabel)}</span>
                    <span class="text-[11px] text-slate-400">→</span>
                    <span class="text-xs sm:text-sm font-extrabold text-slate-900">${esc(newLabel)}</span>
                    ${formatHandonDiffBadge(rec.prevQty, rec.newQty, false)}
                  </div>
                `);
              }
              if (extChanged) {
                diffRows.push(`
                  <div class="flex items-center justify-end gap-1.5" style="font-variant-numeric:tabular-nums;">
                    <span class="px-1 py-0.5 rounded bg-sky-100 text-[10px] font-extrabold text-sky-700">외부</span>
                    <span class="text-[11px] font-semibold text-slate-400 line-through">${esc(prevExtLabel)}</span>
                    <span class="text-[11px] text-slate-400">→</span>
                    <span class="text-xs sm:text-sm font-extrabold text-sky-900">${esc(newExtLabel)}</span>
                    ${formatHandonDiffBadge(rec.prevExtQty, rec.newExtQty, false)}
                  </div>
                `);
              }
              return `
                <div class="rounded-xl border border-amber-200/80 bg-white px-3 py-2 flex items-center justify-between gap-2 shadow-2xs">
                  <div class="min-w-0">
                    <p class="text-xs font-extrabold text-slate-900 truncate" title="${esc(it.name)}">${esc(it.name)}</p>
                    ${metaParts.length > 0 ? `<p class="text-[10.5px] font-medium text-slate-400 mt-0.5">${esc(metaParts.join(' · '))}</p>` : ''}
                  </div>
                  <div class="flex flex-col items-end gap-1 shrink-0">
                    ${diffRows.join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `
      : '';

    const reorderGuideHtml = isReorder
      ? (moveSourceItem
          ? `
            <div class="rounded-xl bg-red-50 border border-[#B30E2A]/30 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
              <p class="text-xs font-extrabold text-[#B30E2A]">📌 [${esc(moveSourceItem.name)}] 이동할 위치의 <span class="underline">여기로</span> 버튼을 누르세요.</p>
              <button type="button" data-hd-cancel-pick="1" class="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-600 text-[11px] font-extrabold cursor-pointer">선택 취소</button>
            </div>
          `
          : `
            <div class="rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-2.5 text-[11.5px] font-bold text-amber-900 leading-relaxed">
              💡 <strong>PC:</strong> 품목을 마우스로 끌어다 놓기 · <strong>모바일/PC 공통:</strong> <span class="px-1.5 py-0.5 rounded bg-white border border-amber-300 text-slate-800">이동</span> 누른 뒤 원하는 위치의 <span class="px-1.5 py-0.5 rounded bg-amber-500 text-white">여기로</span> 터치 · 미세 조정은 <strong>▲▼</strong>
            </div>
          `)
      : '';

    let mainBodyHtml = '';
    if (isReorder) {
      const renderReorderRow = function (it, globalIdx) {
        const isSelectedSource = invState.handonMoveSourceId === it.id;
        const isWaitingTarget = !!moveSourceItem && !isSelectedSource;
        const rowCls = isSelectedSource
          ? 'bg-rose-50 ring-1 ring-inset ring-[#B30E2A]'
          : (isWaitingTarget
              ? 'bg-amber-50/50 hover:bg-amber-50 cursor-pointer'
              : 'bg-white hover:bg-slate-50 cursor-grab active:cursor-grabbing');

        return `
          <tr
            draggable="true"
            data-hd-row="${esc(it.id)}"
            data-hd-index="${globalIdx}"
            class="${rowCls} transition select-none"
          >
            <td class="py-2.5 pl-3.5 pr-1.5 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-slate-300 text-xs font-extrabold leading-none shrink-0" title="드래그하여 이동">⋮⋮</span>
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-md ${isSelectedSource ? 'bg-[#B30E2A] text-white' : 'bg-slate-100 text-slate-600'} text-[10px] font-extrabold shrink-0">${globalIdx + 1}</span>
                <span class="text-xs sm:text-sm font-bold ${isSelectedSource ? 'text-[#B30E2A]' : 'text-slate-900'} truncate" title="${esc(it.name)}">${esc(it.name)}</span>
                ${it.qty ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-500 shrink-0">${esc(it.qty)}</span>` : ''}
                ${getHandonExtQty(it) > 0 ? `<span class="px-1.5 py-0.5 rounded bg-sky-100 text-[10px] font-bold text-sky-700 shrink-0">외부 ${esc(it.extQty)}</span>` : ''}
              </div>
            </td>
            <td class="py-2 pl-1 pr-3 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1">
                ${isWaitingTarget
                  ? `<button type="button" data-hd-place-here="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold cursor-pointer transition whitespace-nowrap">여기로</button>`
                  : `<button type="button" data-hd-pick-move="${esc(it.id)}" class="px-2 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer transition whitespace-nowrap ${isSelectedSource ? 'bg-[#B30E2A] text-white border-[#B30E2A]' : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'}">${isSelectedSource ? '취소' : '이동'}</button>`}
                <button
                  type="button"
                  data-hd-step="-1"
                  data-hd-id="${esc(it.id)}"
                  ${globalIdx === 0 ? 'disabled' : ''}
                  class="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 text-[10px] font-extrabold cursor-pointer transition"
                  title="위로 한 칸"
                >▲</button>
                <button
                  type="button"
                  data-hd-step="1"
                  data-hd-id="${esc(it.id)}"
                  ${globalIdx === items.length - 1 ? 'disabled' : ''}
                  class="w-6 h-6 rounded-md border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 text-[10px] font-extrabold cursor-pointer transition"
                  title="아래로 한 칸"
                >▼</button>
              </div>
            </td>
          </tr>
        `;
      };

      const halfRe = Math.ceil(items.length / 2);
      const leftRe = items.slice(0, halfRe);
      const rightRe = items.slice(halfRe);

      const renderReorderCard = function (title, subItems, offset) {
        if (subItems.length === 0) return '';
        return `
          <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
              <h3 class="text-xs sm:text-sm font-extrabold">${esc(title)}</h3>
              <span class="text-[11px] text-amber-300 font-semibold">순서 편집 중</span>
            </div>
            <table class="w-full text-left border-collapse table-fixed">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                  <th class="py-2 pl-3.5 pr-1.5 font-bold">품목</th>
                  <th class="py-2 pl-1 pr-3 font-bold text-right w-[124px] sm:w-[134px]">순서 이동</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${subItems.map(function (it, idx) { return renderReorderRow(it, offset + idx); }).join('')}
              </tbody>
            </table>
          </section>
        `;
      };

      mainBodyHtml = `
        ${reorderGuideHtml}
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          ${renderReorderCard(rightRe.length > 0 ? '한돈 냉동 품목 ①' : '한돈 냉동 품목', leftRe, 0)}
          ${renderReorderCard('한돈 냉동 품목 ②', rightRe, halfRe)}
        </div>
      `;
    } else if (filteredItems.length === 0) {
      mainBodyHtml = `
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm py-10 px-4 text-center">
          <p class="text-xs sm:text-sm font-bold text-slate-600">해당 조건의 품목이 없습니다.</p>
          <button type="button" data-hd-filter="all" class="mt-3 px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer transition">
            전체 품목 보기
          </button>
        </div>
      `;
    } else {
      const renderHandonRow = function (it) {
        const cmp = byId[it.id];
        const rec = activeChanges[it.id];
        const hasCompany = parseStockQty(it.qty) > 0;
        const hasExt = getHandonExtQty(it) > 0;
        const hasStock = hasCompany || hasExt;
        const qtyChanged = !!(rec && rec.prevQty !== rec.newQty);
        const extChanged = !!(rec && rec.prevExtQty !== undefined && rec.prevExtQty !== rec.newExtQty);
        const isShort = !!(cmp && cmp.needUpload);
        const rowBg = isShort
          ? 'bg-rose-50/70'
          : (rec ? 'bg-amber-50/60 hover:bg-amber-50' : 'bg-white hover:bg-slate-50');
        const nameCls = isShort ? 'font-extrabold text-[#B30E2A]' : (hasStock ? 'font-bold text-slate-900' : 'font-medium text-slate-500');
        const inputBorderCls = qtyChanged ? 'border-amber-400' : 'border-slate-200';
        const extInputCls = extChanged
          ? 'border-amber-400 bg-white text-slate-900'
          : (hasExt ? 'border-sky-300 bg-sky-50/60 text-sky-900' : 'border-slate-200 bg-white text-slate-900');

        const stockCell = editable
          ? `<input type="text" inputmode="decimal" data-hd-qty="${esc(it.id)}" value="${esc(it.qty)}" placeholder="-" class="w-full px-1 py-1.5 rounded-lg border ${inputBorderCls} bg-white focus:border-[#B30E2A] focus:ring-2 focus:ring-[#B30E2A]/15 outline-none text-center text-xs sm:text-sm font-extrabold text-slate-900" />`
          : (hasCompany
              ? `<span class="font-extrabold text-slate-900">${esc(it.qty)}</span>`
              : `<span class="text-slate-300">${esc(it.qty || '-')}</span>`);

        const extCell = editable
          ? `<input type="text" inputmode="decimal" data-hd-ext-qty="${esc(it.id)}" value="${esc(it.extQty || '')}" placeholder="-" class="w-full px-1 py-1.5 rounded-lg border ${extInputCls} focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 outline-none text-center text-xs sm:text-sm font-extrabold" />`
          : (hasExt
              ? `<span class="font-extrabold text-sky-700">${esc(it.extQty)}</span>`
              : `<span class="text-slate-300">-</span>`);

        const prevQtyHint = qtyChanged
          ? `<div class="mt-0.5 flex items-center ${editable ? 'justify-center' : 'justify-end'} gap-0.5 text-[10px] leading-tight">
               <span class="text-slate-400 font-semibold">${esc(rec.prevQty !== '' ? rec.prevQty : '0')}</span>
               ${formatHandonDiffBadge(rec.prevQty, rec.newQty, true)}
             </div>`
          : '';

        const prevExtHint = extChanged
          ? `<div class="mt-0.5 flex items-center ${editable ? 'justify-center' : 'justify-end'} gap-0.5 text-[10px] leading-tight">
               <span class="text-slate-400 font-semibold">${esc(rec.prevExtQty !== '' ? rec.prevExtQty : '0')}</span>
               ${formatHandonDiffBadge(rec.prevExtQty, rec.newExtQty, true)}
             </div>`
          : '';

        return `
          <tr class="${rowBg} transition">
            <td class="py-2 pl-3 pr-1 text-xs sm:text-[13px] ${nameCls} whitespace-normal" title="${esc(it.name)}${cmp ? ' / 쇼핑몰: ' + esc(cmp.webName) : ''}">
              <div class="flex items-start gap-1 min-w-0">
                ${rec ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-1.5" title="오늘 변경됨"></span>' : ''}
                <div class="min-w-0 flex-1">${renderHandonItemNameHtml(it.name, isShort)}</div>
                ${editable ? `<button type="button" data-hd-delete="${esc(it.id)}" class="shrink-0 w-4 h-4 mt-0.5 rounded text-slate-300 hover:text-red-600 hover:bg-red-50 text-[10px] font-bold cursor-pointer transition" title="품목 삭제">✕</button>` : ''}
              </div>
            </td>
            <td class="py-1.5 px-1 ${editable ? '' : 'text-right'} whitespace-nowrap text-xs sm:text-sm" style="font-variant-numeric:tabular-nums;">
              ${stockCell}
              ${prevQtyHint}
            </td>
            <td class="py-1.5 px-1 ${editable ? '' : 'text-right'} whitespace-nowrap text-xs sm:text-sm" style="font-variant-numeric:tabular-nums;">
              ${extCell}
              ${prevExtHint}
            </td>
            <td class="py-2 px-1 text-right whitespace-nowrap leading-tight text-xs sm:text-sm" style="font-variant-numeric:tabular-nums;">
              ${renderFrozenShopCellHtml(cmp, hasStock, true)}
            </td>
            <td class="py-2 pl-1 pr-2.5 text-center whitespace-nowrap">
              ${renderFrozenStatusBadgeHtml(cmp, hasStock, true)}
            </td>
          </tr>
        `;
      };

      const half = Math.ceil(filteredItems.length / 2);
      const leftItems = filteredItems.slice(0, half);
      const rightItems = filteredItems.slice(half);

      const renderTableCard = function (title, subItems) {
        if (subItems.length === 0) return '';
        return `
          <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
              <h3 class="text-xs sm:text-sm font-extrabold">${esc(title)}</h3>
              <span class="text-[11px] text-slate-300">${subItems.length}개 품목</span>
            </div>
            <table class="w-full text-left border-collapse table-fixed">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                  <th class="py-2 pl-3 pr-1 font-bold">품목</th>
                  <th class="py-2 px-1 font-bold ${editable ? 'text-center' : 'text-right'} w-[50px] sm:w-[56px]">회사</th>
                  <th class="py-2 px-1 font-bold ${editable ? 'text-center' : 'text-right'} w-[50px] sm:w-[56px] text-sky-700">외부</th>
                  <th class="py-2 px-1 font-bold text-right w-[52px] sm:w-[58px]">쇼핑몰</th>
                  <th class="py-2 pl-1 pr-2.5 font-bold text-center w-[58px] sm:w-[62px]">상태</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${subItems.map(renderHandonRow).join('')}
              </tbody>
            </table>
          </section>
        `;
      };

      mainBodyHtml = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          ${renderTableCard(rightItems.length > 0 ? '한돈 냉동 품목 ①' : '한돈 냉동 품목', leftItems)}
          ${renderTableCard('한돈 냉동 품목 ②', rightItems)}
        </div>
        ${editable ? `
          <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3 flex items-center gap-2">
            <input
              id="handonNewItemInput"
              type="text"
              placeholder="새 한돈 품목명 입력..."
              class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold"
            />
            <button
              type="button"
              data-hd-add="1"
              class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap shrink-0"
            >
              + 품목 추가
            </button>
          </div>
        ` : ''}
      `;
    }

    return `
      ${renderShopSyncBanner(alerts, '냉동한돈')}

      <!-- 상단 상태/저장 바 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
        <div class="min-w-0">
          <p class="text-xs font-bold text-slate-500">${esc(formatUpdatedText(data.updatedAt, data.updatedBy))}</p>
          ${invState.handonDirty ? '<p class="text-[11px] font-extrabold text-[#B30E2A] mt-0.5">● 변경된 내용이 있습니다. 저장 버튼을 눌러주세요.</p>' : ''}
        </div>
        ${editable ? `
          <div class="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-hd-toggle-reorder="1"
              class="px-3.5 py-2 rounded-xl border text-xs font-extrabold cursor-pointer transition whitespace-nowrap ${isReorder ? 'bg-slate-900 text-white border-slate-900 shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}"
            >
              ${isReorder ? '✓ 순서 편집 닫기' : '↕️ 순서 변경'}
            </button>
            <button
              type="button"
              data-inv-save="handon"
              class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] active:scale-[0.98] text-white text-xs font-extrabold shadow-sm cursor-pointer transition whitespace-nowrap"
            >
              한돈 재고 저장
            </button>
          </div>
        ` : ''}
      </div>

      ${todayChangesBannerHtml}

      ${!isReorder ? `
        <!-- 보기 필터 바 -->
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="inline-flex items-center gap-1.5 flex-wrap">
            <button type="button" data-hd-filter="all" class="${fBtnCls('all')}">전체 품목 (${items.length})</button>
            <button type="button" data-hd-filter="changed" class="${fBtnCls('changed')}">수정 품목 (${changedItems.length})</button>
            <button type="button" data-hd-filter="hasStock" class="${fBtnCls('hasStock')}">재고 품목 (${hasStockCount})</button>
            <button type="button" data-hd-filter="extStock" class="${fBtnCls('extStock')}">외부창고 (${extStockCount})</button>
            <button type="button" data-hd-filter="shortage" class="${fBtnCls('shortage')}">보충 필요 품목 (${alerts.length})</button>
          </div>
          <span class="text-[11px] font-medium text-slate-400">* 회사+외부 합산 재고 기준 쇼핑몰 부족 시 보충 표시</span>
        </div>
      ` : ''}

      ${mainBodyHtml}
    `;
  }

  function formatChilledExcelTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}/${day} ${hh}:${mm}`;
  }

  function renderChilledRowHtml(item) {
    const isShort = item.needUpload;
    const hasStock = item.stock > 0;
    const rowClass = isShort ? 'bg-rose-50/90' : 'bg-white hover:bg-slate-50';
    const nameClass = isShort
      ? 'font-extrabold text-[#B30E2A]'
      : hasStock
        ? 'font-bold text-slate-900'
        : 'font-medium text-slate-500';

    const stockDisplay = hasStock
      ? `<span class="font-extrabold text-slate-900">${formatStockNum(item.stock)}</span><span class="text-[11px] font-normal text-slate-400 ml-0.5">박스</span>`
      : '<span class="text-slate-300">-</span>';

    const shopNumClass = isShort
      ? 'font-extrabold text-[#B30E2A]'
      : hasStock
        ? 'font-extrabold text-slate-900'
        : 'font-semibold text-slate-500';

    const shopValText = item.shop === null ? '-' : formatStockNum(item.shop);

    let badge = '';
    if (isShort) {
      badge = '<span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#B30E2A] text-white shadow-xs">보충 필요</span>';
    } else if (hasStock) {
      badge = '<span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-600 text-white shadow-xs">충분</span>';
    } else {
      badge = '<span class="text-[11px] text-slate-400">재고 없음</span>';
    }

    const aliasHtml = item.alias
      ? `<span class="ml-1 text-[11px] font-normal text-slate-400">${esc(item.alias)}</span>`
      : '';

    return `
      <tr class="${rowClass} transition">
        <td class="py-2.5 pl-4 pr-2 ${nameClass} truncate" title="${esc(item.name)}${item.shopName ? ' / 쇼핑몰: ' + esc(item.shopName) : ''}">
          ${esc(item.name)}${aliasHtml}
        </td>
        <td class="py-2.5 px-2 text-right whitespace-nowrap" style="font-variant-numeric:tabular-nums;">${stockDisplay}</td>
        <td class="py-2.5 px-2 text-right whitespace-nowrap leading-tight" style="font-variant-numeric:tabular-nums;">
          <span class="${shopNumClass}">${shopValText}</span>
          <span class="block text-[10px] text-slate-400 font-medium">기준 ${item.limit}↓</span>
        </td>
        <td class="py-2.5 pl-2 pr-4 text-center whitespace-nowrap">${badge}</td>
      </tr>
    `;
  }

  function renderChilledHandonHtml(chComp) {
    const stock = invState.shopStock;
    const loading = invState.shopStockLoading;
    const err = invState.shopStockError;
    const rows = (chComp && chComp.rows) || [];
    const alerts = (chComp && chComp.alerts) || [];
    const hasData = Boolean(chComp && chComp.hasData);
    const hasStockCount = rows.filter(function (r) { return r.stock > 0; }).length;
    const filter = invState.chilledFilter || 'all';

    let bannerBody = '';
    if (loading && !hasData) {
      bannerBody = '<p class="text-xs font-bold text-slate-500">냉장한돈 재고 데이터를 불러오는 중...</p>';
    } else if (err && !hasData) {
      bannerBody = `<p class="text-xs font-bold text-red-600">${esc(err)}</p>`;
    } else if (!hasData) {
      bannerBody = '<p class="text-xs font-bold text-slate-500">회사 PC 자동 연동 대기 중입니다. (5분마다 자동 업데이트)</p>';
    } else if (alerts.length > 0) {
      const chips = alerts.map(function (a) {
        return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-700 text-[11px] font-extrabold shadow-2xs"><span>${esc(a.name)}</span><span class="text-slate-500 font-bold">(보유 ${formatStockNum(a.stock)} · 쇼핑몰 ${formatStockNum(a.shop)} / ${a.limit} 이하)</span></span>`;
      }).join('');
      bannerBody = `
        <div class="rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
          <p class="text-xs font-extrabold text-[#B30E2A]">쇼핑몰 재고 보충 필요 · 냉장한돈 (${alerts.length}건 · 품목별 기준 이하)</p>
          <div class="flex flex-wrap gap-1.5">${chips}</div>
        </div>
      `;
    } else {
      bannerBody = `
        <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-extrabold text-emerald-800">
          보유 중인 냉장한돈 품목의 쇼핑몰 수량이 모두 기준을 초과해 충분합니다.
        </div>
      `;
    }

    const filtered = rows.filter(function (r) {
      if (filter === 'hasStock') return r.stock > 0;
      if (filter === 'shortage') return r.needUpload;
      return true;
    });
    const belly = filtered.filter(function (r) { return r.group === 'belly'; });
    const butcher = filtered.filter(function (r) { return r.group === 'butcher'; });

    const fBtnCls = function (key) {
      return filter === key
        ? 'px-3 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white cursor-pointer transition'
        : 'px-3 py-2 rounded-xl text-xs font-extrabold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 cursor-pointer transition';
    };

    const excelTimeLabel = chComp && chComp.excelMtime
      ? `엑셀 저장 ${formatChilledExcelTime(chComp.excelMtime)}`
      : '';

    const cardsHtml = filtered.length === 0
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm py-10 px-4 text-center">
          <p class="text-xs sm:text-sm font-bold text-slate-600">해당 조건의 품목이 없습니다.</p>
          <button type="button" data-chilled-filter="all" class="mt-3 px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer transition">
            전체 품목 보기
          </button>
        </div>
      `
      : `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          ${belly.length > 0 ? `
            <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
                <h3 class="text-xs sm:text-sm font-extrabold">삼겹 · 목심</h3>
                <span class="text-[11px] text-slate-300">${belly.length}개 품목</span>
              </div>
              <table class="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                    <th class="py-2 pl-4 pr-2 font-bold">품목</th>
                    <th class="py-2 px-2 font-bold text-right w-[74px] sm:w-[82px]">보유 재고</th>
                    <th class="py-2 px-2 font-bold text-right w-[78px] sm:w-[88px]">쇼핑몰</th>
                    <th class="py-2 pl-2 pr-4 font-bold text-center w-[74px] sm:w-[82px]">상태</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs sm:text-sm">
                  ${belly.map(renderChilledRowHtml).join('')}
                </tbody>
              </table>
            </section>
          ` : ''}

          ${butcher.length > 0 ? `
            <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div class="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
                <h3 class="text-xs sm:text-sm font-extrabold">정육 · 특수부위</h3>
                <span class="text-[11px] text-slate-300">${butcher.length}개 품목</span>
              </div>
              <table class="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr class="border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs text-slate-500">
                    <th class="py-2 pl-4 pr-2 font-bold">품목</th>
                    <th class="py-2 px-2 font-bold text-right w-[74px] sm:w-[82px]">보유 재고</th>
                    <th class="py-2 px-2 font-bold text-right w-[78px] sm:w-[88px]">쇼핑몰</th>
                    <th class="py-2 pl-2 pr-4 font-bold text-center w-[74px] sm:w-[82px]">상태</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs sm:text-sm">
                  ${butcher.map(renderChilledRowHtml).join('')}
                </tbody>
              </table>
            </section>
          ` : ''}
        </div>
      `;

    return `
      <!-- 쇼핑몰 실시간 재고 비교 카드 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-4 py-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <span class="text-xs font-extrabold text-slate-900">쇼핑몰 실시간 재고 비교</span>
            ${stock ? `<span class="text-[11px] font-semibold text-slate-400">${esc(formatClockOnly(stock.fetchedAt))} 자동 연동${excelTimeLabel ? ' · ' + esc(excelTimeLabel) : ''}</span>` : ''}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-inv-refresh-shop="1"
              ${loading ? 'disabled' : ''}
              class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-extrabold cursor-pointer transition disabled:opacity-50"
            >
              ${loading ? '조회 중...' : '새로고침'}
            </button>
          </div>
        </div>
        ${bannerBody}
      </div>

      <!-- 보기 필터 바 -->
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="inline-flex items-center gap-1.5 flex-wrap">
          <button type="button" data-chilled-filter="all" class="${fBtnCls('all')}">전체 품목 (${rows.length})</button>
          <button type="button" data-chilled-filter="hasStock" class="${fBtnCls('hasStock')}">재고 품목 (${hasStockCount})</button>
          <button type="button" data-chilled-filter="shortage" class="${fBtnCls('shortage')}">보충 필요 품목 (${alerts.length})</button>
        </div>
        <span class="text-[11px] font-medium text-slate-400">* 보유 재고가 있고 쇼핑몰 수량이 기준 이하일 때 보충 표시</span>
      </div>

      ${cardsHtml}
    `;
  }

  function render() {
    const container = document.getElementById('frozenTabPanel');
    if (!container) return;

    const b = getBridge();
    if (b && typeof b.canViewCategory === 'function' && !b.canViewCategory('frozen')) {
      container.innerHTML = '';
      return;
    }

    const editable = canEditFrozenInventory();
    const isHanwoo = invState.subTab === 'hanwoo';
    const isHandon = invState.subTab === 'handon';
    const isChilled = invState.subTab === 'chilled';
    const hwComp = evaluateHanwooComparison();
    const hdComp = evaluateHandonComparison();
    const chComp = evaluateChilledHandonComparison();
    const hwAlertCnt = hwComp.alerts.length;
    const hdAlertCnt = hdComp.alerts.length;
    const chAlertCnt = chComp.alerts.length;

    const headerHtml = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 flex items-center justify-between gap-2 flex-wrap">
        <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1 flex-wrap">
          <button
            type="button"
            data-inv-subtab="chilled"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isChilled ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
          >
            <span>냉장한돈</span>
            ${chAlertCnt > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isChilled ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${chAlertCnt}</span>` : ''}
          </button>
          <button
            type="button"
            data-inv-subtab="hanwoo"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isHanwoo ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
          >
            <span>냉동한우</span>
            ${hwAlertCnt > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isHanwoo ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${hwAlertCnt}</span>` : ''}
          </button>
          <button
            type="button"
            data-inv-subtab="handon"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isHandon ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
          >
            <span>냉동한돈</span>
            ${hdAlertCnt > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isHandon ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${hdAlertCnt}</span>` : ''}
          </button>
        </div>
      </div>
    `;

    const bodyHtml = isHanwoo
      ? renderHanwooHtml(editable, hwComp)
      : (isHandon ? renderHandonHtml(editable, hdComp) : renderChilledHandonHtml(chComp));

    container.innerHTML = headerHtml + bodyHtml;
  }

  function bindContainerEvents() {
    const container = document.getElementById('frozenTabPanel');
    if (!container || invState.listenersBound) return;
    invState.listenersBound = true;

    container.addEventListener('click', function (e) {
      if (e.target.closest('[data-inv-refresh-shop]')) {
        fetchShopStock(true);
        return;
      }

      const subBtn = e.target.closest('[data-inv-subtab]');
      if (subBtn) {
        invState.subTab = subBtn.dataset.invSubtab;
        invState.handonReorderMode = false;
        invState.handonMoveSourceId = null;
        render();
        return;
      }

      const chilledFilterBtn = e.target.closest('[data-chilled-filter]');
      if (chilledFilterBtn) {
        invState.chilledFilter = chilledFilterBtn.dataset.chilledFilter || 'all';
        render();
        return;
      }

      const hwFilterBtn = e.target.closest('[data-hw-filter]');
      if (hwFilterBtn) {
        invState.hanwooFilter = hwFilterBtn.dataset.hwFilter || 'all';
        render();
        return;
      }

      const hdFilterBtn = e.target.closest('[data-hd-filter]');
      if (hdFilterBtn) {
        invState.handonFilter = hdFilterBtn.dataset.hdFilter || 'all';
        render();
        return;
      }

      if (e.target.closest('[data-hd-toggle-reorder]')) {
        if (!canEditFrozenInventory()) return;
        invState.handonReorderMode = !invState.handonReorderMode;
        invState.handonMoveSourceId = null;
        invState.dragSourceId = null;
        render();
        return;
      }

      if (e.target.closest('[data-hd-cancel-pick]')) {
        invState.handonMoveSourceId = null;
        render();
        return;
      }

      const pickMoveBtn = e.target.closest('[data-hd-pick-move]');
      if (pickMoveBtn) {
        const id = pickMoveBtn.dataset.hdPickMove;
        invState.handonMoveSourceId = invState.handonMoveSourceId === id ? null : id;
        render();
        return;
      }

      const placeHereBtn = e.target.closest('[data-hd-place-here]');
      if (placeHereBtn && invState.handonMoveSourceId) {
        const targetId = placeHereBtn.dataset.hdPlaceHere;
        const targetIdx = invState.handon.items.findIndex(function (x) { return x.id === targetId; });
        if (targetIdx !== -1) {
          const moved = moveHandonItemToIndex(invState.handonMoveSourceId, targetIdx);
          invState.handonMoveSourceId = null;
          render();
          const b = getBridge();
          if (moved && b) b.showToast('품목 위치가 변경되었습니다. 완료 후 [한돈 재고 저장]을 눌러주세요.');
        }
        return;
      }

      const stepBtn = e.target.closest('[data-hd-step]');
      if (stepBtn && !stepBtn.disabled) {
        const id = stepBtn.dataset.hdId;
        const delta = Number(stepBtn.dataset.hdStep || 0);
        const curIdx = invState.handon.items.findIndex(function (x) { return x.id === id; });
        if (curIdx !== -1 && delta !== 0) {
          moveHandonItemToIndex(id, curIdx + delta);
          render();
        }
        return;
      }

      // 순서 편집 모드에서 '이동할 품목' 선택 후 카드 본체를 눌러도 즉시 이동
      if (invState.handonReorderMode && invState.handonMoveSourceId) {
        const rowEl = e.target.closest('[data-hd-row]');
        if (rowEl && !e.target.closest('button')) {
          const targetId = rowEl.dataset.hdRow;
          if (targetId && targetId !== invState.handonMoveSourceId) {
            const targetIdx = invState.handon.items.findIndex(function (x) { return x.id === targetId; });
            if (targetIdx !== -1) {
              const moved = moveHandonItemToIndex(invState.handonMoveSourceId, targetIdx);
              invState.handonMoveSourceId = null;
              render();
              const b = getBridge();
              if (moved && b) b.showToast('품목 위치가 변경되었습니다. 완료 후 [한돈 재고 저장]을 눌러주세요.');
            }
          }
          return;
        }
      }

      const saveBtn = e.target.closest('[data-inv-save]');
      if (saveBtn) {
        if (saveBtn.dataset.invSave === 'hanwoo') {
          saveHanwoo();
        } else {
          saveHandon();
        }
        return;
      }

      const addBtn = e.target.closest('[data-hd-add]');
      if (addBtn) {
        if (!canEditFrozenInventory()) return;
        const input = document.getElementById('handonNewItemInput');
        const name = input ? input.value.trim() : '';
        const b = getBridge();
        if (!name) {
          if (b) b.showToast('추가할 품목명을 입력해 주세요.');
          return;
        }
        invState.handon.items.push({
          id: 'hd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          name: name,
          qty: '',
          extQty: ''
        });
        invState.handonDirty = true;
        render();
        if (b) b.showToast(`'${name}' 품목이 추가되었습니다. 저장 버튼을 눌러 반영하세요.`);
        return;
      }

      const delBtn = e.target.closest('[data-hd-delete]');
      if (delBtn) {
        if (!canEditFrozenInventory()) return;
        const id = delBtn.dataset.hdDelete;
        const target = invState.handon.items.find(function (x) { return x.id === id; });
        if (!target) return;
        const b = getBridge();
        const doDelete = function () {
          invState.handon.items = invState.handon.items.filter(function (x) { return x.id !== id; });
          invState.handonDirty = true;
          render();
          if (b) b.showToast('품목이 삭제되었습니다. 저장 버튼을 눌러 반영하세요.');
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '품목 삭제',
            message: `'${target.name}' 품목을 목록에서 삭제하시겠습니까?`,
            okText: '삭제',
            cancelText: '취소',
            onConfirm: doDelete
          });
        } else {
          doDelete();
        }
      }
    });

    container.addEventListener('input', function (e) {
      const target = e.target;
      if (!target) return;

      // 한우 입력 변경
      if (target.dataset.hwGroup) {
        const group = target.dataset.hwGroup;
        const item = target.dataset.hwItem;
        const field = target.dataset.hwField;
        const val = target.value;

        if (group === 'cut') {
          if (!invState.hanwoo.cut[item]) invState.hanwoo.cut[item] = { uncut: '', cut: '' };
          invState.hanwoo.cut[item][field] = val;
        } else if (group === 'box') {
          invState.hanwoo.box[item] = val;
        } else if (group === 'meat') {
          if (!invState.hanwoo.meat[item]) invState.hanwoo.meat[item] = {};
          invState.hanwoo.meat[item][field] = val;
        }
        if (!invState.hanwooDirty) {
          invState.hanwooDirty = true;
        }
        return;
      }

      // 한돈 회사 수량 변경
      if (target.dataset.hdQty) {
        const id = target.dataset.hdQty;
        const found = invState.handon.items.find(function (x) { return x.id === id; });
        if (found) {
          found.qty = target.value;
          if (!invState.handonDirty) {
            invState.handonDirty = true;
          }
        }
        return;
      }

      // 한돈 외부창고 수량 변경 (숫자만 허용)
      if (target.dataset.hdExtQty) {
        const id = target.dataset.hdExtQty;
        const cleaned = String(target.value || '').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
        if (cleaned !== target.value) {
          target.value = cleaned;
        }
        const found = invState.handon.items.find(function (x) { return x.id === id; });
        if (found) {
          found.extQty = cleaned;
          if (!invState.handonDirty) {
            invState.handonDirty = true;
          }
        }
      }
    });

    container.addEventListener('keydown', function (e) {
      if (e.target && e.target.id === 'handonNewItemInput' && e.key === 'Enter') {
        e.preventDefault();
        const addBtn = container.querySelector('[data-hd-add]');
        if (addBtn) addBtn.click();
      }
    });

    // PC 드래그 앤 드롭 순서 변경
    container.addEventListener('dragstart', function (e) {
      if (!invState.handonReorderMode) return;
      const row = e.target.closest('[data-hd-row]');
      if (!row) return;
      invState.dragSourceId = row.dataset.hdRow;
      row.classList.add('opacity-45');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', invState.dragSourceId);
      }
    });

    container.addEventListener('dragover', function (e) {
      if (!invState.handonReorderMode || !invState.dragSourceId) return;
      const row = e.target.closest('[data-hd-row]');
      if (!row) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      container.querySelectorAll('[data-hd-row]').forEach(function (el) {
        el.classList.remove('ring-2', 'ring-[#B30E2A]');
      });
      if (row.dataset.hdRow !== invState.dragSourceId) {
        row.classList.add('ring-2', 'ring-[#B30E2A]');
      }
    });

    container.addEventListener('drop', function (e) {
      if (!invState.handonReorderMode || !invState.dragSourceId) return;
      const row = e.target.closest('[data-hd-row]');
      if (!row) return;
      e.preventDefault();
      const targetId = row.dataset.hdRow;
      const sourceId = invState.dragSourceId;
      invState.dragSourceId = null;
      if (sourceId && targetId && sourceId !== targetId) {
        const targetIdx = invState.handon.items.findIndex(function (x) { return x.id === targetId; });
        if (targetIdx !== -1) {
          const moved = moveHandonItemToIndex(sourceId, targetIdx);
          render();
          const b = getBridge();
          if (moved && b) b.showToast('순서가 변경되었습니다. 완료 후 [한돈 재고 저장]을 눌러주세요.');
        }
      }
    });

    container.addEventListener('dragend', function () {
      invState.dragSourceId = null;
      container.querySelectorAll('[data-hd-row]').forEach(function (el) {
        el.classList.remove('opacity-45', 'ring-2', 'ring-[#B30E2A]');
      });
    });
  }

  function init() {
    if (invState.initialized) return;
    invState.initialized = true;
    bindContainerEvents();
    initFirestoreSync();
    render();
  }

  window.MinsokInventory = {
    init: init,
    render: render
  };
})();
