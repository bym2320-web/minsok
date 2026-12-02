(function () {
  'use strict';

  const COLLECTION = 'frozenInventory';

  // 한우 기본 품목 구성
  const HANWOO_BYPRODUCT_CUT_ITEMS = [
    '사골', '잡뼈', '우족', '꼬리', '반골', '마구리'
  ];

  const HANWOO_BYPRODUCT_BOX_ITEMS = [
    '우지방', '4각머리(두)', '우설X머리', '택배머리', '골발머리', '알꼬리', '골발우설X'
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
        return { id: 'hd_' + (idx + 1), name: name, qty: '' };
      }),
      updatedAt: null,
      updatedBy: null
    };
  }

  const invState = {
    subTab: 'hanwoo', // 'hanwoo' | 'handon'
    hanwoo: createDefaultHanwooData(),
    handon: createDefaultHandonData(),
    hanwooDirty: false,
    handonDirty: false,
    handonReorderMode: false,
    handonMoveSourceId: null,
    dragSourceId: null,
    // 온라인 사이트(minsokmeat.com/shopin) 실시간 냉동재고 비교 상태 (Firebase 사용량 0건)
    shopStock: null, // { fetchedAt, hanwoo: [], handon: [] }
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
      '알꼬리': ['알꼬리(등급무관)', '알꼬리']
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

    // 삼겹살(냉동/진공) 3종 합산 그룹 계산 (기준: 55개 미만)
    const samgyeopWeb = findWebItem(webList, ['삼겹살(냉동/진공)']);
    const samgyeopItems = items.filter(function (it) { return isHandonSamgyeopGroupItem(it.name); });
    if (samgyeopWeb && samgyeopItems.length > 0) {
      const sumQ = samgyeopItems.reduce(function (acc, it) {
        return acc + parseStockQty(it.qty);
      }, 0);
      const threshold = HANDON_SAMGYEOP_THRESHOLD;
      const needUpload = sumQ > 0 && samgyeopWeb.qty < threshold;
      const groupNames = samgyeopItems.map(function (it) { return it.name; }).join(' + ');
      const info = {
        appQty: sumQ,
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
          webName: samgyeopWeb.name,
          webQty: samgyeopWeb.qty,
          threshold: threshold
        });
      }
    }

    // 뼈삼겹(냉동/미박/박피) 합산 그룹 계산: 박피 갈비삼겹(냉동) + 미박 갈비삼겹(냉동) (기준: 15개 미만)
    const boneSamgyeopWeb = findWebItem(webList, ['뼈삼겹(냉동/미박/박피)', '뼈삼겹']);
    const boneSamgyeopItems = items.filter(function (it) { return !byId[it.id] && isHandonBoneSamgyeopGroupItem(it.name); });
    if (boneSamgyeopWeb && boneSamgyeopItems.length > 0) {
      const sumQ = boneSamgyeopItems.reduce(function (acc, it) {
        return acc + parseStockQty(it.qty);
      }, 0);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = sumQ > 0 && boneSamgyeopWeb.qty < threshold;
      const groupNames = boneSamgyeopItems.map(function (it) { return it.name; }).join(' + ');
      const info = {
        appQty: sumQ,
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
          webName: boneSamgyeopWeb.name,
          webQty: boneSamgyeopWeb.qty,
          threshold: threshold
        });
      }
    }

    // 나머지 한돈 품목 1:1 매칭 (기준: 15개 미만)
    items.forEach(function (it) {
      if (byId[it.id]) return;
      const webItem = findWebItem(webList, [it.name]);
      if (!webItem) return;
      const appQty = parseStockQty(it.qty);
      const threshold = DEFAULT_LOW_STOCK_THRESHOLD;
      const needUpload = appQty > 0 && webItem.qty < threshold;
      byId[it.id] = {
        appQty: appQty,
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
          webName: webItem.name,
          webQty: webItem.qty,
          threshold: threshold
        });
      }
    });

    return { byId: byId, alerts: alerts };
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

  function fetchShopStock(force, silent) {
    if (invState.shopStockLoading) return;
    const now = Date.now();
    if (!force && invState.shopStock && (now - invState.shopStock.fetchedAt) < 30000) return;
    if (!force && (now - invState.shopStockLastTryAt) < 15000) return;

    invState.shopStockLoading = true;
    invState.shopStockError = '';
    invState.shopStockLastTryAt = now;
    if (!silent) {
      render();
    }

    fetch('/api/shop-stock?t=' + now, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (!json || !json.ok) {
          throw new Error((json && json.error) || '데이터 형식 오류');
        }
        invState.shopStock = {
          fetchedAt: json.fetchedAt || Date.now(),
          hanwoo: Array.isArray(json.hanwoo) ? json.hanwoo : [],
          handon: Array.isArray(json.handon) ? json.handon : []
        };
        invState.shopStockError = '';
      })
      .catch(function (err) {
        console.warn('온라인 재고 비교 조회 실패:', err);
        invState.shopStockError = '쇼핑몰 재고를 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요.';
      })
      .finally(function () {
        invState.shopStockLoading = false;
        // 사용자가 입력/수정 중일 때는 커서가 튕기지 않도록 화면 덮어쓰기 보류
        if (!silent || !isUserEditingFrozenPanel()) {
          render();
        }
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
          return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-700 text-[11px] font-extrabold shadow-2xs"><span>${esc(a.label)}</span><span class="text-slate-500 font-bold">(재고 ${formatStockNum(a.appQty)} · 쇼핑몰 ${formatStockNum(a.webQty)})</span></span>`;
        }).join('');
        bodyHtml = `
          <div class="rounded-xl bg-red-50 border border-red-200 p-3 space-y-2">
            <p class="text-xs font-extrabold text-[#B30E2A]">쇼핑몰 재고 보충 필요 · ${esc(kindLabel)} (${count}건 · 일반 15 미만 / 삼겹 55 미만)</p>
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
    if (!b || typeof b.getCurrentUser !== 'function') return false;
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
    return {
      items: remote.items.map(function (it, idx) {
        return {
          id: it.id || ('hd_' + Date.now() + '_' + idx),
          name: String(it.name || ''),
          qty: it.qty != null ? String(it.qty) : ''
        };
      }),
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
      render();
    }, function (err) {
      console.error('frozenInventory/handon onSnapshot 오류:', err);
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

    const payload = {
      items: invState.handon.items,
      updatedAt: Date.now(),
      updatedBy: user.name
    };

    db.collection(COLLECTION).doc('handon').set(payload)
      .then(function () {
        invState.handonDirty = false;
        invState.handonReorderMode = false;
        invState.handonMoveSourceId = null;
        invState.handon.updatedAt = payload.updatedAt;
        invState.handon.updatedBy = payload.updatedBy;
        render();
        b.showToast('한돈 냉동재고가 저장되었습니다.');
        notifyFrozenUpdated(b, user.name);
      })
      .catch(function (err) {
        console.error('한돈 재고 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다.');
      });
  }

  function renderHanwooHtml(editable, hwComp) {
    const data = invState.hanwoo;
    const byKey = (hwComp && hwComp.byKey) || {};
    const alerts = (hwComp && hwComp.alerts) || [];
    const inputBaseCls = editable
      ? 'w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-[#B30E2A] focus:ring-2 focus:ring-[#B30E2A]/15 outline-none text-center text-xs sm:text-sm font-bold text-slate-900'
      : 'w-full px-2 py-1.5 rounded-lg bg-slate-50 text-center text-xs sm:text-sm font-bold text-slate-800';

    // 표 1: 냉동부산물 (절단/비절단)
    const cutRows = HANWOO_BYPRODUCT_CUT_ITEMS.map(function (name) {
      const row = data.cut[name] || { uncut: '', cut: '' };
      const cmp = byKey['cut:' + name];
      const rowBg = cmp && cmp.needUpload ? 'bg-red-50/60' : '';
      return `
        <tr class="border-t border-slate-100 ${rowBg}">
          <td class="px-3 py-2 text-xs sm:text-sm font-extrabold text-slate-800 ${cmp && cmp.needUpload ? 'bg-red-50' : 'bg-slate-50/70'} whitespace-nowrap">
            <div class="flex flex-col gap-1 items-start">
              <span>${esc(name)}</span>
              ${renderInlineWebBadge(cmp)}
            </div>
          </td>
          <td class="px-2 py-1.5">
            ${editable
              ? `<input type="text" data-hw-group="cut" data-hw-item="${esc(name)}" data-hw-field="uncut" value="${esc(row.uncut)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${inputBaseCls}">${esc(row.uncut || '-')}</div>`}
          </td>
          <td class="px-2 py-1.5">
            ${editable
              ? `<input type="text" data-hw-group="cut" data-hw-item="${esc(name)}" data-hw-field="cut" value="${esc(row.cut)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${inputBaseCls}">${esc(row.cut || '-')}</div>`}
          </td>
        </tr>
      `;
    }).join('');

    // 표 2: 냉동부산물 (박스)
    const boxRows = HANWOO_BYPRODUCT_BOX_ITEMS.map(function (name) {
      const val = data.box[name] || '';
      const cmp = byKey['box:' + name];
      const rowBg = cmp && cmp.needUpload ? 'bg-red-50/60' : '';
      return `
        <tr class="border-t border-slate-100 ${rowBg}">
          <td class="px-3 py-2 text-xs sm:text-sm font-extrabold text-slate-800 ${cmp && cmp.needUpload ? 'bg-red-50' : 'bg-slate-50/70'} whitespace-nowrap">
            <div class="flex flex-col gap-1 items-start">
              <span>${esc(name)}</span>
              ${renderInlineWebBadge(cmp)}
            </div>
          </td>
          <td class="px-2 py-1.5">
            ${editable
              ? `<input type="text" data-hw-group="box" data-hw-item="${esc(name)}" value="${esc(val)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${inputBaseCls}">${esc(val || '-')}</div>`}
          </td>
        </tr>
      `;
    }).join('');

    // 표 3: 냉동정육 (등급별)
    const meatRows = HANWOO_MEAT_ITEMS.map(function (name) {
      const row = data.meat[name] || {};
      const cmp = byKey['meat:' + name];
      const rowBg = cmp && cmp.needUpload ? 'bg-red-50/60' : '';
      const gradeCells = HANWOO_GRADES.map(function (g) {
        const val = row[g] || '';
        return `
          <td class="px-1.5 py-1.5 min-w-[58px]">
            ${editable
              ? `<input type="text" data-hw-group="meat" data-hw-item="${esc(name)}" data-hw-field="${esc(g)}" value="${esc(val)}" placeholder="-" class="${inputBaseCls}" />`
              : `<div class="${inputBaseCls}">${esc(val || '-')}</div>`}
          </td>
        `;
      }).join('');

      return `
        <tr class="border-t border-slate-100 ${rowBg}">
          <td class="px-2.5 py-2 text-xs sm:text-sm font-extrabold text-slate-800 ${cmp && cmp.needUpload ? 'bg-red-50' : 'bg-slate-50/70'} whitespace-nowrap sticky left-0 z-10 border-r border-slate-100">
            <div class="flex flex-col gap-1 items-start">
              <span>${esc(name)}</span>
              ${renderInlineWebBadge(cmp)}
            </div>
          </td>
          ${gradeCells}
        </tr>
      `;
    }).join('');

    return `
      ${renderShopSyncBanner(alerts, '한우')}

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

      <!-- 표 1 & 표 2 (PC 2단 / 모바일 1단) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div class="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
            <h3 class="text-xs sm:text-sm font-extrabold">냉동부산물 (절단/비절단)</h3>
            <span class="text-[11px] font-semibold text-slate-300">단위: 두</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse">
              <thead>
                <tr class="bg-slate-100 text-slate-700 text-xs font-extrabold">
                  <th class="px-3 py-2 text-left w-[36%]">품명</th>
                  <th class="px-2 py-2 text-center w-[32%]">비절단(두)</th>
                  <th class="px-2 py-2 text-center w-[32%]">절단(두)</th>
                </tr>
              </thead>
              <tbody>${cutRows}</tbody>
            </table>
          </div>
        </section>

        <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div class="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
            <h3 class="text-xs sm:text-sm font-extrabold">냉동부산물 (박스)</h3>
            <span class="text-[11px] font-semibold text-slate-300">숫자 / X 자유 입력</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse">
              <thead>
                <tr class="bg-slate-100 text-slate-700 text-xs font-extrabold">
                  <th class="px-3 py-2 text-left w-[52%]">품명</th>
                  <th class="px-2 py-2 text-center w-[48%]">박스(두)</th>
                </tr>
              </thead>
              <tbody>${boxRows}</tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- 표 3: 냉동정육 (등급별) -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div class="px-4 py-2.5 bg-[#B30E2A] text-white flex items-center justify-between">
          <h3 class="text-xs sm:text-sm font-extrabold">냉동정육 (등급별)</h3>
          <span class="text-[11px] font-semibold text-white/85">좌우 스크롤 가능</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs font-extrabold">
                <th class="px-2.5 py-2 text-left whitespace-nowrap sticky left-0 z-10 bg-slate-100 border-r border-slate-200">품명</th>
                ${HANWOO_GRADES.map(function (g) {
                  return `<th class="px-2 py-2 text-center whitespace-nowrap">(${esc(g)})</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>${meatRows}</tbody>
          </table>
        </div>
      </section>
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
    const moveSourceItem = isReorder && invState.handonMoveSourceId
      ? items.find(function (x) { return x.id === invState.handonMoveSourceId; })
      : null;

    const cardsHtml = items.map(function (it, idx) {
      if (isReorder) {
        const isSelectedSource = invState.handonMoveSourceId === it.id;
        const isWaitingTarget = !!moveSourceItem && !isSelectedSource;
        const cardCls = isSelectedSource
          ? 'bg-red-50 border-2 border-[#B30E2A] shadow-sm'
          : (isWaitingTarget
              ? 'bg-amber-50/50 hover:bg-amber-50 border border-dashed border-amber-400 cursor-pointer'
              : 'bg-slate-50/80 hover:bg-white border border-slate-200/90 cursor-grab active:cursor-grabbing');

        return `
          <div
            draggable="true"
            data-hd-row="${esc(it.id)}"
            data-hd-index="${idx}"
            class="flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl transition select-none ${cardCls}"
          >
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <span class="text-slate-400 text-sm font-extrabold leading-none shrink-0" title="드래그하여 이동">⋮⋮</span>
              <span class="inline-flex items-center justify-center w-5 h-5 rounded-md ${isSelectedSource ? 'bg-[#B30E2A] text-white' : 'bg-slate-200 text-slate-700'} text-[10px] font-extrabold shrink-0">${idx + 1}</span>
              <span class="text-xs sm:text-sm font-extrabold text-slate-800 break-keep leading-snug truncate">${esc(it.name)}</span>
              ${it.qty ? `<span class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] font-extrabold text-slate-500 shrink-0">${esc(it.qty)}</span>` : ''}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              ${isWaitingTarget
                ? `<button type="button" data-hd-place-here="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold cursor-pointer transition whitespace-nowrap">여기로</button>`
                : `<button type="button" data-hd-pick-move="${esc(it.id)}" class="px-2 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer transition whitespace-nowrap ${isSelectedSource ? 'bg-[#B30E2A] text-white border-[#B30E2A]' : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'}">${isSelectedSource ? '취소' : '이동'}</button>`}
              <button
                type="button"
                data-hd-step="-1"
                data-hd-id="${esc(it.id)}"
                ${idx === 0 ? 'disabled' : ''}
                class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 text-xs font-extrabold cursor-pointer transition"
                title="위로 한 칸"
              >▲</button>
              <button
                type="button"
                data-hd-step="1"
                data-hd-id="${esc(it.id)}"
                ${idx === items.length - 1 ? 'disabled' : ''}
                class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 text-xs font-extrabold cursor-pointer transition"
                title="아래로 한 칸"
              >▼</button>
            </div>
          </div>
        `;
      }

      const cmp = byId[it.id];
      const needCls = cmp && cmp.needUpload
        ? 'bg-red-50/80 border-red-300 ring-1 ring-red-200'
        : 'bg-slate-50/80 border-slate-200/80';

      return `
        <div class="flex items-center justify-between gap-2 p-3 rounded-xl border ${needCls}">
          <div class="flex flex-col gap-1 min-w-0 flex-1 items-start">
            <span class="text-xs sm:text-sm font-extrabold text-slate-800 break-keep leading-snug">${esc(it.name)}</span>
            ${renderInlineWebBadge(cmp)}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${editable
              ? `<input type="text" data-hd-qty="${esc(it.id)}" value="${esc(it.qty)}" placeholder="수량" class="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-[#B30E2A] focus:ring-2 focus:ring-[#B30E2A]/15 outline-none text-center text-xs sm:text-sm font-extrabold text-slate-900" />`
              : `<span class="inline-flex items-center justify-center min-w-[56px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-extrabold ${it.qty ? 'text-[#B30E2A]' : 'text-slate-400'}">${esc(it.qty || '-')}</span>`}
            ${editable
              ? `<button type="button" data-hd-delete="${esc(it.id)}" class="w-7 h-7 rounded-lg bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-400 hover:text-red-600 text-xs font-bold cursor-pointer transition" title="품목 삭제">✕</button>`
              : ''}
          </div>
        </div>
      `;
    }).join('');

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

    return `
      ${renderShopSyncBanner(alerts, '한돈')}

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

      <!-- 한돈 품목 리스트 -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 sm:p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-slate-900">한돈 냉동 품목 (${items.length}개)</h3>
          <span class="text-[11px] font-semibold text-slate-400">${isReorder ? '순서 편집 중' : '실시간 동기화'}</span>
        </div>

        ${reorderGuideHtml}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${cardsHtml || '<p class="col-span-full py-8 text-center text-xs font-bold text-slate-400">등록된 품목이 없습니다.</p>'}
        </div>

        ${editable && !isReorder ? `
          <div class="pt-3 border-t border-slate-100 flex items-center gap-2">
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
      </section>
    `;
  }

  function render() {
    const container = document.getElementById('frozenTabPanel');
    if (!container) return;

    // 냉동재고 탭이 실제로 화면에 보일 때 실시간 온라인 재고 자동 조회 (30초 캐시 · Firebase 0건)
    if (!container.classList.contains('hidden') && !isUserEditingFrozenPanel()) {
      fetchShopStock(false, !!invState.shopStock);
    }

    const editable = canEditFrozenInventory();
    const isHanwoo = invState.subTab === 'hanwoo';
    const hwComp = evaluateHanwooComparison();
    const hdComp = evaluateHandonComparison();
    const hwAlertCnt = hwComp.alerts.length;
    const hdAlertCnt = hdComp.alerts.length;

    const headerHtml = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 flex items-center justify-between gap-2 flex-wrap">
        <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
          <button
            type="button"
            data-inv-subtab="hanwoo"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isHanwoo ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
          >
            <span>🐄 한우</span>
            ${hwAlertCnt > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isHanwoo ? 'bg-white text-[#B30E2A]' : 'bg-red-600 text-white'}">${hwAlertCnt}</span>` : ''}
          </button>
          <button
            type="button"
            data-inv-subtab="handon"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${!isHanwoo ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
          >
            <span>🐷 한돈</span>
            ${hdAlertCnt > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${!isHanwoo ? 'bg-white text-[#B30E2A]' : 'bg-red-600 text-white'}">${hdAlertCnt}</span>` : ''}
          </button>
        </div>

        <span class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${editable ? 'bg-sky-50 text-sky-800 border-sky-200' : 'bg-slate-50 text-slate-500 border-slate-200'}">
          ${editable ? '✏️ 수정 가능 (관리자 · 냉동)' : '👀 열람 전용'}
        </span>
      </div>
    `;

    container.innerHTML = headerHtml + (isHanwoo ? renderHanwooHtml(editable, hwComp) : renderHandonHtml(editable, hdComp));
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
          qty: ''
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

      // 한돈 수량 변경
      if (target.dataset.hdQty) {
        const id = target.dataset.hdQty;
        const found = invState.handon.items.find(function (x) { return x.id === id; });
        if (found) {
          found.qty = target.value;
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
    // 앱 시작 시 미리 쇼핑몰 실시간 재고를 한 번 자동 연동해 두고,
    // 냉동재고 탭을 보고 있는 동안(입력·수정 중 아닐 때만) 60초마다 자동으로 최신화 (Firebase 0건)
    fetchShopStock(false, true);
    setInterval(function () {
      if (typeof document !== 'undefined' && document.hidden) return;
      const panel = document.getElementById('frozenTabPanel');
      if (!panel || panel.classList.contains('hidden')) return;
      if (isUserEditingFrozenPanel()) return;
      fetchShopStock(true, true);
    }, 60000);
    render();
  }

  window.MinsokInventory = {
    init: init,
    render: render
  };
})();
