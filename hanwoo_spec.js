(function () {
  'use strict';

  const COLLECTION = 'hanwooSpecs';
  const GRADING_COLLECTION = 'hanwooGradingSheets';

  const FIXED_CUTS = [
    '안심', '등심', '채끝', '양지', '설도', '앞다리', '사태',
    '우둔', '목심', '스지/도가니', '차돌', '반골꼬리', '잡뼈', '갈비', '기타스팩'
  ];

  const GRADES = ['1++(9)', '1++(8)', '1++(7)', '1+', '1등급', '2등급', '기타'];

  // 당일 소머리 스펙 5개 고정 옵션
  const HEAD_SPEC_TYPES = ['4각', '4각 우설X', '골발', '골발 우설X', '택배'];

  const HEAD_GROUPS = [
    {
      key: 'chinhanwoo',
      title: '친한우',
      subtitle: '자체 작업분',
      badgeCls: 'bg-[#B30E2A]/10 text-[#B30E2A] border-[#B30E2A]/20',
      borderCls: 'border-t-[3px] border-t-[#B30E2A]'
    },
    {
      key: 'purchase',
      title: '한우매입',
      subtitle: '타부서 매입 · 재고입고',
      badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
      borderCls: 'border-t-[3px] border-t-blue-600'
    }
  ];

  function getTodayKey() {
    const b = window.MinsokBridge;
    if (b && typeof b.getDateKey === 'function') return b.getDateKey();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const parts = String(dateKey || getTodayKey()).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, (parts[2] || 1) + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseQtyDu(qtyStr) {
    const m = String(qtyStr == null ? '' : qtyStr).match(/([0-9]+(?:\.[0-9]+)?)/);
    if (!m) return 1;
    const n = parseFloat(m[1]);
    return isNaN(n) ? 1 : n;
  }

  function formatDu(num) {
    const rounded = Math.round(Math.max(0, num) * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded}두`;
  }

  function createDefaultSpecs() {
    const specs = {};
    FIXED_CUTS.forEach(function (cut) {
      specs[cut] = '정상';
    });
    return specs;
  }

  function createDefaultHeadSpecs() {
    return {
      chinhanwoo: [],
      purchase: []
    };
  }

  function normalizeHeadSpecs(raw) {
    const base = createDefaultHeadSpecs();
    if (!raw || typeof raw !== 'object') return base;
    if (Array.isArray(raw.chinhanwoo)) base.chinhanwoo = raw.chinhanwoo;
    if (Array.isArray(raw.purchase)) base.purchase = raw.purchase;
    return base;
  }

  function parseGrades(gradeStr) {
    if (Array.isArray(gradeStr)) {
      return gradeStr.map(function (g) { return String(g || '').trim(); }).filter(Boolean);
    }
    return String(gradeStr || '')
      .split(/\s*[/,]\s*/)
      .map(function (g) { return g.trim(); })
      .filter(Boolean);
  }

  function formatGrades(gradeList) {
    const uniq = [];
    parseGrades(gradeList).forEach(function (g) {
      if (uniq.indexOf(g) === -1) uniq.push(g);
    });
    uniq.sort(function (a, b) {
      const ia = GRADES.indexOf(a);
      const ib = GRADES.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
    return uniq.join(' / ');
  }

  function renderGradeBadgesHtml(gradeStr) {
    const list = parseGrades(gradeStr);
    if (list.length === 0) {
      return '<span class="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-extrabold">기타</span>';
    }
    return list.map(function (g) {
      return `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[10px] font-extrabold">${esc(g)}</span>`;
    }).join('');
  }

  function createEmptyOrderItem() {
    return {
      id: 'itm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      grade: '',
      partName: '',
      qty: '1두',
      note: '',
      done: false
    };
  }

  const hsState = {
    selectedDate: getTodayKey(),
    subTab: 'grade', // 'grade' (맨앞) | 'spec' | 'head' | 'order'
    specs: createDefaultSpecs(),
    headSpecs: createDefaultHeadSpecs(),
    orders: [],
    gradingSheets: [], // [{ id, dateKey, title, dataUrl, origSize, compSize, authorName, createdAt }]
    gradingMemo: '',
    gradingMemoDraft: '',
    uploadingGrade: false,
    gradeFormOpen: false,
    gradeMemoOpen: false,
    rolloverOrderId: null,
    rolloverPacked: {}, // { itemId: number }
    updatedAt: null,
    updatedBy: null,

    // 가공 스펙 편집 상태
    editingCut: null,
    editingCutText: '',

    // 소머리 스펙 입력 폼 상태
    headForm: {
      chinhanwoo: { type: '4각', qty: '', note: '' },
      purchase: { type: '4각', qty: '', note: '' }
    },

    // 발주 입력 폼 상태
    orderFormOpen: false,
    editingOrderId: null,
    formVendor: '',
    formItems: [createEmptyOrderItem()],
    openCommentIds: new Set(),
    highlightOrderId: null,

    unsubscribe: null,
    unsubscribeGrading: null,
    subscribedDateKey: null,
    initialized: false,
    listenersBound: false
  };

  // 전체 화면 이미지 확대 뷰어 상태
  const viewerState = {
    scale: 1,
    tx: 0,
    ty: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    lastTap: 0
  };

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

  function hasViewAccess() {
    const b = getBridge();
    if (!b) return false;
    if (typeof b.canViewCategory === 'function') return b.canViewCategory('spec');
    if (typeof b.getCurrentUser !== 'function') return false;
    return !!b.getCurrentUser();
  }

  function isAdminUser() {
    const b = getBridge();
    if (!b || typeof b.getCurrentUser !== 'function') return false;
    const u = b.getCurrentUser();
    return !!(u && u.isAdmin === true);
  }

  function canEditSpec() {
    const b = getBridge();
    if (!b) return false;
    if (typeof b.canEditCategory === 'function') return b.canEditCategory('spec');
    return isAdminUser();
  }

  function formatDateKo(dateKey) {
    const parts = String(dateKey).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    const wk = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return `${parts[1]}/${parts[2]}(${wk})`;
  }

  function formatTimeHm(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatUpdated(ts, by) {
    if (!ts) return '저장 기록 없음';
    return `최종 수정 ${formatTimeHm(ts)}${by ? ` (${by})` : ''}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }

  function isSpecialSpec(val) {
    const t = String(val || '').trim();
    return t !== '' && t !== '정상';
  }

  function sumHeadQty(list) {
    return (list || []).reduce(function (acc, item) {
      const num = parseFloat(String(item && item.qty != null ? item.qty : '').replace(/[^0-9.]/g, ''));
      return acc + (isNaN(num) ? 0 : num);
    }, 0);
  }

  function formatNumberClean(n) {
    if (Number.isInteger(n)) return String(n);
    return String(Math.round(n * 10) / 10);
  }

  // 이미지 자동 압축 (가로 최대 1200px, JPEG 0.72 -> 약 150~250KB)
  function compressImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('파일을 읽을 수 없습니다.')); };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () { reject(new Error('이미지 형식이 올바르지 않습니다.')); };
        img.onload = function () {
          const maxW = 1200;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxW) {
            h = Math.round(h * (maxW / w));
            w = maxW;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          let quality = 0.72;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          // Firestore 1MB 제한 여유 확보 (약 450KB 이하로 유지)
          if (dataUrl.length > 600000) {
            quality = 0.58;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          const compSize = Math.round((dataUrl.length * 3) / 4);
          resolve({
            dataUrl: dataUrl,
            origSize: file.size || compSize,
            compSize: compSize
          });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function subscribeDateDoc(dateKey) {
    hsState.subscribedDateKey = dateKey;
    if (typeof hsState.unsubscribe === 'function') {
      hsState.unsubscribe();
      hsState.unsubscribe = null;
    }
    if (typeof hsState.unsubscribeGrading === 'function') {
      hsState.unsubscribeGrading();
      hsState.unsubscribeGrading = null;
    }
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;

    // 1. 가공 스펙 / 소머리 스펙 / 발주 실시간 동기화
    hsState.unsubscribe = db.collection(COLLECTION).doc(dateKey).onSnapshot(function (doc) {
      if (doc.exists) {
        const data = doc.data() || {};
        const mergedSpecs = createDefaultSpecs();
        if (data.specs) {
          FIXED_CUTS.forEach(function (cut) {
            if (data.specs[cut] != null && String(data.specs[cut]).trim() !== '') {
              mergedSpecs[cut] = String(data.specs[cut]);
            }
          });
        }
        hsState.specs = mergedSpecs;
        hsState.headSpecs = normalizeHeadSpecs(data.headSpecs);
        hsState.orders = Array.isArray(data.orders) ? data.orders : [];
        hsState.gradingMemo = typeof data.gradingMemo === 'string' ? data.gradingMemo : '';
        hsState.gradingMemoDraft = hsState.gradingMemo;
        hsState.updatedAt = data.updatedAt || null;
        hsState.updatedBy = data.updatedBy || null;
      } else {
        hsState.specs = createDefaultSpecs();
        hsState.headSpecs = createDefaultHeadSpecs();
        hsState.orders = [];
        hsState.gradingMemo = '';
        hsState.gradingMemoDraft = '';
        hsState.updatedAt = null;
        hsState.updatedBy = null;
      }
      render();
      if (hsState.highlightOrderId) {
        const oid = hsState.highlightOrderId;
        hsState.highlightOrderId = null;
        scrollToOrderCard(oid);
      }
    }, function (err) {
      console.error('hanwooSpecs onSnapshot 오류:', err);
    });

    // 2. 등급판정서 이미지 실시간 동기화 (1장당 1문서로 저장해 1MB 제한 방지)
    hsState.unsubscribeGrading = db.collection(GRADING_COLLECTION)
      .where('dateKey', '==', dateKey)
      .onSnapshot(function (snapshot) {
        const list = [];
        snapshot.forEach(function (doc) {
          const d = doc.data();
          if (d && d.id && d.dataUrl) list.push(d);
        });
        list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        hsState.gradingSheets = list;
        render();
      }, function (err) {
        console.error('hanwooGradingSheets onSnapshot 오류:', err);
      });
  }

  function saveDoc(nextSpecs, nextHeadSpecs, nextOrders, toastMsg, pushTitle, pushBody, requireAdmin, pushSubTab) {
    const b = getBridge();
    if (!b || !hasViewAccess()) return;
    if (!canEditSpec()) {
      b.showToast('한우스펙&발주 열람 전용 권한입니다.');
      return;
    }
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user) return;

    const payload = {
      dateKey: hsState.selectedDate,
      specs: nextSpecs,
      headSpecs: normalizeHeadSpecs(nextHeadSpecs),
      orders: nextOrders,
      gradingMemo: hsState.gradingMemo || '',
      updatedAt: Date.now(),
      updatedBy: user.name
    };

    const resolvedSubTab = pushSubTab || hsState.subTab || 'grade';

    db.collection(COLLECTION).doc(hsState.selectedDate).set(payload)
      .then(function () {
        if (toastMsg) b.showToast(toastMsg);
        if (pushTitle && typeof b.sendFcmPushForHanwooSpec === 'function') {
          b.sendFcmPushForHanwooSpec(pushTitle, pushBody, user.name, {
            subTab: resolvedSubTab,
            dateKey: hsState.selectedDate
          });
        }
      })
      .catch(function (err) {
        console.error('hanwooSpecs 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다.');
      });
  }

  function handleGradingFileUpload(files) {
    const b = getBridge();
    if (!b || !canEditSpec()) {
      if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
      return;
    }
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user || !files || files.length === 0) return;

    const fileArr = Array.from(files).slice(0, 5);
    hsState.uploadingGrade = true;
    render();

    const baseCount = hsState.gradingSheets.length;
    const batchTs = Date.now();
    const tasks = fileArr.map(function (file, idx) {
      return compressImageFile(file).then(function (res) {
        const now = batchTs + idx;
        const id = 'grd_' + now + '_' + Math.random().toString(36).slice(2, 6);
        const title = `${formatDateKo(hsState.selectedDate)} 등급판정서 #${baseCount + idx + 1}`;
        const docData = {
          id: id,
          dateKey: hsState.selectedDate,
          title: title,
          dataUrl: res.dataUrl,
          origSize: res.origSize,
          compSize: res.compSize,
          authorName: user.name,
          createdAt: now
        };
        return db.collection(GRADING_COLLECTION).doc(id).set(docData).then(function () {
          return res;
        });
      });
    });

    Promise.all(tasks)
      .then(function (results) {
        hsState.uploadingGrade = false;
        hsState.gradeFormOpen = false;
        const first = results[0];
        if (results.length === 1 && first) {
          b.showToast(`등급판정서 등록 완료 (${formatBytes(first.origSize)} → ${formatBytes(first.compSize)})`);
        } else {
          b.showToast(`등급판정서 ${results.length}장 자동 압축 등록 완료!`);
        }
        if (typeof b.sendFcmPushForHanwooSpec === 'function') {
          b.sendFcmPushForHanwooSpec(
            '[등급판정서] 등록',
            `${formatDateKo(hsState.selectedDate)} 등급판정서 ${results.length}장이 등록되었습니다.`,
            user.name,
            { subTab: 'grade', dateKey: hsState.selectedDate }
          );
        }
        render();
      })
      .catch(function (err) {
        console.error('등급판정서 업로드 오류:', err);
        hsState.uploadingGrade = false;
        b.showToast('이미지 압축/저장 중 오류가 발생했습니다.');
        render();
      });
  }

  // =========================================================
  // 전체 화면 이미지 확대 뷰어 모달
  // =========================================================
  function ensureZoomModal() {
    let modal = document.getElementById('hsGradeZoomModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'hsGradeZoomModal';
    modal.className = 'hidden fixed inset-0 z-[80] bg-slate-950/95 flex flex-col select-none';
    modal.innerHTML = `
      <div class="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div class="min-w-0">
          <p id="hsZoomTitle" class="text-xs sm:text-sm font-extrabold text-white truncate">등급판정서</p>
          <p class="text-[10.5px] font-medium text-slate-400">더블 탭 또는 버튼으로 확대 · 드래그로 이동</p>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="hsZoomOutBtn" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-extrabold cursor-pointer">−</button>
          <span id="hsZoomPct" class="text-xs font-extrabold text-slate-200 min-w-[42px] text-center">100%</span>
          <button type="button" id="hsZoomInBtn" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-extrabold cursor-pointer">+</button>
          <button type="button" id="hsZoomResetBtn" class="px-2.5 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer">원본</button>
          <button type="button" id="hsZoomCloseBtn" class="w-8 h-8 rounded-lg bg-[#B30E2A] hover:bg-[#960B22] text-white text-sm font-extrabold cursor-pointer">✕</button>
        </div>
      </div>
      <div id="hsZoomStage" class="flex-1 overflow-hidden flex items-center justify-center touch-none cursor-grab active:cursor-grabbing p-2">
        <img id="hsZoomImg" src="" alt="등급판정서 확대" class="max-w-full max-h-full object-contain transition-transform duration-75" draggable="false" />
      </div>
    `;
    document.body.appendChild(modal);

    const img = modal.querySelector('#hsZoomImg');
    const stage = modal.querySelector('#hsZoomStage');
    const pct = modal.querySelector('#hsZoomPct');

    function applyTransform() {
      img.style.transform = `translate(${viewerState.tx}px, ${viewerState.ty}px) scale(${viewerState.scale})`;
      pct.textContent = `${Math.round(viewerState.scale * 100)}%`;
    }

    function setScale(next) {
      viewerState.scale = Math.max(1, Math.min(4, next));
      if (viewerState.scale === 1) {
        viewerState.tx = 0;
        viewerState.ty = 0;
      }
      applyTransform();
    }

    modal.querySelector('#hsZoomInBtn').addEventListener('click', function () { setScale(viewerState.scale + 0.5); });
    modal.querySelector('#hsZoomOutBtn').addEventListener('click', function () { setScale(viewerState.scale - 0.5); });
    modal.querySelector('#hsZoomResetBtn').addEventListener('click', function () { setScale(1); });
    modal.querySelector('#hsZoomCloseBtn').addEventListener('click', function () {
      modal.classList.add('hidden');
    });

    stage.addEventListener('pointerdown', function (e) {
      const now = Date.now();
      if (now - viewerState.lastTap < 280) {
        setScale(viewerState.scale > 1.2 ? 1 : 2.2);
        viewerState.lastTap = 0;
        return;
      }
      viewerState.lastTap = now;
      if (viewerState.scale <= 1) return;
      viewerState.dragging = true;
      viewerState.startX = e.clientX - viewerState.tx;
      viewerState.startY = e.clientY - viewerState.ty;
      if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener('pointermove', function (e) {
      if (!viewerState.dragging) return;
      viewerState.tx = e.clientX - viewerState.startX;
      viewerState.ty = e.clientY - viewerState.startY;
      applyTransform();
    });

    stage.addEventListener('pointerup', function () { viewerState.dragging = false; });
    stage.addEventListener('pointercancel', function () { viewerState.dragging = false; });

    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      setScale(viewerState.scale + (e.deltaY < 0 ? 0.35 : -0.35));
    }, { passive: false });

    modal._openWith = function (title, src) {
      modal.querySelector('#hsZoomTitle').textContent = title || '등급판정서';
      img.src = src;
      viewerState.scale = 1;
      viewerState.tx = 0;
      viewerState.ty = 0;
      applyTransform();
      modal.classList.remove('hidden');
    };

    return modal;
  }

  function openGradeZoom(sheet) {
    if (!sheet || !sheet.dataUrl) return;
    const modal = ensureZoomModal();
    modal._openWith(sheet.title, sheet.dataUrl);
  }

  function copyText(text, successMsg) {
    const b = getBridge();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (b) b.showToast(successMsg);
      }).catch(function () {
        if (b) b.showToast('복사에 실패했습니다.');
      });
    }
  }

  function buildSpecCopyText() {
    const lines = [`[${formatDateKo(hsState.selectedDate)} 한우 당일 가공 스펙]`, ''];
    const specials = [];
    const normals = [];
    FIXED_CUTS.forEach(function (cut) {
      const val = (hsState.specs[cut] || '정상').trim();
      if (isSpecialSpec(val)) {
        specials.push(`★ ${cut}: ${val}`);
      } else {
        normals.push(cut);
      }
    });

    if (specials.length > 0) {
      lines.push('■ 특이사항');
      specials.forEach(function (s) { lines.push(s); });
      lines.push('');
    }
    if (normals.length > 0) {
      lines.push(`■ 정상 (${normals.length}개 부위)`);
      lines.push(normals.join(', '));
    }
    return lines.join('\n');
  }

  function formatHeadGroupSummaryLine(groupTitle, items) {
    const list = items || [];
    if (list.length === 0) return null;
    const total = sumHeadQty(list);
    const detail = list.map(function (it) {
      const qtyStr = String(it.qty || '').trim();
      const noteStr = it.note && it.note.trim() ? `(${it.note.trim()})` : '';
      return `${it.type} ${qtyStr}${noteStr}`.trim();
    }).join(' / ');
    return `${groupTitle} ${formatNumberClean(total)}두 - ${detail}`;
  }

  function buildHeadSpecCopyText() {
    const lines = [`[${formatDateKo(hsState.selectedDate)} 당일 소머리 스펙]`, ''];
    const line1 = formatHeadGroupSummaryLine('친한우', hsState.headSpecs.chinhanwoo);
    const line2 = formatHeadGroupSummaryLine('한우매입', hsState.headSpecs.purchase);

    if (!line1 && !line2) {
      lines.push('등록된 소머리 스펙이 없습니다.');
      return lines.join('\n');
    }
    if (line1) lines.push(line1);
    if (line2) lines.push(line2);

    const grandTotal = sumHeadQty(hsState.headSpecs.chinhanwoo) + sumHeadQty(hsState.headSpecs.purchase);
    lines.push('');
    lines.push(`※ 합계: 총 ${formatNumberClean(grandTotal)}두`);
    return lines.join('\n');
  }

  function buildOrderCopyText() {
    const lines = [`[${formatDateKo(hsState.selectedDate)} 한우 당일 생산분 발주]`, ''];
    if (!hsState.orders || hsState.orders.length === 0) {
      lines.push('등록된 발주 내역이 없습니다.');
      return lines.join('\n');
    }
    hsState.orders.forEach(function (ord) {
      lines.push(`■ ${ord.vendor}`);
      (ord.items || []).forEach(function (it) {
        const check = it.done ? '[완료] ' : '- ';
        const parts = [it.grade, it.partName, it.qty].filter(Boolean).join(' ');
        const noteStr = it.note ? ` (${it.note})` : '';
        lines.push(`  ${check}${parts}${noteStr}`);
      });
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  // =========================================================
  // 탭 1 (맨앞): [📄 등급판정서] (자동 압축 업로드 · 확대 뷰어 · 15일 자동 삭제)
  // =========================================================
  function renderGradeTabHtml() {
    const sheets = hsState.gradingSheets || [];
    const canAdmin = canEditSpec();

    const showUploadBox = canAdmin && (hsState.gradeFormOpen || hsState.uploadingGrade);
    const uploadCardHtml = `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 sm:p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs sm:text-sm font-extrabold text-slate-900">${esc(formatDateKo(hsState.selectedDate))} 등급판정서</span>
            <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10.5px] font-extrabold">${sheets.length}장</span>
          </div>
          <div class="flex items-center gap-1.5">
            ${!canAdmin ? '' : `
              <button
                type="button"
                data-hs-toggle-grade-form="1"
                class="px-3.5 py-1.5 rounded-xl ${showUploadBox ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'ms-brand-btn bg-[#B30E2A] hover:bg-[#960B22] text-white shadow-xs'} text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
              >
                ${showUploadBox ? '접기 ▲' : '+ 등급판정서 등록'}
              </button>
            `}
          </div>
        </div>

        ${showUploadBox ? `
          <label class="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl border-2 border-dashed border-[#B30E2A]/35 bg-red-50/30 hover:bg-red-50/60 text-[#B30E2A] text-xs sm:text-sm font-extrabold cursor-pointer transition">
            <span>${hsState.uploadingGrade ? '⏳ 자동 압축 및 저장 중...' : '📷 등급판정서 사진 선택 (자동 압축 · 여러 장 가능)'}</span>
            <input
              id="hsGradeFileInput"
              type="file"
              accept="image/*"
              multiple
              ${hsState.uploadingGrade ? 'disabled' : ''}
              class="hidden"
            />
          </label>
          <p class="text-[11px] font-medium text-slate-400">
            ※ 사진을 선택하면 글자·형광펜이 또렷하게 보이도록 자동 압축(약 200KB)되어 저장됩니다.
          </p>
        ` : ''}
      </section>
    `;

    const listHtml = sheets.length === 0
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 py-12 px-4 text-center space-y-1">
          <p class="text-sm font-bold text-slate-400">${esc(formatDateKo(hsState.selectedDate))}에 등록된 등급판정서가 없습니다.</p>
          <p class="text-xs font-medium text-slate-400">${canAdmin ? '위 버튼으로 단톡에서 받은 등급판정서 사진을 올려주세요.' : '관리자가 등급판정서를 등록하면 이곳에 표시됩니다.'}</p>
        </div>
      `
      : sheets.map(function (sh, idx) {
          const sizeInfo = (sh.origSize && sh.compSize)
            ? `${formatBytes(sh.origSize)} → ${formatBytes(sh.compSize)}`
            : (sh.compSize ? formatBytes(sh.compSize) : '');
          const latestBadge = (sheets.length > 1 && idx === 0)
            ? '<span class="px-1.5 py-0.5 rounded bg-[#B30E2A] text-white text-[10px] font-extrabold shrink-0">최신</span>'
            : '';
          return `
            <article class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
              <div class="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${latestBadge}
                    <h3 class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${esc(sh.title || '등급판정서')}</h3>
                    ${sizeInfo ? `<span class="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">${esc(sizeInfo)}</span>` : ''}
                  </div>
                  <p class="text-[11px] font-semibold text-slate-400 mt-0.5">${esc(sh.authorName || '')} · ${esc(formatTimeHm(sh.createdAt))}</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-hs-zoom-grade="${esc(sh.id)}"
                    class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold cursor-pointer transition"
                  >🔍 확대</button>
                  ${canAdmin ? `
                    <button
                      type="button"
                      data-hs-del-grade="${esc(sh.id)}"
                      class="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-extrabold cursor-pointer transition"
                    >삭제</button>
                  ` : ''}
                </div>
              </div>
              <div data-hs-zoom-grade="${esc(sh.id)}" class="bg-slate-50 p-2 cursor-zoom-in">
                <img
                  src="${sh.dataUrl}"
                  alt="${esc(sh.title || '등급판정서')}"
                  class="w-full max-h-[540px] object-contain rounded-xl border border-slate-200/80 bg-white mx-auto"
                />
              </div>
            </article>
          `;
        }).join('');

    const showMemoEditor = canAdmin && hsState.gradeMemoOpen;
    const memoCardHtml = `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 sm:p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-xs sm:text-sm font-extrabold text-slate-900">📝 등급판정서 비고 (추가 가공 내역)</span>
          <div class="flex items-center gap-1.5">
            ${hsState.gradingMemo ? `<button type="button" data-hs-copy-grade-memo="1" class="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-900 text-[11px] font-extrabold cursor-pointer">복사</button>` : ''}
            ${canAdmin ? (showMemoEditor ? `
              <button type="button" data-hs-save-grade-memo="1" class="px-3 py-1 rounded-lg bg-[#B30E2A] hover:bg-[#960B22] text-white text-[11px] font-extrabold cursor-pointer">비고 저장</button>
              <button type="button" data-hs-toggle-grade-memo="1" class="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-extrabold cursor-pointer">접기 ▲</button>
            ` : `
              <button type="button" data-hs-toggle-grade-memo="1" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[11px] font-extrabold cursor-pointer">${hsState.gradingMemo ? '비고 수정' : '+ 비고 작성'}</button>
            `) : ''}
          </div>
        </div>
        ${showMemoEditor ? `
          <textarea
            id="hsGradeMemoInput"
            rows="4"
            placeholder="예시)&#10;금일 가공&#10;- 경매: 42,50&#10;- 금천: 38,39,40"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs sm:text-sm font-medium leading-relaxed resize-y"
          >${esc(hsState.gradingMemoDraft)}</textarea>
        ` : (hsState.gradingMemo
          ? `<pre class="text-xs sm:text-sm font-semibold text-slate-800 whitespace-pre-wrap break-words font-sans leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-100">${esc(hsState.gradingMemo)}</pre>`
          : ''
        )}
      </section>
    `;

    return uploadCardHtml + memoCardHtml + `<div class="space-y-3">${listHtml}</div>`;
  }

  // =========================================================
  // 탭 2: [당일 가공 스펙] (15개 고정 부위)
  // =========================================================
  function renderSpecTabHtml() {
    const canAdmin = canEditSpec();
    const specialCount = FIXED_CUTS.filter(function (c) { return isSpecialSpec(hsState.specs[c]); }).length;

    const cardsHtml = FIXED_CUTS.map(function (cut) {
      const val = (hsState.specs[cut] || '정상').trim();
      const special = isSpecialSpec(val);
      const isEditing = canAdmin && hsState.editingCut === cut;

      if (isEditing) {
        return `
          <div class="col-span-full rounded-2xl border-2 border-[#B30E2A] bg-red-50/30 p-3.5 space-y-2.5 shadow-sm">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-extrabold text-[#B30E2A]">✏️ ${esc(cut)} 스펙 수정</span>
              <div class="flex items-center gap-1.5">
                <button type="button" data-hs-set-normal="${esc(cut)}" class="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-extrabold cursor-pointer">정상으로</button>
                <button type="button" data-hs-cancel-cut="1" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer">취소</button>
              </div>
            </div>
            <textarea
              id="hsCutEditInput"
              rows="2"
              placeholder="특이사항 입력 (예: 30,39,40번 아랫등심 소분 / 1++ 아롱상박 외 냉동)"
              class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-[#B30E2A] outline-none text-sm font-semibold resize-none"
            >${esc(hsState.editingCutText)}</textarea>
            <div class="flex justify-end">
              <button
                type="button"
                data-hs-save-cut="${esc(cut)}"
                class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] text-white text-xs font-extrabold cursor-pointer shadow-xs transition"
              >
                저장 및 알림 발송
              </button>
            </div>
          </div>
        `;
      }

      if (special) {
        if (canAdmin) {
          return `
            <button
              type="button"
              data-hs-edit-cut="${esc(cut)}"
              class="text-left rounded-2xl border-2 border-[#B30E2A] border-l-[6px] bg-red-50/90 hover:bg-red-100/70 p-3.5 space-y-1.5 shadow-sm ring-1 ring-red-200/80 transition cursor-pointer"
            >
              <div class="flex items-center justify-between gap-1.5">
                <span class="text-sm sm:text-[15px] font-extrabold text-slate-900">${esc(cut)}</span>
                <span class="px-2.5 py-0.5 rounded-md bg-[#B30E2A] text-white text-[10.5px] font-extrabold shadow-xs shrink-0">특이사항</span>
              </div>
              <p class="text-[13px] font-extrabold text-[#960B22] whitespace-pre-wrap break-words leading-snug">${esc(val)}</p>
            </button>
          `;
        }
        return `
          <div class="text-left rounded-2xl border-2 border-[#B30E2A] border-l-[6px] bg-red-50/90 p-3.5 space-y-1.5 shadow-sm ring-1 ring-red-200/80">
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-sm sm:text-[15px] font-extrabold text-slate-900">${esc(cut)}</span>
              <span class="px-2.5 py-0.5 rounded-md bg-[#B30E2A] text-white text-[10.5px] font-extrabold shadow-xs shrink-0">특이사항</span>
            </div>
            <p class="text-[13px] font-extrabold text-[#960B22] whitespace-pre-wrap break-words leading-snug">${esc(val)}</p>
          </div>
        `;
      }

      if (canAdmin) {
        return `
          <button
            type="button"
            data-hs-edit-cut="${esc(cut)}"
            class="text-left rounded-2xl border border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/60 p-3 space-y-1 transition cursor-pointer"
          >
            <div class="flex items-center justify-between gap-1.5">
              <span class="text-sm font-bold text-slate-700">${esc(cut)}</span>
              <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10.5px] font-bold shrink-0">정상</span>
            </div>
            <p class="text-[11px] font-medium text-slate-400">눌러서 입력</p>
          </button>
        `;
      }
      return `
        <div class="text-left rounded-2xl border border-slate-200/80 bg-white/80 p-3 space-y-1">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-sm font-bold text-slate-700">${esc(cut)}</span>
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10.5px] font-bold shrink-0">정상</span>
          </div>
          <p class="text-[11px] font-medium text-slate-400">특이사항 없음</p>
        </div>
      `;
    }).join('');

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-extrabold text-slate-800">${FIXED_CUTS.length}개 부위</span>
          <span class="px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${specialCount > 0 ? 'bg-[#B30E2A] text-white shadow-xs' : 'bg-slate-100 text-slate-500'}">
            특이사항 ${specialCount}건
          </span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            data-hs-copy-spec="1"
            class="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition whitespace-nowrap"
          >
            카톡 복사
          </button>
          ${canAdmin ? `
            <button
              type="button"
              data-hs-reset-all="1"
              class="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer transition whitespace-nowrap"
            >
              전체 정상
            </button>
          ` : ''}
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        ${cardsHtml}
      </div>
    `;
  }

  // =========================================================
  // 탭 3: [당일 소머리 스펙] (친한우 / 한우매입 분리 + 5개 빠른 버튼)
  // =========================================================
  function renderHeadTabHtml() {
    const canAdmin = canEditSpec();
    const chinTotal = sumHeadQty(hsState.headSpecs.chinhanwoo);
    const purTotal = sumHeadQty(hsState.headSpecs.purchase);
    const grandTotal = chinTotal + purTotal;

    const toolbarHtml = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="text-xs font-extrabold text-slate-800">소머리 합계</span>
          <span class="px-2.5 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-extrabold tabular-nums">총 ${formatNumberClean(grandTotal)}두</span>
          <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold tabular-nums">친한우 ${formatNumberClean(chinTotal)}두</span>
          <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold tabular-nums">매입 ${formatNumberClean(purTotal)}두</span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            data-hs-copy-head="1"
            class="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition whitespace-nowrap"
          >
            카톡 복사
          </button>
          ${canAdmin ? `
            <button
              type="button"
              data-hs-reset-head="1"
              class="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer transition whitespace-nowrap"
            >
              초기화
            </button>
          ` : ''}
        </div>
      </div>
    `;

    const groupCardsHtml = HEAD_GROUPS.map(function (grp) {
      const items = hsState.headSpecs[grp.key] || [];
      const groupTotal = sumHeadQty(items);
      const form = hsState.headForm[grp.key] || { type: '4각', qty: '', note: '' };

      const typeBtnsHtml = HEAD_SPEC_TYPES.map(function (t) {
        const active = form.type === t;
        return `
          <button
            type="button"
            data-hs-head-type="${esc(t)}"
            data-hs-head-group="${esc(grp.key)}"
            class="px-2.5 py-1.5 rounded-lg border text-xs font-extrabold cursor-pointer transition ${active ? 'bg-[#B30E2A] text-white border-[#B30E2A] shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}"
          >${esc(t)}</button>
        `;
      }).join('');

      const itemsHtml = items.length === 0
        ? `<div class="rounded-xl bg-slate-50/80 border border-dashed border-slate-200 py-5 px-3 text-center text-xs font-bold text-slate-400">등록된 ${esc(grp.title)} 소머리 스펙이 없습니다.</div>`
        : items.map(function (it) {
            return `
              <div class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                  <span class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold shrink-0">${esc(it.type)}</span>
                  <span class="text-sm sm:text-base font-extrabold text-slate-900">${esc(it.qty)}두</span>
                  ${it.note ? `<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-600 break-words">${esc(it.note)}</span>` : ''}
                </div>
                ${canAdmin ? `
                  <button
                    type="button"
                    data-hs-del-head="${esc(it.id)}"
                    data-hs-head-group="${esc(grp.key)}"
                    class="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-extrabold cursor-pointer shrink-0 transition"
                  >삭제</button>
                ` : ''}
              </div>
            `;
          }).join('');

      return `
        <section class="bg-white rounded-2xl border border-slate-200/90 ${grp.borderCls} shadow-sm p-4 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <h3 class="text-base font-extrabold text-slate-900">${esc(grp.title)}</h3>
              <span class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${grp.badgeCls}">${esc(grp.subtitle)}</span>
            </div>
            <span class="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-900 text-xs font-extrabold">
              총 ${formatNumberClean(groupTotal)}두
            </span>
          </div>

          <div class="space-y-1.5">${itemsHtml}</div>

          ${canAdmin ? `
            <div class="pt-3 border-t border-slate-100 space-y-2.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${typeBtnsHtml}
              </div>
              <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <div class="flex items-center w-[110px] shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-[#B30E2A] overflow-hidden">
                  <input
                    type="text"
                    inputmode="decimal"
                    data-hs-head-input="qty"
                    data-hs-head-group="${esc(grp.key)}"
                    value="${esc(form.qty)}"
                    placeholder="수량"
                    class="w-full px-2.5 py-2 bg-transparent outline-none text-xs sm:text-sm font-extrabold text-center text-slate-900"
                  />
                  <span class="px-2.5 py-2 bg-slate-100 border-l border-slate-200 text-xs font-extrabold text-slate-600 shrink-0">두</span>
                </div>
                <input
                  type="text"
                  data-hs-head-input="note"
                  data-hs-head-group="${esc(grp.key)}"
                  value="${esc(form.note)}"
                  placeholder="비고 (선택)"
                  class="flex-1 min-w-[110px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-medium"
                />
                <button
                  type="button"
                  data-hs-add-head="${esc(grp.key)}"
                  class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] active:scale-[0.98] text-white text-xs font-extrabold shadow-xs cursor-pointer transition whitespace-nowrap shrink-0"
                >
                  + 추가
                </button>
              </div>
            </div>
          ` : ''}
        </section>
      `;
    }).join('');

    return toolbarHtml + `<div class="space-y-3">${groupCardsHtml}</div>`;
  }

  // =========================================================
  // 탭 4: [당일 생산분 발주]
  // =========================================================
  function scrollToOrderCard(orderId) {
    if (!orderId) return;
    setTimeout(function () {
      const el = document.querySelector(`[data-hs-order-card-id="${orderId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-[#B30E2A]', 'ring-offset-2');
        setTimeout(function () { el.classList.remove('ring-2', 'ring-[#B30E2A]', 'ring-offset-2'); }, 2200);
      }
    }, 150);
  }

  function renderOrderComments(ord) {
    const b = getBridge();
    if (!b || typeof b.renderCommentsHtml !== 'function' || !ord) return '';
    return b.renderCommentsHtml(ord.comments, {
      scope: 'specOrder',
      itemId: ord.id,
      isOpen: hsState.openCommentIds.has(ord.id),
      readOnly: !canEditSpec()
    });
  }

  function submitOrderComment(orderId) {
    const b = getBridge();
    if (!canEditSpec()) {
      if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
      return;
    }
    const user = b ? b.getCurrentUser() : null;
    if (!b || !user || !orderId) return;
    const target = (hsState.orders || []).find(function (o) { return o.id === orderId; });
    if (!target) return;
    const inp = document.querySelector(`[data-cmt-input="1"][data-cmt-scope="specOrder"][data-cmt-id="${orderId}"]`);
    const text = inp ? inp.value.trim() : '';
    const draftPhoto = (typeof b.getCommentPhotoDraft === 'function') ? b.getCommentPhotoDraft('specOrder', orderId) : null;
    if (!text && !draftPhoto) {
      b.showToast('댓글 내용 또는 사진을 입력해 주세요.');
      return;
    }
    if (inp) inp.value = '';
    if (typeof b.clearCommentPhotoDraft === 'function') b.clearCommentPhotoDraft('specOrder', orderId);

    const uploadPromise = (draftPhoto && typeof b.uploadEphemeralPhotos === 'function')
      ? b.uploadEphemeralPhotos([draftPhoto.dataUrl], user.name)
      : Promise.resolve(null);

    uploadPromise
      .then(function (photoMeta) {
        const cmt = {
          id: 'cmt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          authorName: user.name,
          text: text,
          createdAt: Date.now()
        };
        if (photoMeta) {
          cmt.photoId = photoMeta.photoId;
          cmt.photoCount = photoMeta.photoCount;
          cmt.photoExpiresAt = photoMeta.photoExpiresAt;
        }
        const nextOrders = hsState.orders.map(function (ord) {
          if (ord.id !== orderId) return ord;
          const prev = Array.isArray(ord.comments) ? ord.comments : [];
          return Object.assign({}, ord, { comments: prev.concat([cmt]) });
        });
        saveDoc(
          hsState.specs,
          hsState.headSpecs,
          nextOrders,
          cmt.photoId ? '사진 댓글이 등록되었습니다. (24시간 보관)' : '댓글이 등록되었습니다.',
          null,
          null,
          false
        );
        if (typeof b.sendFcmPushToAuthor === 'function') {
          const vendorTag = target.vendor ? ` · ${target.vendor}` : '';
          const pushBody = cmt.photoId ? (text ? `[사진] ${text}` : '[사진 첨부]') : text;
          b.sendFcmPushToAuthor(target.authorName, `[당일발주 댓글] ${user.name}${vendorTag}`, pushBody, user.name, {
            tab: 'hanwooSpec',
            subTab: 'order',
            dateKey: hsState.selectedDate,
            id: target.id
          });
        }
      })
      .catch(function (err) {
        console.error('당일발주 댓글 저장 오류:', err);
        b.showToast('댓글 등록 중 오류가 발생했습니다.');
      });
  }

  function deleteOrderComment(orderId, cid) {
    const b = getBridge();
    if (!canEditSpec()) {
      if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
      return;
    }
    const user = b ? b.getCurrentUser() : null;
    if (!b || !user || !orderId || !cid) return;
    const target = (hsState.orders || []).find(function (o) { return o.id === orderId; });
    if (!target) return;
    const prev = Array.isArray(target.comments) ? target.comments : [];
    const found = prev.find(function (c) { return c.id === cid; });
    if (!found) return;
    if (found.authorName !== user.name && !isAdminUser()) {
      b.showToast('본인이 작성한 댓글 또는 관리자만 삭제할 수 있습니다.');
      return;
    }
    const preview = found.text
      ? found.text.slice(0, 40) + (found.text.length > 40 ? '...' : '')
      : (found.photoId ? '[사진 댓글]' : '댓글');
    const doDelete = function () {
      if (found.photoId && typeof b.deleteEphemeralPhoto === 'function') {
        b.deleteEphemeralPhoto(found.photoId);
      }
      const nextOrders = hsState.orders.map(function (ord) {
        if (ord.id !== orderId) return ord;
        return Object.assign({}, ord, {
          comments: (Array.isArray(ord.comments) ? ord.comments : []).filter(function (c) { return c.id !== cid; })
        });
      });
      saveDoc(hsState.specs, hsState.headSpecs, nextOrders, '댓글이 삭제되었습니다.', null, null, false);
    };
    if (typeof b.openConfirmModal === 'function') {
      b.openConfirmModal({
        title: '댓글 삭제',
        message: `"${preview}"\n이 댓글을 삭제하시겠습니까?`,
        okText: '삭제',
        cancelText: '취소',
        onConfirm: doDelete
      });
    } else {
      doDelete();
    }
  }

  function renderOrderTabHtml() {
    const canEdit = canEditSpec();
    const isEditing = canEdit && !!hsState.editingOrderId;

    const formRowsHtml = hsState.formItems.map(function (it, idx) {
      const selectedGrades = parseGrades(it.grade);
      const gradeBtnsHtml = GRADES.map(function (g) {
        const active = selectedGrades.indexOf(g) !== -1;
        return `
          <button
            type="button"
            data-hs-toggle-grade="${esc(g)}"
            data-hs-form-idx="${idx}"
            class="px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold cursor-pointer transition ${active ? 'bg-slate-900 text-white border-slate-900 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}"
          >${esc(g)}</button>
        `;
      }).join('');

      return `
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[11px] font-extrabold text-slate-500">품목 #${idx + 1}</span>
              <span class="text-[10.5px] font-semibold text-slate-400">등급 중복 선택 가능${selectedGrades.length > 0 ? ` · ${esc(selectedGrades.join(' / '))}` : ''}</span>
            </div>
            ${hsState.formItems.length > 1 ? `
              <button type="button" data-hs-remove-form-item="${idx}" class="text-[11px] font-bold text-red-500 hover:text-red-700 cursor-pointer shrink-0">삭제</button>
            ` : ''}
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${gradeBtnsHtml}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" data-hs-form-idx="${idx}" data-hs-form-field="partName" value="${esc(it.partName)}" placeholder="부위/품목 (예: 정육)" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold outline-none" />
            <div class="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
              <button type="button" data-hs-qty-step="-0.5" data-hs-form-idx="${idx}" class="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer shrink-0">−</button>
              <input type="text" data-hs-form-idx="${idx}" data-hs-form-field="qty" value="${esc(it.qty || '1두')}" placeholder="1두" class="w-full min-w-0 px-1 py-2 text-center text-xs font-extrabold text-slate-900 outline-none" />
              <button type="button" data-hs-qty-step="0.5" data-hs-form-idx="${idx}" class="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer shrink-0">+</button>
            </div>
            <input type="text" data-hs-form-idx="${idx}" data-hs-form-field="note" value="${esc(it.note)}" placeholder="비고/단가 (예: 32000)" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium outline-none" />
          </div>
        </div>
      `;
    }).join('');

    const sortedOrders = (hsState.orders || []).slice().sort(function (a, b) {
      const aItems = a.items || [];
      const bItems = b.items || [];
      const aDone = aItems.length > 0 && aItems.every(function (x) { return !!x.done; }) ? 1 : 0;
      const bDone = bItems.length > 0 && bItems.every(function (x) { return !!x.done; }) ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    const orderCardsHtml = sortedOrders.length === 0
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 py-10 px-4 text-center">
          <p class="text-sm font-bold text-slate-400">등록된 당일 생산분 발주가 없습니다.</p>
        </div>
      `
      : sortedOrders.map(function (ord) {
          const items = (ord.items || []).slice().sort(function (a, b) {
            const ad = a.done ? 1 : 0;
            const bd = b.done ? 1 : 0;
            return ad - bd;
          });
          const allDone = items.length > 0 && items.every(function (x) { return !!x.done; });

          const itemsHtml = items.map(function (it) {
            return `
              <label class="flex items-start gap-2.5 p-2.5 rounded-xl border transition ${canEdit ? 'cursor-pointer' : 'cursor-default'} ${it.done ? 'bg-slate-50 border-slate-200/60 opacity-55' : 'bg-white border-slate-200 hover:bg-slate-50/70'}">
                <input
                  type="checkbox"
                  data-hs-toggle-item-done="1"
                  data-hs-order-id="${esc(ord.id)}"
                  data-hs-item-id="${esc(it.id)}"
                  ${it.done ? 'checked' : ''}
                  ${canEdit ? '' : 'disabled'}
                  class="mt-0.5 w-4 h-4 rounded accent-emerald-600 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'} shrink-0"
                />
                <div class="flex-1 min-w-0 ${it.done ? 'line-through text-slate-400' : 'text-slate-800'}">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${renderGradeBadgesHtml(it.grade)}
                    <span class="text-xs sm:text-sm font-extrabold">${esc(it.partName)}</span>
                    ${it.qty ? `<span class="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-extrabold">${esc(it.qty)}</span>` : ''}
                  </div>
                  ${it.note ? `<p class="text-[11px] font-medium text-slate-500 mt-1">${esc(it.note)}</p>` : ''}
                </div>
              </label>
            `;
          }).join('');

          return `
            <article data-hs-order-card-id="${esc(ord.id)}" class="bg-white rounded-2xl border ${allDone ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200/90'} shadow-sm p-4 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                  <h3 class="text-sm sm:text-base font-extrabold ${allDone ? 'line-through text-slate-400' : 'text-slate-900'}">${esc(ord.vendor)}</h3>
                  ${ord.authorName ? `<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-bold">작성: ${esc(ord.authorName)}</span>` : ''}
                  ${allDone ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">작업 완료</span>' : ''}
                </div>
                ${canEdit ? `
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" data-hs-open-rollover="${esc(ord.id)}" class="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">이월</button>
                    <button type="button" data-hs-edit-order="${esc(ord.id)}" class="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">수정</button>
                    <button type="button" data-hs-del-order="${esc(ord.id)}" class="px-2 py-1 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 text-[11px] font-bold cursor-pointer transition">삭제</button>
                  </div>
                ` : ''}
              </div>
              ${ord.rolloverInfo ? `<div class="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-extrabold text-amber-900">↪️ ${esc(ord.rolloverInfo)}</div>` : ''}
              <div class="space-y-1.5">${itemsHtml}</div>
              ${hsState.rolloverOrderId === ord.id ? `
                <div class="mt-2 p-3 rounded-xl bg-amber-50/80 border border-amber-300 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-extrabold text-amber-900">↪️ 다음날(${esc(formatDateKo(shiftDateKey(hsState.selectedDate, 1)))})로 이월하기</span>
                    <button type="button" data-hs-cancel-rollover="1" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer">취소</button>
                  </div>
                  <p class="text-[11px] font-semibold text-amber-800">오늘 챙긴 수량(두)을 입력하면 남은 수량만 다음날로 자동 이월됩니다.</p>
                  <div class="space-y-1.5">
                    ${items.map(function (it) {
                      const origNum = parseQtyDu(it.qty);
                      const packedVal = hsState.rolloverPacked[it.id] != null ? hsState.rolloverPacked[it.id] : (it.done ? origNum : 0);
                      const remainNum = Math.max(0, Math.round((origNum - packedVal) * 10) / 10);
                      return `
                        <div class="flex items-center justify-between gap-2 bg-white rounded-lg px-2.5 py-2 border border-amber-200/80 flex-wrap">
                          <span class="text-xs font-extrabold text-slate-800">${esc(it.grade)} ${esc(it.partName)} <span class="text-blue-700">(원래 ${formatDu(origNum)})</span></span>
                          <div class="flex items-center gap-1.5">
                            <span class="text-[11px] font-bold text-slate-500">챙김</span>
                            <button type="button" data-hs-ro-step="-0.5" data-hs-ro-item="${esc(it.id)}" data-hs-ro-max="${origNum}" class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-xs font-extrabold cursor-pointer">−</button>
                            <span class="text-xs font-extrabold text-slate-900 min-w-[38px] text-center">${formatDu(packedVal)}</span>
                            <button type="button" data-hs-ro-step="0.5" data-hs-ro-item="${esc(it.id)}" data-hs-ro-max="${origNum}" class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-xs font-extrabold cursor-pointer">+</button>
                            <span class="text-[11px] font-extrabold text-[#B30E2A] ml-1">→ 이월 ${formatDu(remainNum)}</span>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                  <div class="flex justify-end">
                    <button type="button" data-hs-confirm-rollover="${esc(ord.id)}" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-xs">다음날로 이월 확정</button>
                  </div>
                </div>
              ` : ''}
              ${renderOrderComments(ord)}
            </article>
          `;
        }).join('');

    const showOrderForm = canEdit && (hsState.orderFormOpen || isEditing);
    const orderFormHtml = !showOrderForm ? '' : `
      <section id="hsOrderFormSection" class="bg-white rounded-2xl border ${isEditing ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80'} shadow-sm p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold ${isEditing ? 'text-blue-700' : 'text-slate-900'}">${isEditing ? '✏️ 거래처 발주 수정' : '➕ 거래처 발주 추가'}</h3>
          <button type="button" data-hs-cancel-order="1" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-extrabold cursor-pointer transition">${isEditing ? '수정 취소' : '접기 ✕'}</button>
        </div>

        <div>
          <label class="block text-[11px] font-bold text-slate-500 mb-1">거래처명</label>
          <input
            id="hsFormVendorInput"
            type="text"
            value="${esc(hsState.formVendor)}"
            placeholder="거래처명 입력 (예: 신포항(월), 베리(대전), 미사점, 배갈비)"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-sm font-bold"
          />
        </div>

        <div class="space-y-2">${formRowsHtml}</div>

        <div class="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <button
            type="button"
            data-hs-add-form-item="1"
            class="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-extrabold cursor-pointer transition"
          >
            + 품목 추가
          </button>
          <button
            type="button"
            data-hs-submit-order="1"
            class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] text-white text-xs font-extrabold shadow-sm cursor-pointer transition"
          >
            ${isEditing ? '발주 수정 저장' : '발주 등록 및 알림 발송'}
          </button>
        </div>
      </section>
    `;

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-extrabold text-slate-800">거래처 발주</span>
          <span class="text-xs font-bold text-slate-400 tabular-nums">${hsState.orders.length}건</span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          ${canEdit ? `
            <button
              type="button"
              data-hs-toggle-order-form="1"
              class="px-3.5 py-1.5 rounded-xl ${showOrderForm ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'ms-brand-btn bg-[#B30E2A] hover:bg-[#960B22] text-white shadow-xs'} text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
            >
              ${showOrderForm ? '접기' : '+ 발주 추가'}
            </button>
          ` : ''}
          <button
            type="button"
            data-hs-copy-order="1"
            class="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition whitespace-nowrap"
          >
            카톡 복사
          </button>
        </div>
      </div>

      ${orderFormHtml}

      <div class="space-y-3">${orderCardsHtml}</div>
    `;
  }

  function ensureSubscribed() {
    if (!hasViewAccess()) return;
    if (hsState.subscribedDateKey === hsState.selectedDate) return;
    subscribeDateDoc(hsState.selectedDate);
  }

  function render() {
    const container = document.getElementById('hanwooSpecTabPanel');
    if (!container) return;

    if (!hasViewAccess()) {
      container.innerHTML = '';
      return;
    }

    // 한우스펙 탭을 실제로 열었을 때만 등급판정서 사진·스펙 구독 (미열람 직원 전송량 절약)
    if (!container.classList.contains('hidden')) {
      ensureSubscribed();
    }

    const canAdmin = canEditSpec();
    const isGrade = hsState.subTab === 'grade';
    const isSpec = hsState.subTab === 'spec';
    const isHead = hsState.subTab === 'head';
    const isOrder = hsState.subTab === 'order';
    const gradeCount = (hsState.gradingSheets || []).length;
    const headTotal = sumHeadQty(hsState.headSpecs.chinhanwoo) + sumHeadQty(hsState.headSpecs.purchase);

    const headerHtml = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <!-- 내부 4개 탭: 등급판정서(맨앞) / 당일 가공 스펙 / 당일 소머리 스펙 / 당일 생산분 발주 -->
          <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1 flex-wrap">
            <button
              type="button"
              data-hs-subtab="grade"
              class="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isGrade ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
            >
              <span>등급판정서</span>
              ${gradeCount > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isGrade ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${gradeCount}</span>` : ''}
            </button>
            <button
              type="button"
              data-hs-subtab="spec"
              class="px-2.5 sm:px-3 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isSpec ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
            >
              당일 가공 스펙
            </button>
            <button
              type="button"
              data-hs-subtab="head"
              class="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isHead ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
            >
              <span>소머리 스펙</span>
              ${headTotal > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isHead ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${formatNumberClean(headTotal)}</span>` : ''}
            </button>
            <button
              type="button"
              data-hs-subtab="order"
              class="px-2.5 sm:px-3 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isOrder ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}"
            >
              당일 생산분 발주
            </button>
          </div>

          <!-- 날짜 선택기 (모바일·PC 공통 컴팩트 고정폭) -->
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-hs-date-prev="1"
              aria-label="이전 날짜"
              class="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-extrabold flex items-center justify-center cursor-pointer shrink-0"
            >‹</button>
            <input
              id="hsDateInput"
              type="date"
              value="${esc(hsState.selectedDate)}"
              class="w-[144px] shrink-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-800 outline-none focus:border-[#B30E2A]"
            />
            <button
              type="button"
              data-hs-date-next="1"
              aria-label="다음 날짜"
              class="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-extrabold flex items-center justify-center cursor-pointer shrink-0"
            >›</button>
            <button
              type="button"
              data-hs-today="1"
              class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer shrink-0 whitespace-nowrap"
            >
              오늘
            </button>
          </div>
        </div>
        ${hsState.updatedAt ? `<div class="text-right text-[11px] font-medium text-slate-400">${esc(formatUpdated(hsState.updatedAt, hsState.updatedBy))}</div>` : ''}
      </div>
    `;

    let bodyHtml = '';
    if (isGrade) bodyHtml = renderGradeTabHtml();
    else if (isSpec) bodyHtml = renderSpecTabHtml();
    else if (isHead) bodyHtml = renderHeadTabHtml();
    else bodyHtml = renderOrderTabHtml();

    container.innerHTML = headerHtml + bodyHtml;
  }

  function bindEvents() {
    const container = document.getElementById('hanwooSpecTabPanel');
    if (!container || hsState.listenersBound) return;
    hsState.listenersBound = true;

    container.addEventListener('click', function (e) {
      const subBtn = e.target.closest('[data-hs-subtab]');
      if (subBtn) {
        hsState.subTab = subBtn.dataset.hsSubtab;
        render();
        return;
      }

      if (e.target.closest('[data-hs-date-prev]')) {
        hsState.selectedDate = shiftDateKey(hsState.selectedDate, -1);
        hsState.editingCut = null;
        hsState.editingOrderId = null;
        subscribeDateDoc(hsState.selectedDate);
        return;
      }

      if (e.target.closest('[data-hs-date-next]')) {
        hsState.selectedDate = shiftDateKey(hsState.selectedDate, 1);
        hsState.editingCut = null;
        hsState.editingOrderId = null;
        subscribeDateDoc(hsState.selectedDate);
        return;
      }

      if (e.target.closest('[data-hs-today]')) {
        hsState.selectedDate = getTodayKey();
        hsState.editingCut = null;
        subscribeDateDoc(hsState.selectedDate);
        return;
      }

      // =================================================
      // [📄 등급판정서] 이벤트
      // =================================================
      const zoomBtn = e.target.closest('[data-hs-zoom-grade]');
      if (zoomBtn) {
        const id = zoomBtn.dataset.hsZoomGrade;
        const found = (hsState.gradingSheets || []).find(function (x) { return x.id === id; });
        if (found) openGradeZoom(found);
        return;
      }

      const delGradeBtn = e.target.closest('[data-hs-del-grade]');
      if (delGradeBtn) {
        const b = getBridge();
        if (!canEditSpec()) {
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const id = delGradeBtn.dataset.hsDelGrade;
        const db = b ? b.getDb() : null;
        if (!db) return;
        const doDel = function () {
          db.collection(GRADING_COLLECTION).doc(id).delete()
            .then(function () {
              if (b) b.showToast('등급판정서가 삭제되었습니다.');
            })
            .catch(function (err) {
              console.error('등급판정서 삭제 오류:', err);
              if (b) b.showToast('삭제 중 오류가 발생했습니다.');
            });
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '등급판정서 삭제',
            message: '이 등급판정서 이미지를 삭제하시겠습니까?',
            okText: '삭제',
            cancelText: '취소',
            onConfirm: doDel
          });
        } else {
          doDel();
        }
        return;
      }

      // =================================================
      // [당일 가공 스펙] 이벤트
      // =================================================
      const editCutBtn = e.target.closest('[data-hs-edit-cut]');
      if (editCutBtn) {
        if (!canEditSpec()) return;
        const cut = editCutBtn.dataset.hsEditCut;
        hsState.editingCut = cut;
        const cur = (hsState.specs[cut] || '정상').trim();
        hsState.editingCutText = cur === '정상' ? '' : cur;
        render();
        const input = document.getElementById('hsCutEditInput');
        if (input) input.focus();
        return;
      }

      if (e.target.closest('[data-hs-cancel-cut]')) {
        hsState.editingCut = null;
        render();
        return;
      }

      const setNormalBtn = e.target.closest('[data-hs-set-normal]');
      if (setNormalBtn) {
        const cut = setNormalBtn.dataset.hsSetNormal;
        const nextSpecs = Object.assign({}, hsState.specs);
        nextSpecs[cut] = '정상';
        hsState.editingCut = null;
        saveDoc(
          nextSpecs,
          hsState.headSpecs,
          hsState.orders,
          `${cut} 부위가 '정상'으로 변경되었습니다.`,
          '[한우 스펙] 업데이트',
          `${formatDateKo(hsState.selectedDate)} ${cut}: 정상`,
          true,
          'spec'
        );
        return;
      }

      const saveCutBtn = e.target.closest('[data-hs-save-cut]');
      if (saveCutBtn) {
        const cut = saveCutBtn.dataset.hsSaveCut;
        const input = document.getElementById('hsCutEditInput');
        const val = input ? input.value.trim() : '';
        const finalVal = val || '정상';
        const nextSpecs = Object.assign({}, hsState.specs);
        nextSpecs[cut] = finalVal;
        hsState.editingCut = null;
        saveDoc(
          nextSpecs,
          hsState.headSpecs,
          hsState.orders,
          `${cut} 스펙이 저장되었습니다.`,
          '[한우 스펙] 업데이트',
          `${formatDateKo(hsState.selectedDate)} ${cut}: ${finalVal}`,
          true,
          'spec'
        );
        return;
      }

      if (e.target.closest('[data-hs-reset-all]')) {
        const b = getBridge();
        if (!canEditSpec()) {
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const doReset = function () {
          hsState.editingCut = null;
          saveDoc(
            createDefaultSpecs(),
            hsState.headSpecs,
            hsState.orders,
            '모든 부위가 정상으로 초기화되었습니다.',
            '[한우 스펙] 전체 정상 초기화',
            `${formatDateKo(hsState.selectedDate)} ${FIXED_CUTS.length}개 부위 전체 정상 초기화`,
            true,
            'spec'
          );
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '전체 정상 초기화',
            message: `${formatDateKo(hsState.selectedDate)} ${FIXED_CUTS.length}개 부위 스펙을 모두 '정상'으로 초기화하시겠습니까?`,
            okText: '초기화',
            cancelText: '취소',
            onConfirm: doReset
          });
        } else {
          doReset();
        }
        return;
      }

      if (e.target.closest('[data-hs-copy-spec]')) {
        copyText(buildSpecCopyText(), '당일 가공 스펙이 복사되었습니다.');
        return;
      }

      // =================================================
      // [당일 소머리 스펙] 이벤트
      // =================================================
      const headTypeBtn = e.target.closest('[data-hs-head-type]');
      if (headTypeBtn) {
        const grpKey = headTypeBtn.dataset.hsHeadGroup;
        const typeVal = headTypeBtn.dataset.hsHeadType;
        if (hsState.headForm[grpKey]) {
          hsState.headForm[grpKey].type = typeVal;
          render();
        }
        return;
      }

      const addHeadBtn = e.target.closest('[data-hs-add-head]');
      if (addHeadBtn) {
        const b = getBridge();
        if (!canEditSpec()) {
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const grpKey = addHeadBtn.dataset.hsAddHead;
        const form = hsState.headForm[grpKey];
        if (!form) return;

        const qtyVal = String(form.qty || '').replace(/두$/g, '').trim();
        if (!qtyVal) {
          if (b) b.showToast('수량(두수)을 입력해 주세요.');
          return;
        }

        const newItem = {
          id: 'hd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          type: form.type || '4각',
          qty: qtyVal,
          note: String(form.note || '').trim()
        };

        const nextHeadSpecs = {
          chinhanwoo: (hsState.headSpecs.chinhanwoo || []).slice(),
          purchase: (hsState.headSpecs.purchase || []).slice()
        };
        nextHeadSpecs[grpKey].push(newItem);

        hsState.headForm[grpKey].qty = '';
        hsState.headForm[grpKey].note = '';

        const grpLabel = grpKey === 'chinhanwoo' ? '친한우' : '한우매입';
        saveDoc(
          hsState.specs,
          nextHeadSpecs,
          hsState.orders,
          `${grpLabel} 소머리(${newItem.type} ${newItem.qty}두)가 추가되었습니다.`,
          '[당일 소머리 스펙] 업데이트',
          `${formatDateKo(hsState.selectedDate)} ${grpLabel} - ${newItem.type} ${newItem.qty}두${newItem.note ? ' (' + newItem.note + ')' : ''}`,
          true,
          'head'
        );
        return;
      }

      const delHeadBtn = e.target.closest('[data-hs-del-head]');
      if (delHeadBtn) {
        if (!canEditSpec()) return;
        const grpKey = delHeadBtn.dataset.hsHeadGroup;
        const id = delHeadBtn.dataset.hsDelHead;
        const nextHeadSpecs = {
          chinhanwoo: (hsState.headSpecs.chinhanwoo || []).slice(),
          purchase: (hsState.headSpecs.purchase || []).slice()
        };
        nextHeadSpecs[grpKey] = nextHeadSpecs[grpKey].filter(function (x) { return x.id !== id; });
        saveDoc(hsState.specs, nextHeadSpecs, hsState.orders, '소머리 스펙 항목이 삭제되었습니다.', null, null);
        return;
      }

      if (e.target.closest('[data-hs-copy-head]')) {
        copyText(buildHeadSpecCopyText(), '당일 소머리 스펙이 복사되었습니다.');
        return;
      }

      if (e.target.closest('[data-hs-reset-head]')) {
        const b = getBridge();
        if (!canEditSpec()) {
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const doResetHead = function () {
          saveDoc(
            hsState.specs,
            createDefaultHeadSpecs(),
            hsState.orders,
            '당일 소머리 스펙이 초기화되었습니다.',
            null,
            null
          );
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '소머리 스펙 초기화',
            message: `${formatDateKo(hsState.selectedDate)} 등록된 소머리 스펙(친한우·한우매입)을 모두 초기화하시겠습니까?`,
            okText: '초기화',
            cancelText: '취소',
            onConfirm: doResetHead
          });
        } else {
          doResetHead();
        }
        return;
      }

      // =================================================
      // [당일 생산분 발주] 이벤트
      // =================================================
      if (e.target.closest('[data-hs-copy-grade-memo]')) {
        copyText(hsState.gradingMemo || '', '등급판정서 비고가 복사되었습니다.');
        return;
      }

      if (e.target.closest('[data-hs-toggle-grade-form]')) {
        if (!canEditSpec()) {
          const b = getBridge();
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        hsState.gradeFormOpen = !hsState.gradeFormOpen;
        render();
        return;
      }

      if (e.target.closest('[data-hs-toggle-grade-memo]')) {
        if (!canEditSpec()) {
          const b = getBridge();
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        hsState.gradeMemoOpen = !hsState.gradeMemoOpen;
        if (hsState.gradeMemoOpen) {
          hsState.gradingMemoDraft = hsState.gradingMemo || '';
        }
        render();
        if (hsState.gradeMemoOpen) {
          setTimeout(function () {
            const ta = document.getElementById('hsGradeMemoInput');
            if (ta) ta.focus();
          }, 40);
        }
        return;
      }

      if (e.target.closest('[data-hs-save-grade-memo]')) {
        const b = getBridge();
        if (!canEditSpec()) {
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const ta = document.getElementById('hsGradeMemoInput');
        hsState.gradingMemo = ta ? ta.value.trim() : '';
        hsState.gradingMemoDraft = hsState.gradingMemo;
        hsState.gradeMemoOpen = false;
        const memoPreview = hsState.gradingMemo
          ? hsState.gradingMemo.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).join(' / ').slice(0, 80)
          : '';
        saveDoc(
          hsState.specs,
          hsState.headSpecs,
          hsState.orders,
          '등급판정서 비고가 저장되었습니다.',
          memoPreview ? '[등급판정서] 비고 업데이트' : null,
          memoPreview ? `${formatDateKo(hsState.selectedDate)} ${memoPreview}` : null,
          true,
          'grade'
        );
        return;
      }

      const qtyStepBtn = e.target.closest('[data-hs-qty-step]');
      if (qtyStepBtn) {
        const idx = Number(qtyStepBtn.dataset.hsFormIdx);
        const delta = parseFloat(qtyStepBtn.dataset.hsQtyStep || '0');
        if (hsState.formItems[idx]) {
          const cur = parseQtyDu(hsState.formItems[idx].qty);
          const next = Math.max(0.5, Math.round((cur + delta) * 10) / 10);
          hsState.formItems[idx].qty = formatDu(next);
          render();
        }
        return;
      }

      const openRoBtn = e.target.closest('[data-hs-open-rollover]');
      if (openRoBtn) {
        if (!canEditSpec()) { const b = getBridge(); if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        const id = openRoBtn.dataset.hsOpenRollover;
        const found = hsState.orders.find(function (o) { return o.id === id; });
        if (!found) return;
        hsState.rolloverOrderId = id;
        hsState.rolloverPacked = {};
        (found.items || []).forEach(function (it) {
          hsState.rolloverPacked[it.id] = it.done ? parseQtyDu(it.qty) : 0;
        });
        render();
        return;
      }

      if (e.target.closest('[data-hs-cancel-rollover]')) {
        hsState.rolloverOrderId = null;
        hsState.rolloverPacked = {};
        render();
        return;
      }

      const roStepBtn = e.target.closest('[data-hs-ro-step]');
      if (roStepBtn) {
        const itemId = roStepBtn.dataset.hsRoItem;
        const delta = parseFloat(roStepBtn.dataset.hsRoStep || '0');
        const maxVal = parseFloat(roStepBtn.dataset.hsRoMax || '0');
        const cur = hsState.rolloverPacked[itemId] != null ? hsState.rolloverPacked[itemId] : 0;
        const next = Math.max(0, Math.min(maxVal, Math.round((cur + delta) * 10) / 10));
        hsState.rolloverPacked[itemId] = next;
        render();
        return;
      }

      const confirmRoBtn = e.target.closest('[data-hs-confirm-rollover]');
      if (confirmRoBtn) {
        const b = getBridge();
        if (!canEditSpec()) { if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const ordId = confirmRoBtn.dataset.hsConfirmRollover;
        const found = hsState.orders.find(function (o) { return o.id === ordId; });
        if (!found) return;

        const nextDateKey = shiftDateKey(hsState.selectedDate, 1);
        const rolloverItems = [];
        const infoParts = [];
        (found.items || []).forEach(function (it) {
          const origNum = parseQtyDu(it.qty);
          const packed = hsState.rolloverPacked[it.id] != null ? hsState.rolloverPacked[it.id] : 0;
          const remain = Math.max(0, Math.round((origNum - packed) * 10) / 10);
          if (remain > 0) {
            rolloverItems.push({
              id: 'itm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
              grade: it.grade || '기타',
              partName: it.partName || '',
              qty: formatDu(remain),
              note: (it.note ? it.note + ' / ' : '') + `원래 ${formatDu(origNum)} · 전일 ${formatDu(packed)} 챙김 → 금일 ${formatDu(remain)}`,
              done: false
            });
            infoParts.push(`${it.partName || it.grade}: 원래 ${formatDu(origNum)} / 챙김 ${formatDu(packed)} → 금일 ${formatDu(remain)}`);
          }
        });

        if (rolloverItems.length === 0) {
          if (b) b.showToast('남은 이월 수량이 0두입니다. 모두 챙긴 경우 완료 체크만 하시면 됩니다.');
          return;
        }

        const newNextOrder = {
          id: 'ord_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          vendor: found.vendor,
          items: rolloverItems,
          rolloverInfo: `${formatDateKo(hsState.selectedDate)} 이월 (${infoParts.join(', ')})`,
          authorName: user.name,
          createdAt: Date.now()
        };

        const nextDocRef = db.collection(COLLECTION).doc(nextDateKey);
        nextDocRef.get().then(function (doc) {
          const existing = doc.exists ? (doc.data() || {}) : {};
          const nextOrders = Array.isArray(existing.orders) ? existing.orders.slice() : [];
          nextOrders.push(newNextOrder);
          return nextDocRef.set({
            dateKey: nextDateKey,
            specs: existing.specs || createDefaultSpecs(),
            headSpecs: normalizeHeadSpecs(existing.headSpecs),
            orders: nextOrders,
            gradingMemo: existing.gradingMemo || '',
            updatedAt: Date.now(),
            updatedBy: user.name
          });
        }).then(function () {
          hsState.rolloverOrderId = null;
          hsState.rolloverPacked = {};
          render();
          if (b) b.showToast(`'${found.vendor}' 남은 수량이 ${formatDateKo(nextDateKey)}로 이월되었습니다.`);
        }).catch(function (err) {
          console.error('이월 저장 오류:', err);
          if (b) b.showToast('이월 처리 중 오류가 발생했습니다.');
        });
        return;
      }

      if (e.target.closest('[data-hs-copy-order]')) {
        copyText(buildOrderCopyText(), '당일 생산분 발주가 복사되었습니다.');
        return;
      }

      const toggleGradeBtn = e.target.closest('[data-hs-toggle-grade]');
      if (toggleGradeBtn) {
        const idx = Number(toggleGradeBtn.dataset.hsFormIdx);
        const gVal = toggleGradeBtn.dataset.hsToggleGrade;
        if (hsState.formItems[idx] && gVal) {
          const curList = parseGrades(hsState.formItems[idx].grade);
          const pos = curList.indexOf(gVal);
          if (pos === -1) curList.push(gVal);
          else curList.splice(pos, 1);
          hsState.formItems[idx].grade = formatGrades(curList);
          render();
        }
        return;
      }

      if (e.target.closest('[data-hs-add-form-item]')) {
        hsState.formItems.push(createEmptyOrderItem());
        render();
        return;
      }

      const removeFormItemBtn = e.target.closest('[data-hs-remove-form-item]');
      if (removeFormItemBtn) {
        const idx = Number(removeFormItemBtn.dataset.hsRemoveFormItem);
        hsState.formItems.splice(idx, 1);
        if (hsState.formItems.length === 0) hsState.formItems.push(createEmptyOrderItem());
        render();
        return;
      }

      if (e.target.closest('[data-hs-toggle-order-form]')) {
        if (!canEditSpec()) { const b = getBridge(); if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        if (hsState.orderFormOpen || hsState.editingOrderId) {
          hsState.orderFormOpen = false;
          hsState.editingOrderId = null;
          hsState.formVendor = '';
          hsState.formItems = [createEmptyOrderItem()];
        } else {
          hsState.orderFormOpen = true;
        }
        render();
        if (hsState.orderFormOpen) {
          setTimeout(function () {
            const inp = document.getElementById('hsFormVendorInput');
            if (inp) inp.focus();
          }, 40);
        }
        return;
      }

      if (e.target.closest('[data-hs-cancel-order]')) {
        hsState.orderFormOpen = false;
        hsState.editingOrderId = null;
        hsState.formVendor = '';
        hsState.formItems = [createEmptyOrderItem()];
        render();
        return;
      }

      if (e.target.closest('[data-hs-submit-order]')) {
        const b = getBridge();
        if (!canEditSpec()) { if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        const user = b ? b.getCurrentUser() : null;
        const vendor = (hsState.formVendor || '').trim();
        if (!vendor) {
          if (b) b.showToast('거래처명을 입력해 주세요.');
          return;
        }
        const validItems = hsState.formItems.filter(function (it) {
          return (it.partName || '').trim() !== '' || (it.qty || '').trim() !== '';
        }).map(function (it) {
          return {
            id: it.id || ('itm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
            grade: formatGrades(it.grade) || '기타',
            partName: (it.partName || '').trim(),
            qty: (it.qty || '').trim(),
            note: (it.note || '').trim(),
            done: !!it.done
          };
        });

        if (validItems.length === 0) {
          if (b) b.showToast('최소 1개 이상의 품목을 입력해 주세요.');
          return;
        }

        let nextOrders = hsState.orders.slice();
        const isEdit = !!hsState.editingOrderId;
        if (isEdit) {
          nextOrders = nextOrders.map(function (ord) {
            if (ord.id === hsState.editingOrderId) {
              return Object.assign({}, ord, { vendor: vendor, items: validItems });
            }
            return ord;
          });
        } else {
          nextOrders.push({
            id: 'ord_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            vendor: vendor,
            items: validItems,
            authorName: user ? user.name : '',
            createdAt: Date.now()
          });
        }

        hsState.orderFormOpen = false;
        hsState.editingOrderId = null;
        hsState.formVendor = '';
        hsState.formItems = [createEmptyOrderItem()];

        saveDoc(
          hsState.specs,
          hsState.headSpecs,
          nextOrders,
          isEdit ? `'${vendor}' 발주가 수정되었습니다.` : `'${vendor}' 발주가 등록되었습니다.`,
          '[한우 발주] 업데이트',
          `${formatDateKo(hsState.selectedDate)} ${vendor} (${validItems.length}건)`,
          false,
          'order'
        );
        return;
      }

      const editOrderBtn = e.target.closest('[data-hs-edit-order]');
      if (editOrderBtn) {
        if (!canEditSpec()) { const b = getBridge(); if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        const id = editOrderBtn.dataset.hsEditOrder;
        const found = hsState.orders.find(function (o) { return o.id === id; });
        if (!found) return;
        hsState.orderFormOpen = true;
        hsState.editingOrderId = found.id;
        hsState.formVendor = found.vendor || '';
        hsState.formItems = (found.items || []).map(function (x) { return Object.assign({}, x); });
        if (hsState.formItems.length === 0) hsState.formItems.push(createEmptyOrderItem());
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // [당일생산발주] 한 줄 댓글 이벤트
      const cmtToggle = e.target.closest('[data-cmt-toggle="1"][data-cmt-scope="specOrder"]');
      if (cmtToggle) {
        const oid = cmtToggle.dataset.cmtId;
        if (hsState.openCommentIds.has(oid)) hsState.openCommentIds.delete(oid);
        else hsState.openCommentIds.add(oid);
        render();
        if (hsState.openCommentIds.has(oid)) {
          setTimeout(function () {
            const inp = document.querySelector(`[data-cmt-input="1"][data-cmt-scope="specOrder"][data-cmt-id="${oid}"]`);
            if (inp) inp.focus();
          }, 30);
        }
        return;
      }

      const cmtSubmit = e.target.closest('[data-cmt-submit="1"][data-cmt-scope="specOrder"]');
      if (cmtSubmit) {
        submitOrderComment(cmtSubmit.dataset.cmtId);
        return;
      }

      const cmtDel = e.target.closest('[data-cmt-del="1"][data-cmt-scope="specOrder"]');
      if (cmtDel) {
        deleteOrderComment(cmtDel.dataset.cmtId, cmtDel.dataset.cmtCid);
        return;
      }

      const delOrderBtn = e.target.closest('[data-hs-del-order]');
      if (delOrderBtn) {
        if (!canEditSpec()) { const b = getBridge(); if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.'); return; }
        const id = delOrderBtn.dataset.hsDelOrder;
        const found = hsState.orders.find(function (o) { return o.id === id; });
        if (!found) return;
        const b = getBridge();
        const doDel = function () {
          const nextOrders = hsState.orders.filter(function (o) { return o.id !== id; });
          saveDoc(hsState.specs, hsState.headSpecs, nextOrders, `'${found.vendor}' 발주가 삭제되었습니다.`, null, null, false);
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '발주 삭제',
            message: `'${found.vendor}' 거래처 발주를 삭제하시겠습니까?`,
            okText: '삭제',
            cancelText: '취소',
            onConfirm: doDel
          });
        } else {
          doDel();
        }
      }
    });

    container.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'hsDateInput') {
        const nextDate = e.target.value;
        if (nextDate) {
          hsState.selectedDate = nextDate;
          hsState.editingCut = null;
          hsState.editingOrderId = null;
          subscribeDateDoc(nextDate);
        }
        return;
      }

      if (e.target && e.target.id === 'hsGradeFileInput') {
        const files = e.target.files;
        if (files && files.length > 0) {
          handleGradingFileUpload(files);
        }
        e.target.value = '';
        return;
      }

      if (e.target && e.target.dataset.hsToggleItemDone) {
        if (!canEditSpec()) {
          e.target.checked = !e.target.checked;
          const b = getBridge();
          if (b) b.showToast('한우스펙&발주 열람 전용 권한입니다.');
          return;
        }
        const orderId = e.target.dataset.hsOrderId;
        const itemId = e.target.dataset.hsItemId;
        const checked = !!e.target.checked;
        const nextOrders = hsState.orders.map(function (ord) {
          if (ord.id !== orderId) return ord;
          return Object.assign({}, ord, {
            items: (ord.items || []).map(function (it) {
              if (it.id !== itemId) return it;
              return Object.assign({}, it, { done: checked });
            })
          });
        });
        saveDoc(hsState.specs, hsState.headSpecs, nextOrders, null, null, null, false);
        return;
      }

      if (e.target && e.target.dataset.hsFormField === 'grade') {
        const idx = Number(e.target.dataset.hsFormIdx);
        if (hsState.formItems[idx]) {
          hsState.formItems[idx].grade = e.target.value;
        }
      }
    });

    container.addEventListener('input', function (e) {
      if (!e.target) return;
      if (e.target.id === 'hsGradeMemoInput') {
        hsState.gradingMemoDraft = e.target.value;
        return;
      }
      if (e.target.id === 'hsCutEditInput') {
        hsState.editingCutText = e.target.value;
        return;
      }
      if (e.target.id === 'hsFormVendorInput') {
        hsState.formVendor = e.target.value;
        return;
      }
      if (e.target.dataset.hsHeadInput) {
        const grpKey = e.target.dataset.hsHeadGroup;
        const field = e.target.dataset.hsHeadInput;
        if (hsState.headForm[grpKey]) {
          hsState.headForm[grpKey][field] = e.target.value;
        }
        return;
      }
      if (e.target.dataset.hsFormField) {
        const idx = Number(e.target.dataset.hsFormIdx);
        const field = e.target.dataset.hsFormField;
        if (hsState.formItems[idx]) {
          hsState.formItems[idx][field] = e.target.value;
        }
      }
    });

    container.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.cmtInput === '1' && e.target.dataset.cmtScope === 'specOrder') {
        e.preventDefault();
        submitOrderComment(e.target.dataset.cmtId);
      }
    });
  }

  function normalizeHanwooSubTab(subTab) {
    const s = String(subTab || '').trim().toLowerCase();
    if (s === 'grade' || s === 'grading') return 'grade';
    if (s === 'spec' || s === 'cut') return 'spec';
    if (s === 'head') return 'head';
    if (s === 'order' || s === 'prod') return 'order';
    return '';
  }

  function jumpToSubTab(subTab, dateKey, orderId) {
    const targetDate = dateKey || getTodayKey();
    const normalized = normalizeHanwooSubTab(subTab);
    if (normalized) {
      hsState.subTab = normalized;
    } else if (orderId) {
      hsState.subTab = 'order';
    }
    const alreadySub = hsState.subscribedDateKey === targetDate && typeof hsState.unsubscribe === 'function';
    if (targetDate === hsState.selectedDate && alreadySub) {
      render();
      if (hsState.subTab === 'order' && orderId) scrollToOrderCard(orderId);
    } else {
      hsState.selectedDate = targetDate;
      hsState.highlightOrderId = (hsState.subTab === 'order' && orderId) ? orderId : null;
      subscribeDateDoc(targetDate);
    }
  }

  function jumpToOrder(dateKey, orderId) {
    jumpToSubTab('order', dateKey, orderId);
  }

  function getCutoffDateKey(daysAgo) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function pruneOldData() {
    const b = getBridge();
    if (!b || !isAdminUser()) return;
    const db = b.getDb();
    if (!db) return;

    // 1. 한우 당일 가공스펙/소머리 스펙/당일 생산분 발주: 60일 지난 문서만 조건 조회 후 삭제 (전송량 절약)
    const specCutoff = getCutoffDateKey(60);
    db.collection(COLLECTION).where('dateKey', '<', specCutoff).get().then(function (snapshot) {
      snapshot.forEach(function (doc) {
        const key = doc.id || (doc.data() && doc.data().dateKey) || '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && key < specCutoff) {
          db.collection(COLLECTION).doc(doc.id).delete().catch(function () {});
        }
      });
    }).catch(function () {});

    // 2. 등급판정서 이미지: 60일 지난 문서만 조건 조회 후 삭제 (최근 60일 사진 재다운로드 방지!)
    const gradeCutoff = getCutoffDateKey(60);
    db.collection(GRADING_COLLECTION).where('dateKey', '<', gradeCutoff).get().then(function (snapshot) {
      snapshot.forEach(function (doc) {
        const d = doc.data() || {};
        const key = d.dateKey || '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && key < gradeCutoff) {
          db.collection(GRADING_COLLECTION).doc(doc.id).delete().catch(function () {});
        }
      });
    }).catch(function () {});
  }

  function init() {
    if (hsState.initialized) return;
    hsState.initialized = true;
    bindEvents();
    setTimeout(pruneOldData, 2500);
    render();
  }

  window.MinsokHanwooSpec = {
    init: init,
    render: render,
    jumpToSubTab: jumpToSubTab,
    jumpToOrder: jumpToOrder
  };
})();
