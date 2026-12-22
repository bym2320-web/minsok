(function () {
  'use strict';

  const COLLECTION = 'hanwooReturns';
  const PHOTO_COLLECTION = 'hanwooReturnPhotos';
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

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

  function formatDateKo(dateKey) {
    const parts = String(dateKey || getTodayKey()).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    const wk = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return `${parts[1]}/${parts[2]}(${wk})`;
  }

  function formatShortDateDot(dateKey) {
    const parts = String(dateKey || getTodayKey()).split('-');
    if (parts.length !== 3) return dateKey;
    return `${parts[0].slice(2)}.${parts[1]}.${parts[2]}`;
  }

  function formatDateTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}/${day} ${hh}:${mm}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }

  // 이미지 자동 압축 (여러 장 올려도 Firestore 1MB 한도 안에 안전하게 들어가도록 1장당 ~90~140KB 압축)
  function compressReturnImage(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('파일 읽기 실패')); };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () { reject(new Error('이미지 로드 실패')); };
        img.onload = function () {
          const maxDim = 960;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round(h * (maxDim / w));
              w = maxDim;
            } else {
              w = Math.round(w * (maxDim / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          let quality = 0.65;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length > 220000) {
            quality = 0.50;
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

  const retState = {
    selectedDate: getTodayKey(),
    subTab: 'office', // 'office' (사무실 반품접수) | 'field' (현장 저울/무게)
    officeItems: [],
    fieldItems: [],

    // 사무실 반품접수 폼
    officeFormOpen: false,
    editingOfficeId: null,
    channel: '카카오채널', // '카카오채널' | '전화'
    meatType: '한우', // '한우' | '한돈'
    vendor: '',
    product: '',
    reason: '',
    pickupDate: '',
    handling: '',
    officePhotos: [], // [{ dataUrl, origSize, compSize }]
    officeCompressing: false,

    // 현장 저울/무게 등록 폼
    fieldFormOpen: false,
    editingFieldId: null,
    fieldMeatType: '한우', // '한우' | '한돈'
    fieldVendor: '',
    fieldWeight: '',
    fieldReason: '',
    fieldMemo: '',
    fieldPhotos: [], // [{ dataUrl, origSize, compSize }]
    fieldCompressing: false,

    // 현장 건별 사무실 코멘트 입력 상태 { [id]: text } & 완료 후 코멘트 수정 모드 { [id]: true }
    officeCommentDrafts: {},
    editingFieldComments: {},

    // 업체명 통합 검색 상태 (최근 30일 전체: 반품 접수 + 현장 반품처리)
    searchQuery: '',
    searchActive: false,
    searchLoading: false,
    searchResults: [],
    highlightItemId: null,

    // 분리 저장된 반품 사진 로컬 캐시 { [id]: { photos, photoMeta, version } } & 로딩 상태
    photoCache: {},
    photoLoading: {},
    openCommentIds: new Set(),
    todayPendingCount: 0,

    unsubscribe: null,
    unsubscribePending: null,
    unsubscribeDoneToday: null,
    initialized: false,
    listenersBound: false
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

  function isAdminUser() {
    const b = getBridge();
    if (!b || typeof b.getCurrentUser !== 'function') return false;
    const u = b.getCurrentUser();
    return !!(u && u.isAdmin === true);
  }

  function canEditReturns() {
    const b = getBridge();
    if (!b) return false;
    if (typeof b.canEditCategory === 'function') return b.canEditCategory('returns');
    return !!(typeof b.getCurrentUser === 'function' && b.getCurrentUser());
  }

  // 반품 사진 전체 화면 확대 뷰어 상태 (등급판정서와 동일한 확대·드래그 + 두 손가락 핀치 줌 지원)
  const retViewerState = {
    scale: 1,
    tx: 0,
    ty: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    lastTap: 0,
    pinchStartDist: 0,
    pinchStartScale: 1
  };

  function openPhotoViewer(title, src) {
    let modal = document.getElementById('retPhotoZoomModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'retPhotoZoomModal';
      modal.style.backgroundColor = 'rgba(2, 6, 23, 0.95)';
      modal.className = 'hidden fixed inset-0 z-[85] flex flex-col select-none';
      modal.innerHTML = `
        <div class="px-3 sm:px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div class="min-w-0">
            <p id="retZoomTitle" class="text-xs sm:text-sm font-extrabold text-white truncate">반품 사진</p>
            <p class="text-[10.5px] font-medium text-slate-400">더블 탭 · 두 손가락 · 버튼으로 확대 (최대 400%) · 드래그 이동</p>
          </div>
          <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button type="button" id="retZoomOutBtn" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-extrabold cursor-pointer">−</button>
            <span id="retZoomPct" class="text-xs font-extrabold text-slate-200 min-w-[42px] text-center">100%</span>
            <button type="button" id="retZoomInBtn" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-extrabold cursor-pointer">+</button>
            <button type="button" id="retZoomResetBtn" class="px-2.5 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer">원본</button>
            <button type="button" id="retZoomSaveBtn" class="px-3 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap">💾 저장</button>
            <button type="button" id="retZoomCloseBtn" class="w-8 h-8 rounded-lg bg-[#B30E2A] hover:bg-[#960B22] text-white text-sm font-extrabold cursor-pointer">✕</button>
          </div>
        </div>
        <div id="retZoomStage" class="flex-1 overflow-hidden flex items-center justify-center touch-none cursor-grab active:cursor-grabbing p-2">
          <img id="retZoomImg" src="" alt="반품 사진 확대" class="max-w-full max-h-full object-contain transition-transform duration-75" draggable="false" />
        </div>
        <div class="px-4 py-2 text-center border-t border-slate-800 shrink-0">
          <p class="text-[11px] font-semibold text-white/65">PC: 마우스 휠·버튼 확대 · 스마트폰: 두 손가락 벌리기 또는 더블 탭 확대</p>
        </div>
      `;
      document.body.appendChild(modal);

      const img = modal.querySelector('#retZoomImg');
      const stage = modal.querySelector('#retZoomStage');
      const pct = modal.querySelector('#retZoomPct');

      function applyTransform() {
        img.style.transform = `translate(${retViewerState.tx}px, ${retViewerState.ty}px) scale(${retViewerState.scale})`;
        pct.textContent = `${Math.round(retViewerState.scale * 100)}%`;
      }

      function setScale(next) {
        retViewerState.scale = Math.max(1, Math.min(4, next));
        if (retViewerState.scale <= 1) {
          retViewerState.tx = 0;
          retViewerState.ty = 0;
        }
        applyTransform();
      }

      modal.querySelector('#retZoomInBtn').addEventListener('click', function () { setScale(retViewerState.scale + 0.5); });
      modal.querySelector('#retZoomOutBtn').addEventListener('click', function () { setScale(retViewerState.scale - 0.5); });
      modal.querySelector('#retZoomResetBtn').addEventListener('click', function () { setScale(1); });
      modal.querySelector('#retZoomSaveBtn').addEventListener('click', function () {
        const b = getBridge();
        const imgSrc = img.src;
        const t = modal.querySelector('#retZoomTitle').textContent || '반품사진';
        if (b && typeof b.saveDataUrlImage === 'function') {
          b.saveDataUrlImage(imgSrc, t);
        }
      });
      modal.querySelector('#retZoomCloseBtn').addEventListener('click', function () {
        modal.classList.add('hidden');
      });

      // 두 손가락 핀치 줌 (스마트폰)
      function getTouchDist(touches) {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
      }
      stage.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          retViewerState.dragging = false;
          retViewerState.pinchStartDist = getTouchDist(e.touches);
          retViewerState.pinchStartScale = retViewerState.scale;
        }
      }, { passive: true });
      stage.addEventListener('touchmove', function (e) {
        if (e.touches.length === 2 && retViewerState.pinchStartDist > 0) {
          e.preventDefault();
          const dist = getTouchDist(e.touches);
          setScale(retViewerState.pinchStartScale * (dist / retViewerState.pinchStartDist));
        }
      }, { passive: false });
      stage.addEventListener('touchend', function (e) {
        if (e.touches.length < 2) {
          retViewerState.pinchStartDist = 0;
        }
      });

      // 더블 탭 확대 & 확대 상태 드래그 이동
      stage.addEventListener('pointerdown', function (e) {
        if (retViewerState.pinchStartDist > 0) return;
        const now = Date.now();
        if (now - retViewerState.lastTap < 280) {
          setScale(retViewerState.scale > 1.2 ? 1 : 2.2);
          retViewerState.lastTap = 0;
          return;
        }
        retViewerState.lastTap = now;
        if (retViewerState.scale <= 1) return;
        retViewerState.dragging = true;
        retViewerState.startX = e.clientX - retViewerState.tx;
        retViewerState.startY = e.clientY - retViewerState.ty;
        if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
      });

      stage.addEventListener('pointermove', function (e) {
        if (!retViewerState.dragging || retViewerState.pinchStartDist > 0) return;
        retViewerState.tx = e.clientX - retViewerState.startX;
        retViewerState.ty = e.clientY - retViewerState.startY;
        applyTransform();
      });

      stage.addEventListener('pointerup', function () { retViewerState.dragging = false; });
      stage.addEventListener('pointercancel', function () { retViewerState.dragging = false; });

      stage.addEventListener('wheel', function (e) {
        e.preventDefault();
        setScale(retViewerState.scale + (e.deltaY < 0 ? 0.35 : -0.35));
      }, { passive: false });

      modal._applyReset = function () {
        retViewerState.scale = 1;
        retViewerState.tx = 0;
        retViewerState.ty = 0;
        retViewerState.dragging = false;
        retViewerState.pinchStartDist = 0;
        applyTransform();
      };
    }

    modal.querySelector('#retZoomTitle').textContent = title || '반품 사진';
    modal.querySelector('#retZoomImg').src = src;
    if (typeof modal._applyReset === 'function') modal._applyReset();
    modal.classList.remove('hidden');
  }

  // =========================================================
  // 고객불만접수 처리대장 엑셀(.xlsx) 변환 (ExcelJS + 사진 삽입)
  // =========================================================
  let excelJsLoadPromise = null;
  function ensureExcelJsLoaded() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (excelJsLoadPromise) return excelJsLoadPromise;
    const urls = [
      'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
      'https://unpkg.com/exceljs@4.4.0/dist/exceljs.min.js'
    ];
    excelJsLoadPromise = new Promise(function (resolve, reject) {
      let idx = 0;
      function tryNext() {
        if (window.ExcelJS) {
          resolve(window.ExcelJS);
          return;
        }
        if (idx >= urls.length) {
          excelJsLoadPromise = null;
          reject(new Error('ExcelJS 라이브러리를 불러오지 못했습니다.'));
          return;
        }
        const s = document.createElement('script');
        s.src = urls[idx++];
        s.async = true;
        s.onload = function () {
          if (window.ExcelJS) resolve(window.ExcelJS);
          else tryNext();
        };
        s.onerror = function () {
          tryNext();
        };
        document.head.appendChild(s);
      }
      tryNext();
    });
    return excelJsLoadPromise;
  }

  function getImageNaturalSize(dataUrl) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.onload = function () {
        resolve({
          width: img.naturalWidth || img.width || 600,
          height: img.naturalHeight || img.height || 450
        });
      };
      img.onerror = function () {
        resolve({ width: 600, height: 450 });
      };
      img.src = dataUrl;
    });
  }

  function applyCellBorder(cell, styleObj) {
    cell.border = Object.assign({}, cell.border || {}, styleObj);
  }

  function formatMeatCheckText(meatType) {
    const isHanwoo = meatType === '한우';
    const isHandon = meatType === '한돈';
    return `${isHanwoo ? '☑' : '☐'} 한우    ${isHandon ? '☑' : '☐'} 한돈`;
  }

  function formatChannelCheckText(channel) {
    const isKakao = channel === '카카오채널';
    const isPhone = channel === '전화';
    return `${isKakao ? '☑' : '☐'} 카카오채널    ${isPhone ? '☑' : '☐'} 전화`;
  }

  // 사진 비율을 유지하면서 주어진 영역 안에 여백 낭비 없이 가장 콤팩트하게 배치할 위치 계산
  function computeCompactPhotoLayout(sizes, boxW, boxH, padOuter, gap) {
    const count = sizes.length;
    if (count === 0) return [];
    const candidatesMap = {
      1: [[1, 1]],
      2: [[2, 1], [1, 2]],
      3: [[3, 1], [2, 2], [1, 3]],
      4: [[2, 2], [4, 1]],
      5: [[3, 2], [2, 3]],
      6: [[3, 2], [2, 3]]
    };
    const candidates = candidatesMap[count] || [[3, 2]];
    let best = candidates[0];
    let bestArea = -1;

    candidates.forEach(function (pair) {
      const cols = pair[0];
      const rows = pair[1];
      const slotW = (boxW - padOuter * 2 - gap * (cols - 1)) / cols;
      const slotH = (boxH - padOuter * 2 - gap * (rows - 1)) / rows;
      if (slotW <= 0 || slotH <= 0) return;
      let area = 0;
      for (let i = 0; i < count; i++) {
        const nat = sizes[i];
        const sc = Math.min(slotW / nat.width, slotH / nat.height);
        area += (nat.width * sc) * (nat.height * sc);
      }
      if (area > bestArea) {
        bestArea = area;
        best = pair;
      }
    });

    const gridCols = best[0];
    const gridRows = best[1];
    const slotW = (boxW - padOuter * 2 - gap * (gridCols - 1)) / gridCols;
    const slotH = (boxH - padOuter * 2 - gap * (gridRows - 1)) / gridRows;
    const rects = [];

    for (let i = 0; i < count; i++) {
      const nat = sizes[i];
      const sc = Math.min(slotW / nat.width, slotH / nat.height);
      const drawW = Math.max(10, nat.width * sc);
      const drawH = Math.max(10, nat.height * sc);

      const gr = Math.floor(i / gridCols);
      const gc = i % gridCols;
      const isLastRow = gr === gridRows - 1;
      const rowCount = isLastRow ? (count - gr * gridCols) : gridCols;
      const rowStartX = padOuter + ((gridCols - rowCount) * (slotW + gap)) / 2;

      const slotLeft = rowStartX + gc * (slotW + gap);
      const slotTop = padOuter + gr * (slotH + gap);
      rects.push({
        x: slotLeft + (slotW - drawW) / 2,
        y: slotTop + (slotH - drawH) / 2,
        w: drawW,
        h: drawH
      });
    }
    return rects;
  }

  async function generateComplaintExcel(formData, photoDataUrls) {
    const ExcelJS = await ensureExcelJsLoaded();
    const isOfficeMode = formData.kind !== 'field';
    const workbook = new ExcelJS.Workbook();
    workbook.creator = '민속 반품관리';
    workbook.created = new Date();

    const ws = workbook.addWorksheet('고객불만접수 처리대장', {
      views: [{ showGridLines: true }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
      }
    });

    // 열 너비 설정 (A: 여백, B: 항목명, C~F: 본문/구분값, G: 간격, H~J: 결재란)
    const colWidths = [3, 21, 11, 11, 11, 11, 11, 5, 12, 13];
    colWidths.forEach(function (w, i) {
      ws.getColumn(i + 1).width = w;
    });

    // 행 높이 설정
    ws.getRow(1).height = 38;
    ws.getRow(2).height = 10;
    ws.getRow(3).height = 24;
    ws.getRow(4).height = 24;
    ws.getRow(5).height = 22;
    for (let r = 6; r <= 11; r++) {
      ws.getRow(r).height = 30;
    }
    const PHOTO_START_ROW = 12;
    const PHOTO_END_ROW = 27;
    const PHOTO_ROW_PT = 24;
    for (let r = PHOTO_START_ROW; r <= PHOTO_END_ROW; r++) {
      ws.getRow(r).height = PHOTO_ROW_PT;
    }

    const baseFont = { name: '맑은 고딕', size: 11, color: { argb: 'FF111827' } };
    const thinSide = { style: 'thin', color: { argb: 'FF334155' } };
    const medSide = { style: 'medium', color: { argb: 'FF0F172A' } };
    const labelFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };

    // 1. 제목 (B1:J1)
    ws.mergeCells('B1:J1');
    const titleCell = ws.getCell('B1');
    titleCell.value = isOfficeMode ? '고객불만 접수대장' : '고객불만접수 처리대장';
    titleCell.font = { name: '맑은 고딕', size: 18, bold: true, color: { argb: 'FF0F172A' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 2; c <= 10; c++) {
      applyCellBorder(ws.getCell(1, c), { bottom: { style: 'double', color: { argb: 'FF0F172A' } } });
    }

    // 2-1. 결재란 왼쪽 구분 / 접수경로 표 (B3:F4)
    const metaRows = [];
    if (isOfficeMode) {
      metaRows.push(['구분', formatMeatCheckText(formData.meatType)]);
      metaRows.push(['접수경로', formatChannelCheckText(formData.channel)]);
    } else if (formData.meatType) {
      metaRows.push(['구분', formatMeatCheckText(formData.meatType)]);
    }
    if (metaRows.length > 0) {
      const startMetaRow = 3;
      const endMetaRow = startMetaRow + metaRows.length - 1;
      metaRows.forEach(function (pair, idx) {
        const r = startMetaRow + idx;
        ws.mergeCells(r, 3, r, 6);
        const lbl = ws.getCell(r, 2);
        lbl.value = pair[0];
        lbl.font = { name: '맑은 고딕', size: 10, bold: true, color: { argb: 'FF111827' } };
        lbl.alignment = { horizontal: 'center', vertical: 'middle' };
        lbl.fill = labelFill;

        const val = ws.getCell(r, 3);
        val.value = pair[1];
        val.font = { name: '맑은 고딕', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
        val.alignment = { horizontal: 'center', vertical: 'middle' };

        for (let c = 2; c <= 6; c++) {
          ws.getCell(r, c).border = {
            top: r === startMetaRow ? medSide : thinSide,
            bottom: r === endMetaRow ? medSide : thinSide,
            left: c === 2 ? medSide : thinSide,
            right: c === 6 ? medSide : thinSide
          };
        }
      });
    }

    // 2-2. 결재란 (H3:J5)
    ws.mergeCells('H3:H5');
    ws.mergeCells('I4:I5');
    ws.mergeCells('J4:J5');

    const signTitle = ws.getCell('H3');
    signTitle.value = '결\n재';
    signTitle.font = { name: '맑은 고딕', size: 10, bold: true };
    signTitle.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    signTitle.fill = labelFill;

    const signMgr = ws.getCell('I3');
    signMgr.value = '담당';
    signMgr.font = { name: '맑은 고딕', size: 10, bold: true };
    signMgr.alignment = { horizontal: 'center', vertical: 'middle' };
    signMgr.fill = labelFill;

    const signHaccp = ws.getCell('J3');
    signHaccp.value = 'HACCP팀장';
    signHaccp.font = { name: '맑은 고딕', size: 10, bold: true };
    signHaccp.alignment = { horizontal: 'center', vertical: 'middle' };
    signHaccp.fill = labelFill;

    for (let r = 3; r <= 5; r++) {
      for (let c = 8; c <= 10; c++) {
        ws.getCell(r, c).border = {
          top: r === 3 ? medSide : thinSide,
          bottom: r === 5 ? medSide : thinSide,
          left: c === 8 ? medSide : thinSide,
          right: c === 10 ? medSide : thinSide
        };
      }
    }

    // 3. 본문 6개 항목 (6~11행)
    const rowsData = [
      [isOfficeMode ? '접수일' : '반품일', formData.returnDate || ''],
      ['제품명 및 중량', formData.productAndWeight || ''],
      ['거래처명', formData.vendor || ''],
      ['제품생산일', formData.prodDate || ''],
      [isOfficeMode ? '사유 및 제품상태' : '원인 및 제품상태', formData.reason || ''],
      ['조치내용', formData.action || '']
    ];

    rowsData.forEach(function (pair, idx) {
      const r = 6 + idx;
      ws.mergeCells(r, 3, r, 10);

      const lblCell = ws.getCell(r, 2);
      lblCell.value = pair[0];
      lblCell.font = Object.assign({}, baseFont, { bold: true });
      lblCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      lblCell.fill = labelFill;

      const valCell = ws.getCell(r, 3);
      valCell.value = pair[1];
      valCell.font = baseFont;
      valCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 };

      // 내용이 길면 행 높이 자동 여유 확보
      const textLen = String(pair[1] || '').length;
      if (textLen > 38) ws.getRow(r).height = 44;
    });

    // 4. 사진첨부 영역 (12~27행)
    ws.mergeCells(PHOTO_START_ROW, 2, PHOTO_END_ROW, 2);
    ws.mergeCells(PHOTO_START_ROW, 3, PHOTO_END_ROW, 10);

    const photoLbl = ws.getCell(PHOTO_START_ROW, 2);
    photoLbl.value = '사진첨부';
    photoLbl.font = Object.assign({}, baseFont, { bold: true });
    photoLbl.alignment = { horizontal: 'center', vertical: 'middle' };
    photoLbl.fill = labelFill;

    // 본문 표 전체 테두리 (B6:J27)
    for (let r = 6; r <= PHOTO_END_ROW; r++) {
      for (let c = 2; c <= 10; c++) {
        ws.getCell(r, c).border = {
          top: r === 6 ? medSide : thinSide,
          bottom: r === PHOTO_END_ROW ? medSide : thinSide,
          left: c === 2 ? medSide : thinSide,
          right: c === 10 ? medSide : thinSide
        };
      }
    }

    // 5. 선택된 사진들을 C12:J27 영역 안에 비율 유지해 콤팩트하게 딱 맞게 배치 (two-cell anchor)
    const validPhotos = (photoDataUrls || []).filter(function (u) {
      return typeof u === 'string' && u.startsWith('data:image/');
    }).slice(0, 6);

    if (validPhotos.length > 0) {
      const photoColsPx = colWidths.slice(2).map(function (w) { return Math.round(w * 7 + 5); });
      const totalBoxW = photoColsPx.reduce(function (a, b) { return a + b; }, 0); // ~635px
      const rowPx = PHOTO_ROW_PT * (96 / 72); // 32px per row
      const totalBoxH = (PHOTO_END_ROW - PHOTO_START_ROW + 1) * rowPx; // ~512px

      const pxToCol = function (xPx) {
        let rem = Math.max(0, Math.min(totalBoxW, xPx));
        let colIdx = 2; // Col C (0-based)
        for (let i = 0; i < photoColsPx.length; i++) {
          if (rem <= photoColsPx[i] || i === photoColsPx.length - 1) {
            return colIdx + Math.min(0.995, rem / photoColsPx[i]);
          }
          rem -= photoColsPx[i];
          colIdx++;
        }
        return colIdx;
      };
      const pxToRow = function (yPx) {
        const clamped = Math.max(0, Math.min(totalBoxH - 1, yPx));
        return (PHOTO_START_ROW - 1) + (clamped / rowPx);
      };

      const sizes = await Promise.all(validPhotos.map(getImageNaturalSize));
      const rects = computeCompactPhotoLayout(sizes, totalBoxW, totalBoxH, 10, 8);

      for (let i = 0; i < validPhotos.length; i++) {
        const dataUrl = validPhotos[i];
        const extMatch = /^data:image\/(png|jpeg|jpg|webp);base64,/i.exec(dataUrl);
        const ext = extMatch && extMatch[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
        const base64Part = dataUrl.split(',')[1] || '';
        if (!base64Part) continue;

        const rect = rects[i];
        const imgId = workbook.addImage({
          base64: base64Part,
          extension: ext
        });

        ws.addImage(imgId, {
          tl: { col: pxToCol(rect.x), row: pxToRow(rect.y) },
          br: { col: pxToCol(rect.x + rect.w), row: pxToRow(rect.y + rect.h) },
          editAs: 'oneCell'
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const safeVendor = String(formData.vendor || '반품').replace(/[\\/:*?"<>|]/g, '_').trim() || '반품';
    const meatPrefix = formData.meatType ? `_${formData.meatType}` : '';
    const datePart = String(formData.returnDate || formatFullDateDot(getTodayKey())).replace(/[\\/:*?"<>|]/g, '.');
    const filePrefix = isOfficeMode ? '고객불만_접수대장' : '고객불만접수_처리대장';
    const fileName = `${filePrefix}${meatPrefix}_${safeVendor}_${datePart}.xlsx`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return fileName;
  }

  // 고객불만 접수대장 / 처리대장 A4 1장 바로 인쇄 (엑셀 양식 그대로 + 사진 콤팩트 배치)
  async function printComplaintSheet(formData, photoDataUrls) {
    const isOfficeMode = formData.kind !== 'field';
    const docTitle = isOfficeMode ? '고객불만 접수대장' : '고객불만접수 처리대장';
    const validPhotos = (photoDataUrls || []).filter(function (u) {
      return typeof u === 'string' && u.startsWith('data:image/');
    }).slice(0, 6);

    const boxWMm = 142;
    const boxHMm = 136;
    let photoItemsHtml = '';
    if (validPhotos.length > 0) {
      const sizes = await Promise.all(validPhotos.map(getImageNaturalSize));
      const rects = computeCompactPhotoLayout(sizes, boxWMm, boxHMm, 3, 2.5);
      photoItemsHtml = validPhotos.map(function (src, idx) {
        const r = rects[idx];
        return `<img src="${src}" alt="첨부사진 ${idx + 1}" style="position:absolute;left:${r.x.toFixed(2)}mm;top:${r.y.toFixed(2)}mm;width:${r.w.toFixed(2)}mm;height:${r.h.toFixed(2)}mm;object-fit:contain;" />`;
      }).join('');
    }

    const metaTableHtml = isOfficeMode
      ? `
        <table class="meta-table">
          <tr>
            <th>구분</th>
            <td>${esc(formatMeatCheckText(formData.meatType))}</td>
          </tr>
          <tr>
            <th>접수경로</th>
            <td>${esc(formatChannelCheckText(formData.channel))}</td>
          </tr>
        </table>
      `
      : (formData.meatType
          ? `
            <table class="meta-table">
              <tr>
                <th>구분</th>
                <td>${esc(formatMeatCheckText(formData.meatType))}</td>
              </tr>
            </table>
          `
          : '<div></div>');

    const rowsHtml = [
      [isOfficeMode ? '접수일' : '반품일', formData.returnDate || ''],
      ['제품명 및 중량', formData.productAndWeight || ''],
      ['거래처명', formData.vendor || ''],
      ['제품생산일', formData.prodDate || ''],
      [isOfficeMode ? '사유 및 제품상태' : '원인 및 제품상태', formData.reason || ''],
      ['조치내용', formData.action || '']
    ].map(function (pair) {
      return `
        <tr>
          <th>${esc(pair[0])}</th>
          <td class="val-cell">${esc(pair[1])}</td>
        </tr>
      `;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>${esc(docTitle)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    color: #0F172A;
    font-family: 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    width: 100%;
    max-width: 182mm;
    margin: 0 auto;
  }
  .title-box {
    text-align: center;
    font-size: 19pt;
    font-weight: 800;
    letter-spacing: 0.12em;
    padding: 2mm 0 3.5mm;
    border-bottom: 3.5px double #0F172A;
    margin-bottom: 4mm;
  }
  .top-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6mm;
    margin-bottom: 4mm;
  }
  .meta-table {
    border-collapse: collapse;
    border: 1.5px solid #0F172A;
    font-size: 9.5pt;
  }
  .meta-table th {
    width: 24mm;
    background: #F3F4F6;
    border: 1px solid #334155;
    padding: 2mm 2.5mm;
    text-align: center;
    font-weight: 700;
  }
  .meta-table td {
    min-width: 62mm;
    border: 1px solid #334155;
    padding: 2mm 4mm;
    text-align: center;
    font-weight: 700;
    white-space: nowrap;
  }
  .sign-table {
    border-collapse: collapse;
    border: 1.5px solid #0F172A;
    font-size: 9pt;
  }
  .sign-table th {
    background: #F3F4F6;
    border: 1px solid #334155;
    font-weight: 700;
    text-align: center;
    padding: 1.5mm 2.5mm;
  }
  .sign-table td {
    border: 1px solid #334155;
    width: 22mm;
    height: 13mm;
  }
  .sign-table .sign-vert {
    width: 9mm;
    line-height: 1.5;
  }
  .main-table {
    width: 100%;
    border-collapse: collapse;
    border: 1.6px solid #0F172A;
    table-layout: fixed;
    font-size: 10.5pt;
  }
  .main-table th {
    width: 38mm;
    background: #F3F4F6;
    border: 1px solid #334155;
    text-align: center;
    font-weight: 700;
    padding: 2.8mm 2mm;
    vertical-align: middle;
  }
  .main-table td.val-cell {
    border: 1px solid #334155;
    padding: 2.8mm 4mm;
    vertical-align: middle;
    word-break: keep-all;
    overflow-wrap: break-word;
    line-height: 1.4;
    height: 10.5mm;
  }
  .photo-cell {
    border: 1px solid #334155;
    padding: 0;
    vertical-align: top;
    height: ${boxHMm}mm;
  }
  .photo-stage {
    position: relative;
    width: ${boxWMm}mm;
    height: ${boxHMm}mm;
    margin: 0 auto;
    overflow: hidden;
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="title-box">${esc(docTitle)}</div>
    <div class="top-row">
      ${metaTableHtml}
      <table class="sign-table">
        <tr>
          <th rowspan="2" class="sign-vert">결<br/>재</th>
          <th>담당</th>
          <th>HACCP팀장</th>
        </tr>
        <tr>
          <td></td>
          <td></td>
        </tr>
      </table>
    </div>
    <table class="main-table">
      ${rowsHtml}
      <tr>
        <th>사진첨부</th>
        <td class="photo-cell">
          <div class="photo-stage">${photoItemsHtml}</div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;

    let iframe = document.getElementById('retComplaintPrintFrame');
    if (iframe) iframe.remove();
    iframe = document.createElement('iframe');
    iframe.id = 'retComplaintPrintFrame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    const imgs = Array.from(doc.querySelectorAll('img'));
    await Promise.all(imgs.map(function (im) {
      if (im.complete) return Promise.resolve();
      return new Promise(function (resolve) {
        im.onload = resolve;
        im.onerror = resolve;
        setTimeout(resolve, 1500);
      });
    }));

    setTimeout(function () {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }, 150);
  }

  let currentExcelModalItem = null;
  let currentExcelModalPhotos = [];
  let currentExcelMeatType = '한우';
  let currentExcelChannel = '카카오채널';

  function openExcelExportModal(item) {
    if (!item) return;
    const b = getBridge();

    const showWithPhotos = function (photoList) {
      currentExcelModalItem = item;
      currentExcelModalPhotos = Array.isArray(photoList) ? photoList.slice() : [];
      const isOfficeItem = item.kind !== 'field';
      currentExcelMeatType = item.meatType === '한돈' ? '한돈' : (item.meatType === '한우' ? '한우' : '');
      currentExcelChannel = item.channel === '전화' ? '전화' : '카카오채널';

      let modal = document.getElementById('retExcelExportModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'retExcelExportModal';
        modal.className = 'hidden fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4';
        modal.innerHTML = `
          <form id="retExcelExportForm" class="w-full max-w-[540px] max-h-[92vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden" novalidate>
            <div class="px-5 py-3.5 border-b border-slate-100 flex items-start justify-between gap-2 shrink-0">
              <div>
                <h3 id="retExcelModalHeading" class="text-base font-extrabold text-slate-900">📊 고객불만 접수대장 엑셀 · 인쇄</h3>
                <p class="text-[11px] font-semibold text-slate-500 mt-0.5">아래 내용을 확인·보완한 뒤 엑셀(.xlsx) 저장 또는 바로 인쇄할 수 있습니다.</p>
              </div>
              <button type="button" id="retExcelCloseX" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold cursor-pointer shrink-0">✕</button>
            </div>

            <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              <!-- 엑셀 양식 상단 미리보기 (제목 + 구분/접수경로 + 결재란) -->
              <div class="rounded-2xl border border-slate-300 bg-slate-50/70 p-3 space-y-2">
                <div class="text-center pb-1.5 border-b-2 border-slate-800">
                  <span id="retExcelSheetTitlePreview" class="text-sm font-extrabold tracking-wide text-slate-900">고객불만 접수대장</span>
                  <span id="retExcelMeatBadgeSlot" class="ml-1.5 align-middle"></span>
                </div>
                <div class="flex items-start justify-between gap-2 flex-wrap">
                  <div id="retExcelMetaPreviewBox" class="space-y-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-[10px] font-extrabold text-slate-500 w-11">구분</span>
                      <div class="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 gap-0.5">
                        <button type="button" data-ret-excel-meat="한우" class="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition">한우</button>
                        <button type="button" data-ret-excel-meat="한돈" class="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition">한돈</button>
                      </div>
                    </div>
                    <div id="retExcelChannelRow" class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-[10px] font-extrabold text-slate-500 w-11">접수경로</span>
                      <div class="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 gap-0.5">
                        <button type="button" data-ret-excel-channel="카카오채널" class="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition">카카오채널</button>
                        <button type="button" data-ret-excel-channel="전화" class="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition">전화</button>
                      </div>
                    </div>
                  </div>
                  <table class="border-collapse text-[10px] font-bold text-slate-700 bg-white shrink-0">
                    <tr>
                      <td rowspan="2" class="border border-slate-400 bg-slate-100 px-1.5 py-1 text-center leading-tight">결<br/>재</td>
                      <td class="border border-slate-400 bg-slate-100 px-3 py-0.5 text-center">담당</td>
                      <td class="border border-slate-400 bg-slate-100 px-2.5 py-0.5 text-center">HACCP팀장</td>
                    </tr>
                    <tr>
                      <td class="border border-slate-400 h-7"></td>
                      <td class="border border-slate-400 h-7"></td>
                    </tr>
                  </table>
                </div>
              </div>

              <!-- 6개 표 항목 입력 -->
              <div class="space-y-2.5">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label id="retExcelDateLabel" for="retExcelReturnDate" class="block text-[11px] font-extrabold text-slate-700 mb-1">접수일</label>
                    <input id="retExcelReturnDate" type="text" placeholder="예: 2026.12.22" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                  </div>
                  <div>
                    <label for="retExcelProdDate" class="block text-[11px] font-extrabold text-slate-700 mb-1">제품생산일 <span class="text-slate-400 font-normal">(라벨 확인 후 입력)</span></label>
                    <input id="retExcelProdDate" type="text" placeholder="예: 2026.12.18" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                  </div>
                </div>

                <div>
                  <label for="retExcelProduct" class="block text-[11px] font-extrabold text-slate-700 mb-1">제품명 및 중량</label>
                  <input id="retExcelProduct" type="text" placeholder="예: 한우 안심(1++)(9) 0.25kg 또는 친한돈 삼겹(냉장) 1.94kg" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                </div>

                <div>
                  <label for="retExcelVendor" class="block text-[11px] font-extrabold text-slate-700 mb-1">거래처명</label>
                  <input id="retExcelVendor" type="text" placeholder="거래처명" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label id="retExcelReasonLabel" for="retExcelReason" class="block text-[11px] font-extrabold text-slate-700 mb-1">사유 및 제품상태</label>
                    <input id="retExcelReason" type="text" placeholder="예: 갈변, 근염, 농, 과지방" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                  </div>
                  <div>
                    <label for="retExcelAction" class="block text-[11px] font-extrabold text-slate-700 mb-1">조치내용</label>
                    <input id="retExcelAction" type="text" placeholder="예: 현장 폐기, 반품 폐기, 쿠폰 발행" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs sm:text-sm font-bold" />
                  </div>
                </div>
              </div>

              <!-- 첨부 사진 선택 영역 -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-extrabold text-slate-700">📷 엑셀·인쇄에 첨부할 사진 선택</span>
                  <span id="retExcelPhotoCountInfo" class="text-[11px] font-bold text-emerald-700"></span>
                </div>
                <div id="retExcelPhotoGrid" class="grid grid-cols-3 gap-2"></div>
              </div>

              <p id="retExcelError" class="hidden text-xs font-bold text-red-600"></p>
            </div>

            <div class="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 flex-wrap shrink-0">
              <button type="button" id="retExcelCancelBtn" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-extrabold cursor-pointer transition">취소</button>
              <button type="button" id="retExcelPrintBtn" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold shadow-sm cursor-pointer transition">🖨️ 바로 인쇄</button>
              <button type="submit" id="retExcelDownloadBtn" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm cursor-pointer transition">📥 엑셀(.xlsx) 다운로드</button>
            </div>
          </form>
        `;
        document.body.appendChild(modal);

        const closeModal = function () {
          modal.classList.add('hidden');
          currentExcelModalItem = null;
          currentExcelModalPhotos = [];
        };

        const syncExcelToggleButtons = function () {
          modal.querySelectorAll('[data-ret-excel-meat]').forEach(function (btn) {
            const active = btn.dataset.retExcelMeat === currentExcelMeatType;
            btn.className = 'px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition ' +
              (active ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900');
          });
          modal.querySelectorAll('[data-ret-excel-channel]').forEach(function (btn) {
            const active = btn.dataset.retExcelChannel === currentExcelChannel;
            btn.className = 'px-2 py-0.5 rounded-md text-[10.5px] font-extrabold cursor-pointer transition ' +
              (active ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900');
          });
          modal.querySelector('#retExcelMeatBadgeSlot').innerHTML = renderMeatTypeBadge(currentExcelMeatType);
        };
        modal._syncExcelToggleButtons = syncExcelToggleButtons;

        const collectExcelFormData = function () {
          const targetItem = currentExcelModalItem;
          const formData = {
            kind: targetItem && targetItem.kind === 'field' ? 'field' : 'office',
            meatType: currentExcelMeatType || '',
            channel: currentExcelChannel || '카카오채널',
            returnDate: modal.querySelector('#retExcelReturnDate').value.trim(),
            productAndWeight: modal.querySelector('#retExcelProduct').value.trim(),
            vendor: modal.querySelector('#retExcelVendor').value.trim(),
            prodDate: modal.querySelector('#retExcelProdDate').value.trim(),
            reason: modal.querySelector('#retExcelReason').value.trim(),
            action: modal.querySelector('#retExcelAction').value.trim()
          };
          const selectedUrls = [];
          modal.querySelectorAll('[data-ret-excel-photo-chk]').forEach(function (chk) {
            if (chk.checked) {
              const idx = Number(chk.dataset.retExcelPhotoChk);
              if (currentExcelModalPhotos[idx]) selectedUrls.push(currentExcelModalPhotos[idx]);
            }
          });
          return { formData: formData, selectedUrls: selectedUrls };
        };

        const saveExcelMemoFields = function (targetItem, formData) {
          const bridge = getBridge();
          const db = bridge ? bridge.getDb() : null;
          if (db && targetItem && targetItem.id) {
            db.collection(COLLECTION).doc(targetItem.id).update({
              excelProduct: formData.productAndWeight,
              excelProdDate: formData.prodDate
            }).catch(function () {});
          }
        };

        modal.querySelector('#retExcelCloseX').addEventListener('click', closeModal);
        modal.querySelector('#retExcelCancelBtn').addEventListener('click', closeModal);
        modal.addEventListener('click', function (e) {
          if (e.target === modal) closeModal();
        });
        modal.querySelectorAll('[data-ret-excel-meat]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            currentExcelMeatType = btn.dataset.retExcelMeat;
            syncExcelToggleButtons();
          });
        });
        modal.querySelectorAll('[data-ret-excel-channel]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            currentExcelChannel = btn.dataset.retExcelChannel;
            syncExcelToggleButtons();
          });
        });
        modal.querySelector('#retExcelPhotoGrid').addEventListener('change', function (e) {
          if (!e.target || e.target.dataset.retExcelPhotoChk == null) return;
          const lbl = e.target.closest('label');
          if (lbl) {
            lbl.classList.toggle('border-emerald-400', e.target.checked);
            lbl.classList.toggle('border-slate-200', !e.target.checked);
            lbl.classList.toggle('opacity-45', !e.target.checked);
          }
          const checkedCount = modal.querySelectorAll('[data-ret-excel-photo-chk]:checked').length;
          const infoEl = modal.querySelector('#retExcelPhotoCountInfo');
          if (infoEl) infoEl.textContent = `총 ${currentExcelModalPhotos.length}장 중 ${checkedCount}장 선택`;
        });

        modal.querySelector('#retExcelPrintBtn').addEventListener('click', function () {
          if (!currentExcelModalItem) return;
          const targetItem = currentExcelModalItem;
          const prtBtn = modal.querySelector('#retExcelPrintBtn');
          const errEl = modal.querySelector('#retExcelError');
          if (errEl) errEl.classList.add('hidden');
          const collected = collectExcelFormData();
          saveExcelMemoFields(targetItem, collected.formData);
          if (prtBtn) {
            prtBtn.disabled = true;
            prtBtn.textContent = '⏳ 인쇄 준비 중...';
          }
          printComplaintSheet(collected.formData, collected.selectedUrls)
            .catch(function (err) {
              console.error('접수대장 인쇄 오류:', err);
              if (errEl) {
                errEl.textContent = '인쇄 화면을 준비하는 중 오류가 발생했습니다.';
                errEl.classList.remove('hidden');
              }
            })
            .finally(function () {
              if (prtBtn) {
                prtBtn.disabled = false;
                prtBtn.textContent = '🖨️ 바로 인쇄';
              }
            });
        });

        modal.querySelector('#retExcelExportForm').addEventListener('submit', function (e) {
          e.preventDefault();
          if (!currentExcelModalItem) return;
          const targetItem = currentExcelModalItem;
          const bridge = getBridge();
          const dlBtn = modal.querySelector('#retExcelDownloadBtn');
          const errEl = modal.querySelector('#retExcelError');
          if (errEl) errEl.classList.add('hidden');

          const collected = collectExcelFormData();
          const formData = collected.formData;
          const selectedUrls = collected.selectedUrls;

          if (dlBtn) {
            dlBtn.disabled = true;
            dlBtn.textContent = '⏳ 엑셀 파일 생성 중...';
          }

          generateComplaintExcel(formData, selectedUrls)
            .then(function (fileName) {
              saveExcelMemoFields(targetItem, formData);
              if (bridge) bridge.showToast(`엑셀 파일이 다운로드되었습니다. (${fileName})`);
              closeModal();
            })
            .catch(function (err) {
              console.error('엑셀 변환 오류:', err);
              if (errEl) {
                errEl.textContent = '엑셀 파일 생성 중 오류가 발생했습니다. 네트워크 연결을 확인 후 다시 시도해 주세요.';
                errEl.classList.remove('hidden');
              }
            })
            .finally(function () {
              if (dlBtn) {
                dlBtn.disabled = false;
                dlBtn.textContent = '📥 엑셀(.xlsx) 다운로드';
              }
            });
        });
      }

      const meatLabel = item.meatType ? (item.meatType === '한돈' ? '친한돈' : '한우') : '';
      const defaultProduct = isOfficeItem
        ? (item.excelProduct || item.product || '')
        : (item.excelProduct || [meatLabel, item.memo, item.weight].filter(Boolean).join(' ').trim());
      const defaultAction = isOfficeItem ? (item.handling || '') : (item.officeComment || '');

      modal.querySelector('#retExcelModalHeading').textContent = isOfficeItem
        ? '📊 고객불만 접수대장 엑셀 · 인쇄'
        : '📊 고객불만접수 처리대장 엑셀 · 인쇄';
      modal.querySelector('#retExcelSheetTitlePreview').textContent = isOfficeItem
        ? '고객불만 접수대장'
        : '고객불만접수 처리대장';
      modal.querySelector('#retExcelDateLabel').textContent = isOfficeItem ? '접수일' : '반품일';
      modal.querySelector('#retExcelReasonLabel').textContent = isOfficeItem ? '사유 및 제품상태' : '원인 및 제품상태';
      modal.querySelector('#retExcelChannelRow').classList.toggle('hidden', !isOfficeItem);
      if (typeof modal._syncExcelToggleButtons === 'function') modal._syncExcelToggleButtons();

      modal.querySelector('#retExcelReturnDate').value = formatFullDateDot(item.dateKey);
      modal.querySelector('#retExcelProdDate').value = item.excelProdDate || '';
      modal.querySelector('#retExcelProduct').value = defaultProduct;
      modal.querySelector('#retExcelVendor').value = item.vendor || '';
      modal.querySelector('#retExcelReason').value = item.reason || '';
      modal.querySelector('#retExcelAction').value = defaultAction;
      modal.querySelector('#retExcelError').classList.add('hidden');

      const photoGrid = modal.querySelector('#retExcelPhotoGrid');
      const countInfo = modal.querySelector('#retExcelPhotoCountInfo');
      if (currentExcelModalPhotos.length === 0) {
        countInfo.textContent = '첨부된 사진 없음';
        photoGrid.innerHTML = '<div class="col-span-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-4 text-center text-[11px] font-bold text-slate-400">첨부된 사진이 없습니다. (사진 없이 양식만 변환 가능)</div>';
      } else {
        countInfo.textContent = `총 ${currentExcelModalPhotos.length}장 (체크된 사진만 삽입)`;
        photoGrid.innerHTML = currentExcelModalPhotos.map(function (src, idx) {
          return `
            <label class="relative rounded-xl overflow-hidden border-2 border-emerald-400 bg-slate-100 cursor-pointer block aspect-square">
              <img src="${src}" alt="첨부 사진 ${idx + 1}" class="w-full h-full object-cover" />
              <input type="checkbox" data-ret-excel-photo-chk="${idx}" checked class="absolute top-1.5 left-1.5 w-4 h-4 accent-emerald-600 cursor-pointer" />
              <span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9.5px] font-extrabold">#${idx + 1}</span>
            </label>
          `;
        }).join('');
      }

      modal.classList.remove('hidden');
    };

    const loaded = getItemLoadedPhotos(item);
    if (loaded) {
      showWithPhotos(loaded.photos);
    } else if (getItemPhotoCount(item) > 0) {
      if (b) b.showToast('엑셀 변환용 첨부 사진을 불러오는 중입니다...');
      loadItemPhotos(item.id, getItemVersion(item))
        .then(function (entry) {
          showWithPhotos(entry.photos || []);
        })
        .catch(function (err) {
          console.error('엑셀용 사진 로드 오류:', err);
          if (b) b.showToast('사진을 불러오지 못해 사진 없이 변환 창을 엽니다.');
          showWithPhotos([]);
        });
    } else {
      showWithPhotos([]);
    }
  }

  function copyText(text, msg) {
    const b = getBridge();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (b) b.showToast(msg || '복사되었습니다.');
      }).catch(function () {
        if (b) b.showToast('복사에 실패했습니다.');
      });
    }
  }

  function formatFullDateDot(dateKey) {
    const parts = String(dateKey || getTodayKey()).split('-');
    if (parts.length !== 3) return dateKey || '';
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }

  function formatPrintDateSpaced(dateKey) {
    const parts = String(dateKey || getTodayKey()).split('-');
    if (parts.length !== 3) return dateKey || '';
    return `${parts[0]}. ${parts[1]}. ${parts[2]}`;
  }

  // 반품요청서 A4 인쇄 실행 (반품요청서.hwp 원본 양식 그대로 · 사진 제외)
  function printReturnRequestSheet(data) {
    const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>반품요청서</title>
<style>
  @page { size: A4 portrait; margin: 22mm 24mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    color: #000;
    font-family: 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', sans-serif;
    -webkit-print-color-adjust: exact;
  }
  .sheet {
    width: 100%;
    min-height: 245mm;
    display: flex;
    flex-direction: column;
  }
  .title-wrap {
    text-align: center;
    margin-top: 12mm;
    margin-bottom: 26mm;
  }
  .title {
    display: inline-block;
    font-size: 25pt;
    font-weight: 700;
    letter-spacing: 0.45em;
    padding: 0 10mm 2.5mm 14mm;
    border-bottom: 4px double #000;
    line-height: 1.25;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 13mm;
    padding-left: 6mm;
  }
  .row {
    display: flex;
    align-items: flex-start;
    gap: 4mm;
    font-size: 16pt;
    line-height: 1.45;
  }
  .label-col {
    width: 58mm;
    flex-shrink: 0;
  }
  .label-main {
    display: flex;
    align-items: center;
    gap: 2.5mm;
  }
  .diamond {
    font-size: 17pt;
    line-height: 1;
  }
  .chars {
    display: inline-flex;
    justify-content: space-between;
    width: 40mm;
    font-weight: 500;
  }
  .sub-note {
    font-size: 10.5pt;
    padding-left: 6mm;
    margin-top: 1mm;
    letter-spacing: 0.05em;
  }
  .val {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    word-break: keep-all;
    overflow-wrap: break-word;
  }
  .footer {
    margin-top: 24mm;
    text-align: center;
    font-size: 20pt;
    font-weight: 600;
    letter-spacing: 0.14em;
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="title-wrap"><span class="title">반품요청서</span></div>
    <div class="rows">
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>업</span><span>체</span><span>상</span><span>호</span><span>명</span></span><span>:</span></div></div>
        <div class="val">${esc(data.vendor)}</div>
      </div>
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>요</span><span>청</span><span>일</span><span>자</span></span><span>:</span></div></div>
        <div class="val">${esc(data.date)}</div>
      </div>
      <div class="row">
        <div class="label-col">
          <div class="label-main"><span class="diamond">◇</span><span class="chars"><span>본</span><span>사</span><span>담</span><span>당</span><span>자</span></span><span>:</span></div>
          <div class="sub-note">( 통화 및 협의 유무 )</div>
        </div>
        <div class="val">${esc(data.manager)}</div>
      </div>
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>제</span><span>품</span></span><span>:</span></div></div>
        <div class="val">${esc(data.product)}</div>
      </div>
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>사</span><span>유</span></span><span>:</span></div></div>
        <div class="val">${esc(data.reason)}</div>
      </div>
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>회</span><span>수</span><span>일</span><span>자</span></span><span>:</span></div></div>
        <div class="val">${esc(data.pickup)}</div>
      </div>
      <div class="row">
        <div class="label-col"><div class="label-main"><span class="diamond">◇</span><span class="chars"><span>회</span><span>수</span><span>담</span><span>당</span><span>자</span></span><span>:</span></div></div>
        <div class="val">${esc(data.collector)}</div>
      </div>
    </div>
    <div class="footer">위와 같이 반품을 요청합니다.</div>
  </div>
</body>
</html>`;

    let iframe = document.getElementById('retPrintHiddenFrame');
    if (iframe) iframe.remove();
    iframe = document.createElement('iframe');
    iframe.id = 'retPrintHiddenFrame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(function () {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }, 180);
  }

  // 1번 시안: 반품요청서 인쇄 전 확인·보완 모달 (협의 유무 등 필요 시 입력 후 바로 A4 인쇄)
  function openReturnPrintModal(item) {
    if (!item) return;
    let modal = document.getElementById('retPrintConfirmModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'retPrintConfirmModal';
      modal.className = 'hidden fixed inset-0 z-[82] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4';
      modal.innerHTML = `
        <form id="retPrintConfirmForm" class="w-full max-w-[440px] max-h-[92vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden" novalidate>
          <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h3 class="text-sm font-extrabold text-slate-900">반품요청서 인쇄 확인</h3>
              <p class="text-[11px] font-medium text-slate-400 mt-0.5">협의 유무 등 필요한 항목만 보완 후 바로 A4 인쇄하세요</p>
            </div>
            <button type="button" id="retPrintCloseX" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 font-bold cursor-pointer shrink-0">✕</button>
          </div>
          <div class="p-4 space-y-2.5 text-xs overflow-y-auto">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">업체상호명</label>
                <input id="retPrtVendor" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none font-bold" />
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">요청일자</label>
                <input id="retPrtDate" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none font-bold" />
              </div>
            </div>
            <div>
              <label class="block text-[11px] font-bold text-slate-500 mb-1">본사담당자 (통화 및 협의 유무)</label>
              <div class="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                <input id="retPrtManager" type="text" class="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-slate-400 outline-none font-bold" />
                <button type="button" data-ret-prt-consult="협의완료" class="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer whitespace-nowrap">+ 협의완료</button>
                <button type="button" data-ret-prt-consult="통화완료" class="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer whitespace-nowrap">+ 통화완료</button>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">제품</label>
                <input id="retPrtProduct" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none font-bold" />
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">사유</label>
                <input id="retPrtReason" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none font-bold" />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[11px] font-bold text-slate-400 mb-1">회수일자 (빈칸 출력)</label>
                <input id="retPrtPickup" type="text" placeholder="빈칸 출력" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-slate-400 outline-none font-medium" />
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-400 mb-1">회수담당자 (빈칸 출력)</label>
                <input id="retPrtCollector" type="text" placeholder="빈칸 출력" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-slate-400 outline-none font-medium" />
              </div>
            </div>
          </div>
          <div class="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
            <button type="button" id="retPrintCancelBtn" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer">취소</button>
            <button type="submit" class="ms-primary-btn px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer">A4 인쇄하기</button>
          </div>
        </form>
      `;
      document.body.appendChild(modal);

      const closeModal = function () { modal.classList.add('hidden'); };
      modal.querySelector('#retPrintCloseX').addEventListener('click', closeModal);
      modal.querySelector('#retPrintCancelBtn').addEventListener('click', closeModal);
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
      modal.querySelectorAll('[data-ret-prt-consult]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const inp = modal.querySelector('#retPrtManager');
          const tag = btn.dataset.retPrtConsult;
          const base = inp.value.replace(/\s*\((협의완료|통화완료)\)\s*$/, '').trim();
          inp.value = base ? `${base} (${tag})` : tag;
        });
      });
      modal.querySelector('#retPrintConfirmForm').addEventListener('submit', function (e) {
        e.preventDefault();
        const payload = {
          vendor: modal.querySelector('#retPrtVendor').value.trim(),
          date: modal.querySelector('#retPrtDate').value.trim(),
          manager: modal.querySelector('#retPrtManager').value.trim(),
          product: modal.querySelector('#retPrtProduct').value.trim(),
          reason: modal.querySelector('#retPrtReason').value.trim(),
          pickup: modal.querySelector('#retPrtPickup').value.trim(),
          collector: modal.querySelector('#retPrtCollector').value.trim()
        };
        closeModal();
        printReturnRequestSheet(payload);
      });
    }

    modal.querySelector('#retPrtVendor').value = item.vendor || '';
    modal.querySelector('#retPrtDate').value = formatPrintDateSpaced(item.dateKey);
    modal.querySelector('#retPrtManager').value = item.authorName || '';
    modal.querySelector('#retPrtProduct').value = item.product || '';
    modal.querySelector('#retPrtReason').value = item.reason || '';
    modal.querySelector('#retPrtPickup').value = '';
    modal.querySelector('#retPrtCollector').value = '';
    modal.classList.remove('hidden');
  }

  function renderMeatTypeBadge(meatType) {
    if (meatType === '한우') {
      return '<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200/80 text-[#B30E2A] text-[10.5px] font-extrabold shrink-0">한우</span>';
    }
    if (meatType === '한돈') {
      return '<span class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-slate-700 text-[10.5px] font-bold shrink-0">한돈</span>';
    }
    return '';
  }

  function renderMeatTypeSelector(attrName, currentVal) {
    const cur = currentVal === '한돈' ? '한돈' : '한우';
    return `
      <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1 shrink-0">
        <button type="button" ${attrName}="한우" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${cur === '한우' ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">한우</button>
        <button type="button" ${attrName}="한돈" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${cur === '한돈' ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">한돈</button>
      </div>
    `;
  }

  function formatOfficeItemCopy(it) {
    const lines = [
      `<${it.channel || '카카오채널'}>`,
      `날짜:${formatShortDateDot(it.dateKey)}`,
      `업체:${it.vendor || ''}`
    ];
    if (it.meatType) lines.push(`구분:${it.meatType}`);
    lines.push(`제품:${it.product || ''}`);
    lines.push(`사유:${it.reason || ''}`);
    if (it.pickupDate) lines.push(`회수일자:${it.pickupDate}`);
    if (it.handling) lines.push(`조치내용:${it.handling}`);
    return lines.join('\n');
  }

  function getItemPhotoCount(it) {
    if (!it) return 0;
    if (Array.isArray(it.photos) && it.photos.length > 0) return it.photos.length;
    if (typeof it.photoCount === 'number' && it.photoCount > 0) return it.photoCount;
    return 0;
  }

  function getItemVersion(it) {
    if (!it) return 0;
    return Number(it.updatedAt || it.createdAt || 0);
  }

  function getItemLoadedPhotos(it) {
    if (!it) return null;
    if (Array.isArray(it.photos) && it.photos.length > 0) {
      return { photos: it.photos, photoMeta: Array.isArray(it.photoMeta) ? it.photoMeta : [] };
    }
    const cached = retState.photoCache[it.id];
    if (cached && Array.isArray(cached.photos)) {
      return cached;
    }
    return null;
  }

  function loadItemPhotos(itemId, expectedVersion) {
    const b = getBridge();
    const db = b ? b.getDb() : null;
    if (!db || !itemId) return Promise.reject(new Error('DB 연결 불가'));

    const existing = retState.photoCache[itemId];
    if (existing && Array.isArray(existing.photos)) {
      return Promise.resolve(existing);
    }

    retState.photoLoading[itemId] = true;
    render();

    return db.collection(PHOTO_COLLECTION).doc(itemId).get()
      .then(function (doc) {
        const d = doc.exists ? (doc.data() || {}) : {};
        const entry = {
          photos: Array.isArray(d.photos) ? d.photos : [],
          photoMeta: Array.isArray(d.photoMeta) ? d.photoMeta : [],
          version: Number(expectedVersion || d.updatedAt || d.createdAt || 0)
        };
        retState.photoCache[itemId] = entry;
        delete retState.photoLoading[itemId];
        render();
        return entry;
      })
      .catch(function (err) {
        delete retState.photoLoading[itemId];
        render();
        throw err;
      });
  }

  // 사진 분리 저장 (hanwooReturnPhotos 저장 실패 시 기존 본문 저장으로 자동 폴백 -> 사진 유실 0%)
  function saveSeparatedPhotosWithFallback(db, id, dateKey, createdAt, versionTs, photos, photoMeta) {
    if (!photos || photos.length === 0) {
      delete retState.photoCache[id];
      db.collection(PHOTO_COLLECTION).doc(id).delete().catch(function () {});
      return Promise.resolve({ separated: false });
    }

    return db.collection(PHOTO_COLLECTION).doc(id).set({
      id: id,
      dateKey: dateKey,
      createdAt: createdAt,
      updatedAt: versionTs,
      photos: photos,
      photoMeta: photoMeta
    })
      .then(function () {
        retState.photoCache[id] = {
          photos: photos,
          photoMeta: photoMeta,
          version: Number(versionTs || createdAt || 0)
        };
        return { separated: true };
      })
      .catch(function (err) {
        console.warn('hanwooReturnPhotos 분리 저장 폴백:', err);
        return { separated: false };
      });
  }

  function subscribeDate(dateKey) {
    if (typeof retState.unsubscribe === 'function') {
      retState.unsubscribe();
      retState.unsubscribe = null;
    }
    if (typeof retState.unsubscribePending === 'function') {
      retState.unsubscribePending();
      retState.unsubscribePending = null;
    }
    if (typeof retState.unsubscribeDoneToday === 'function') {
      retState.unsubscribeDoneToday();
      retState.unsubscribeDoneToday = null;
    }
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;

    const todayKey = getTodayKey();
    const isViewingToday = dateKey === todayKey;

    let dateDocs = {};
    let pendingDocs = {};
    let doneTodayDocs = {};

    function processSnapshot(snapshot) {
      const nowTs = Date.now();
      const map = {};
      const expiredIds = [];
      snapshot.forEach(function (doc) {
        const d = doc.data();
        if (!d || !d.id) return;
        if (d.createdAt && (nowTs - d.createdAt >= THIRTY_DAYS_MS)) {
          expiredIds.push(doc.id);
          return;
        }
        const cached = retState.photoCache[d.id];
        const docVer = getItemVersion(d);
        if (cached && cached.version && docVer && cached.version !== docVer) {
          delete retState.photoCache[d.id];
        }
        map[d.id] = d;
      });
      if (expiredIds.length > 0) {
        expiredIds.forEach(function (docId) {
          db.collection(COLLECTION).doc(docId).delete().catch(function () {});
          db.collection(PHOTO_COLLECTION).doc(docId).delete().catch(function () {});
          delete retState.photoCache[docId];
        });
      }
      return map;
    }

    function rebuildAndRender() {
      const merged = {};
      Object.keys(dateDocs).forEach(function (id) { merged[id] = dateDocs[id]; });
      if (isViewingToday) {
        // 오늘 화면에서는 이전 날짜 미완료 건(자동 이월)과 오늘 완료된 이월 건을 함께 표시
        Object.keys(pendingDocs).forEach(function (id) {
          const item = pendingDocs[id];
          if (item && (!item.dateKey || item.dateKey <= todayKey)) {
            merged[id] = item;
          }
        });
        Object.keys(doneTodayDocs).forEach(function (id) {
          const item = doneTodayDocs[id];
          if (item && (!item.dateKey || item.dateKey <= todayKey)) {
            merged[id] = item;
          }
        });
      }

      const off = [];
      const fld = [];
      Object.keys(merged).forEach(function (id) {
        const d = merged[id];
        if (!d) return;
        if (d.kind === 'field') fld.push(d);
        else off.push(d);
      });

      const sortFn = function (a, b) {
        const ad = a.done ? 1 : 0;
        const bd = b.done ? 1 : 0;
        if (ad !== bd) return ad - bd;
        return (b.createdAt || 0) - (a.createdAt || 0);
      };
      off.sort(sortFn);
      fld.sort(sortFn);

      retState.officeItems = off;
      retState.fieldItems = fld;
      if (isViewingToday) {
        retState.todayPendingCount =
          off.filter(function (x) { return !x.done; }).length +
          fld.filter(function (x) { return !x.done; }).length;
        if (b && typeof b.refreshSummaryBar === 'function') b.refreshSummaryBar();
      }
      render();
      if (retState.highlightItemId) {
        const targetId = retState.highlightItemId;
        retState.highlightItemId = null;
        scrollToReturnCard(targetId);
      }
    }

    retState.unsubscribe = db.collection(COLLECTION)
      .where('dateKey', '==', dateKey)
      .onSnapshot(function (snapshot) {
        dateDocs = processSnapshot(snapshot);
        rebuildAndRender();
      }, function (err) {
        console.error('hanwooReturns onSnapshot 오류:', err);
      });

    if (isViewingToday) {
      retState.unsubscribePending = db.collection(COLLECTION)
        .where('done', '==', false)
        .onSnapshot(function (snapshot) {
          pendingDocs = processSnapshot(snapshot);
          rebuildAndRender();
        }, function (err) {
          console.error('hanwooReturns pending onSnapshot 오류:', err);
        });

      retState.unsubscribeDoneToday = db.collection(COLLECTION)
        .where('doneDateKey', '==', todayKey)
        .onSnapshot(function (snapshot) {
          doneTodayDocs = processSnapshot(snapshot);
          rebuildAndRender();
        }, function (err) {
          console.error('hanwooReturns doneToday onSnapshot 오류:', err);
        });
    }
  }

  function pruneOldReturns() {
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;
    const cutoffTs = Date.now() - THIRTY_DAYS_MS;
    db.collection(COLLECTION).where('createdAt', '<', cutoffTs).get()
      .then(function (snap) {
        snap.forEach(function (doc) {
          db.collection(COLLECTION).doc(doc.id).delete().catch(function () {});
          db.collection(PHOTO_COLLECTION).doc(doc.id).delete().catch(function () {});
        });
      })
      .catch(function () {});

    db.collection(PHOTO_COLLECTION).where('createdAt', '<', cutoffTs).get()
      .then(function (snap) {
        snap.forEach(function (doc) {
          db.collection(PHOTO_COLLECTION).doc(doc.id).delete().catch(function () {});
        });
      })
      .catch(function () {});
  }

  function runVendorSearch() {
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;

    const q = (retState.searchQuery || '').trim();
    if (!q) {
      retState.searchActive = false;
      retState.searchResults = [];
      render();
      b.showToast('검색할 업체명을 입력해 주세요.');
      return;
    }

    const qLower = q.toLowerCase();
    retState.searchActive = true;
    retState.searchLoading = true;
    render();

    const nowTs = Date.now();
    const cutoffTs = nowTs - THIRTY_DAYS_MS;
    db.collection(COLLECTION).where('createdAt', '>=', cutoffTs).get()
      .then(function (snapshot) {
        const matched = [];
        snapshot.forEach(function (doc) {
          const d = doc.data();
          if (!d || !d.id) return;
          if (d.createdAt && (nowTs - d.createdAt >= THIRTY_DAYS_MS)) return;
          const vendorStr = String(d.vendor || '').toLowerCase();
          const productStr = String(d.product || '').toLowerCase();
          const memoStr = String(d.memo || '').toLowerCase();
          if (vendorStr.includes(qLower) || productStr.includes(qLower) || memoStr.includes(qLower)) {
            matched.push(d);
          }
        });
        matched.sort(function (a, b) {
          if ((a.dateKey || '') !== (b.dateKey || '')) {
            return (b.dateKey || '').localeCompare(a.dateKey || '');
          }
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        retState.searchResults = matched;
        retState.searchLoading = false;
        render();
      })
      .catch(function (err) {
        console.error('반품 업체 검색 오류:', err);
        retState.searchLoading = false;
        render();
        b.showToast('검색 중 오류가 발생했습니다.');
      });
  }

  function scrollToReturnCard(itemId) {
    if (!itemId) return;
    setTimeout(function () {
      const el = document.querySelector(`[data-ret-card-id="${itemId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-[#B30E2A]', 'ring-offset-2');
        setTimeout(function () {
          el.classList.remove('ring-2', 'ring-[#B30E2A]', 'ring-offset-2');
        }, 2400);
      }
    }, 160);
  }

  function handlePhotoFiles(files, targetKind) {
    const b = getBridge();
    if (!files || files.length === 0) return;
    const arr = Array.from(files).slice(0, 6);

    if (targetKind === 'office') retState.officeCompressing = true;
    else retState.fieldCompressing = true;
    render();

    Promise.all(arr.map(compressReturnImage))
      .then(function (results) {
        if (targetKind === 'office') {
          retState.officePhotos = retState.officePhotos.concat(results).slice(0, 6);
          retState.officeCompressing = false;
        } else {
          retState.fieldPhotos = retState.fieldPhotos.concat(results).slice(0, 6);
          retState.fieldCompressing = false;
        }
        render();
        if (b && results[0]) {
          b.showToast(`사진 ${results.length}장 압축 첨부 완료 (${formatBytes(results[0].origSize)} → ${formatBytes(results[0].compSize)})`);
        }
      })
      .catch(function (err) {
        console.error('반품 사진 압축 오류:', err);
        retState.officeCompressing = false;
        retState.fieldCompressing = false;
        render();
        if (b) b.showToast('사진 압축 중 오류가 발생했습니다.');
      });
  }

  function resetOfficeForm() {
    retState.officeFormOpen = false;
    retState.editingOfficeId = null;
    retState.channel = '카카오채널';
    retState.meatType = '한우';
    retState.vendor = '';
    retState.product = '';
    retState.reason = '';
    retState.pickupDate = '';
    retState.handling = '';
    retState.officePhotos = [];
  }

  function resetFieldForm() {
    retState.fieldFormOpen = false;
    retState.editingFieldId = null;
    retState.fieldMeatType = '한우';
    retState.fieldVendor = '';
    retState.fieldWeight = '';
    retState.fieldReason = '';
    retState.fieldMemo = '';
    retState.fieldPhotos = [];
  }

  function clearEditStatesOnDateChange() {
    if (retState.editingOfficeId) resetOfficeForm();
    if (retState.editingFieldId) resetFieldForm();
    retState.editingFieldComments = {};
  }

  function submitOfficeReturn() {
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user) return;

    const vendor = (retState.vendor || '').trim();
    const product = (retState.product || '').trim();
    if (!vendor || !product) {
      b.showToast('업체명과 제품명을 입력해 주세요.');
      return;
    }

    const now = Date.now();
    const photos = (retState.officePhotos || []).map(function (p) { return p.dataUrl; });
    const photoMeta = (retState.officePhotos || []).map(function (p) {
      return { origSize: p.origSize || 0, compSize: p.compSize || 0 };
    });

    if (retState.editingOfficeId) {
      const editId = retState.editingOfficeId;
      const existingOff = retState.officeItems.find(function (x) { return x.id === editId; });
      const origCreatedAt = (existingOff && existingOff.createdAt) || now;
      const origDateKey = (existingOff && existingOff.dateKey) || retState.selectedDate || getTodayKey();

      saveSeparatedPhotosWithFallback(db, editId, origDateKey, origCreatedAt, now, photos, photoMeta)
        .then(function (photoRes) {
          return db.collection(COLLECTION).doc(editId).update({
            channel: retState.channel || '카카오채널',
            meatType: retState.meatType === '한돈' ? '한돈' : '한우',
            vendor: vendor,
            product: product,
            reason: (retState.reason || '').trim(),
            pickupDate: (retState.pickupDate || '').trim(),
            handling: (retState.handling || '').trim(),
            photos: photoRes.separated ? [] : photos,
            photoCount: photos.length,
            photoMeta: photoMeta,
            photosSeparated: !!photoRes.separated,
            updatedBy: user.name,
            updatedAt: now
          });
        })
        .then(function () {
          resetOfficeForm();
          render();
          b.showToast('반품 접수 내역이 수정되었습니다.');
        })
        .catch(function (err) {
          console.error('사무실 반품 수정 오류:', err);
          b.showToast('수정 중 오류가 발생했습니다. 사진 용량을 줄여 다시 시도해 주세요.');
        });
      return;
    }

    const id = 'retoff_' + now + '_' + Math.random().toString(36).slice(2, 6);
    const targetDateKey = retState.selectedDate || getTodayKey();

    saveSeparatedPhotosWithFallback(db, id, targetDateKey, now, now, photos, photoMeta)
      .then(function (photoRes) {
        const payload = {
          id: id,
          kind: 'office',
          dateKey: targetDateKey,
          channel: retState.channel || '카카오채널',
          meatType: retState.meatType === '한돈' ? '한돈' : '한우',
          vendor: vendor,
          product: product,
          reason: (retState.reason || '').trim(),
          pickupDate: (retState.pickupDate || '').trim(),
          handling: (retState.handling || '').trim(),
          photos: photoRes.separated ? [] : photos,
          photoCount: photos.length,
          photoMeta: photoMeta,
          photosSeparated: !!photoRes.separated,
          authorName: user.name,
          createdAt: now,
          done: false,
          doneBy: null,
          doneAt: null
        };
        return db.collection(COLLECTION).doc(id).set(payload).then(function () { return payload; });
      })
      .then(function (payload) {
        resetOfficeForm();
        render();
        b.showToast('반품 접수 내역이 등록되었습니다.');
        if (typeof b.sendFcmPushForReturnsOfficeAdmins === 'function') {
          b.sendFcmPushForReturnsOfficeAdmins(
            `[반품접수] ${vendor} · ${product} (${payload.reason || '사유 확인'})`,
            user.name,
            { subTab: 'office', dateKey: payload.dateKey, id: payload.id }
          );
        }
      })
      .catch(function (err) {
        console.error('사무실 반품 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다. 사진 용량을 줄여 다시 시도해 주세요.');
      });
  }

  function submitFieldReturn() {
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    const user = b.getCurrentUser();
    if (!db || !user) return;

    const vendor = (retState.fieldVendor || '').trim();
    if (!vendor) {
      b.showToast('업체명을 입력해 주세요.');
      return;
    }

    const now = Date.now();
    const photos = (retState.fieldPhotos || []).map(function (p) { return p.dataUrl; });
    const photoMeta = (retState.fieldPhotos || []).map(function (p) {
      return { origSize: p.origSize || 0, compSize: p.compSize || 0 };
    });

    if (retState.editingFieldId) {
      const editId = retState.editingFieldId;
      const existingFld = retState.fieldItems.find(function (x) { return x.id === editId; });
      const origCreatedAt = (existingFld && existingFld.createdAt) || now;
      const origDateKey = (existingFld && existingFld.dateKey) || retState.selectedDate || getTodayKey();

      saveSeparatedPhotosWithFallback(db, editId, origDateKey, origCreatedAt, now, photos, photoMeta)
        .then(function (photoRes) {
          return db.collection(COLLECTION).doc(editId).update({
            meatType: retState.fieldMeatType === '한돈' ? '한돈' : '한우',
            vendor: vendor,
            weight: (retState.fieldWeight || '').trim(),
            reason: (retState.fieldReason || '').trim(),
            memo: (retState.fieldMemo || '').trim(),
            photos: photoRes.separated ? [] : photos,
            photoCount: photos.length,
            photoMeta: photoMeta,
            photosSeparated: !!photoRes.separated,
            updatedBy: user.name,
            updatedAt: now
          });
        })
        .then(function () {
          resetFieldForm();
          render();
          b.showToast('현장 반품 내역이 수정되었습니다.');
        })
        .catch(function (err) {
          console.error('현장 반품 수정 오류:', err);
          b.showToast('수정 중 오류가 발생했습니다.');
        });
      return;
    }

    const id = 'retfld_' + now + '_' + Math.random().toString(36).slice(2, 6);
    const targetDateKey = retState.selectedDate || getTodayKey();

    saveSeparatedPhotosWithFallback(db, id, targetDateKey, now, now, photos, photoMeta)
      .then(function (photoRes) {
        const payload = {
          id: id,
          kind: 'field',
          dateKey: targetDateKey,
          meatType: retState.fieldMeatType === '한돈' ? '한돈' : '한우',
          vendor: vendor,
          weight: (retState.fieldWeight || '').trim(),
          reason: (retState.fieldReason || '').trim(),
          memo: (retState.fieldMemo || '').trim(),
          photos: photoRes.separated ? [] : photos,
          photoCount: photos.length,
          photoMeta: photoMeta,
          photosSeparated: !!photoRes.separated,
          authorName: user.name,
          createdAt: now,
          officeComment: '',
          done: false,
          doneBy: null,
          doneAt: null
        };
        return db.collection(COLLECTION).doc(id).set(payload).then(function () { return payload; });
      })
      .then(function (payload) {
        resetFieldForm();
        render();
        b.showToast('현장 반품 중량/사진이 등록되었습니다.');
        if (typeof b.sendFcmPushForReturnsOfficeAdmins === 'function') {
          b.sendFcmPushForReturnsOfficeAdmins(
            `[현장 반품] ${vendor}${payload.weight ? ' (' + payload.weight + ')' : ''}${payload.reason ? ' · ' + payload.reason : ''} 사진 등록`,
            user.name,
            { subTab: 'field', dateKey: payload.dateKey, id: payload.id }
          );
        }
      })
      .catch(function (err) {
        console.error('현장 반품 저장 오류:', err);
        b.showToast('저장 중 오류가 발생했습니다.');
      });
  }

  function renderItemPhotosBlock(it) {
    if (!it) return '';
    const loaded = getItemLoadedPhotos(it);
    if (loaded && loaded.photos.length > 0) {
      return renderPhotoThumbs(loaded.photos, null, loaded.photoMeta);
    }
    const count = getItemPhotoCount(it);
    if (count <= 0) return '';
    if (retState.photoLoading[it.id]) {
      return `
        <div class="pt-1">
          <span class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-extrabold">
            ⏳ 첨부 사진 ${count}장 불러오는 중...
          </span>
        </div>
      `;
    }
    return `
      <div class="pt-1">
        <button
          type="button"
          data-ret-load-photos="${esc(it.id)}"
          data-ret-load-ver="${esc(String(getItemVersion(it)))}"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer transition"
        >
          <span>📷 첨부 사진 ${count}장 보기</span>
        </button>
      </div>
    `;
  }

  function renderReturnComments(it) {
    const b = getBridge();
    if (!b || typeof b.renderCommentsHtml !== 'function' || !it) return '';
    return b.renderCommentsHtml(it.comments, {
      scope: 'return',
      itemId: it.id,
      isOpen: retState.openCommentIds.has(it.id),
      readOnly: !canEditReturns()
    });
  }

  function findReturnItemById(id) {
    return (retState.officeItems || []).find(function (x) { return x.id === id; })
      || (retState.fieldItems || []).find(function (x) { return x.id === id; })
      || null;
  }

  function submitReturnComment(itemId) {
    const b = getBridge();
    if (!canEditReturns()) {
      if (b) b.showToast('반품관리 열람 전용 권한입니다.');
      return;
    }
    const db = b ? b.getDb() : null;
    const user = b ? b.getCurrentUser() : null;
    if (!db || !user || !itemId) return;
    const target = findReturnItemById(itemId);
    if (!target) return;
    const inp = document.querySelector(`[data-cmt-input="1"][data-cmt-scope="return"][data-cmt-id="${itemId}"]`);
    const text = inp ? inp.value.trim() : '';
    const draftPhoto = (typeof b.getCommentPhotoDraft === 'function') ? b.getCommentPhotoDraft('return', itemId) : null;
    if (!text && !draftPhoto) {
      b.showToast('댓글 내용 또는 사진을 입력해 주세요.');
      return;
    }
    if (inp) inp.value = '';
    if (typeof b.clearCommentPhotoDraft === 'function') b.clearCommentPhotoDraft('return', itemId);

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
        const fv = (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue)
          ? firebase.firestore.FieldValue.arrayUnion(cmt)
          : (Array.isArray(target.comments) ? target.comments.concat([cmt]) : [cmt]);
        return db.collection(COLLECTION).doc(itemId).update({ comments: fv }).then(function () { return cmt; });
      })
      .then(function (cmt) {
        b.showToast(cmt.photoId ? '사진 댓글이 등록되었습니다. (24시간 보관)' : '댓글이 등록되었습니다.');
        if (typeof b.sendFcmPushToAuthor === 'function') {
          const label = target.vendor ? ` · ${target.vendor}` : '';
          const pushBody = cmt.photoId ? (text ? `[사진] ${text}` : '[사진 첨부]') : text;
          b.sendFcmPushToAuthor(target.authorName, `[반품 댓글] ${user.name}${label}`, pushBody, user.name, {
            tab: 'returns',
            subTab: target.kind === 'field' ? 'field' : 'office',
            dateKey: target.dateKey || retState.selectedDate,
            id: target.id
          });
        }
      })
      .catch(function (err) {
        console.error('반품 댓글 저장 오류:', err);
        b.showToast('댓글 등록 중 오류가 발생했습니다.');
      });
  }

  function deleteReturnComment(itemId, cid) {
    const b = getBridge();
    if (!canEditReturns()) {
      if (b) b.showToast('반품관리 열람 전용 권한입니다.');
      return;
    }
    const db = b ? b.getDb() : null;
    const user = b ? b.getCurrentUser() : null;
    if (!db || !user || !itemId || !cid) return;
    const target = findReturnItemById(itemId);
    if (!target) return;
    const list = Array.isArray(target.comments) ? target.comments : [];
    const found = list.find(function (c) { return c.id === cid; });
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
      const next = list.filter(function (c) { return c.id !== cid; });
      db.collection(COLLECTION).doc(itemId).update({ comments: next })
        .then(function () { b.showToast('댓글이 삭제되었습니다.'); })
        .catch(function (err) {
          console.error('반품 댓글 삭제 오류:', err);
          b.showToast('댓글 삭제 중 오류가 발생했습니다.');
        });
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

  function renderPhotoThumbs(photos, removeAttrName, photoMeta) {
    if (!photos || photos.length === 0) return '';
    const metaList = Array.isArray(photoMeta) ? photoMeta : [];
    return `
      <div class="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
        ${photos.map(function (p, idx) {
          const isObj = typeof p === 'object' && p !== null;
          const src = isObj ? p.dataUrl : p;
          const m = isObj ? p : (metaList[idx] || null);
          const sizeBadge = (m && m.origSize && m.compSize)
            ? `<div class="px-1.5 py-0.5 bg-slate-900/75 text-white text-[9.5px] font-extrabold text-center truncate">${esc(formatBytes(m.origSize))} → ${esc(formatBytes(m.compSize))}</div>`
            : (m && m.compSize ? `<div class="px-1.5 py-0.5 bg-slate-900/75 text-white text-[9.5px] font-extrabold text-center truncate">${esc(formatBytes(m.compSize))}</div>` : '');
          return `
            <div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex flex-col">
              <div class="relative aspect-square w-full">
                <img src="${src}" data-ret-zoom-src="${src}" alt="첨부 사진" class="w-full h-full object-cover cursor-zoom-in" />
                ${removeAttrName ? `
                  <button type="button" ${removeAttrName}="${idx}" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white text-xs font-extrabold cursor-pointer">✕</button>
                ` : ''}
              </div>
              ${sizeBadge}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderCarryoverBadge(it) {
    const todayKey = getTodayKey();
    if (retState.selectedDate !== todayKey) return '';
    if (!it || !it.dateKey || it.dateKey >= todayKey) return '';
    const parts = String(it.dateKey).split('-').map(Number);
    if (parts.length !== 3) return '';
    return `<span class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-amber-700 text-[10.5px] font-bold">${parts[1]}/${parts[2]} 이월</span>`;
  }

  function renderSplitReturnSections(items, renderCardFn, emptyMsg) {
    if (!items || items.length === 0) {
      return `<div class="bg-white rounded-2xl border border-slate-200/80 py-10 px-4 text-center text-xs font-bold text-slate-400">${esc(emptyMsg)}</div>`;
    }
    const pendingList = items.filter(function (x) { return !x.done; });
    const doneList = items.filter(function (x) { return !!x.done; });
    const sections = [];
    if (pendingList.length > 0) {
      sections.push(`
        <div class="space-y-2.5">
          <div class="flex items-center gap-2 px-1">
            <span class="w-1.5 h-1.5 rounded-full bg-[#B30E2A]"></span>
            <span class="text-[11px] font-extrabold text-slate-600">처리 대기 ${pendingList.length}건</span>
            <div class="flex-1 h-px bg-slate-200/80"></div>
          </div>
          ${pendingList.map(renderCardFn).join('')}
        </div>
      `);
    }
    if (doneList.length > 0) {
      sections.push(`
        <div class="pt-1 space-y-2.5">
          <div class="flex items-center gap-2 px-1">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span class="text-[11px] font-bold text-slate-400">처리완료 ${doneList.length}건</span>
            <div class="flex-1 h-px bg-slate-200/80"></div>
          </div>
          ${doneList.map(renderCardFn).join('')}
        </div>
      `);
    }
    return `<div class="space-y-3.5">${sections.join('')}</div>`;
  }

  function renderOfficeTabHtml() {
    const b = getBridge();
    const curUser = b && typeof b.getCurrentUser === 'function' ? b.getCurrentUser() : null;
    const canEdit = canEditReturns();
    const isToday = retState.selectedDate === getTodayKey();

    const isEditingOffice = canEdit && !!retState.editingOfficeId;
    const showOfficeForm = canEdit && ((isToday && retState.officeFormOpen) || isEditingOffice);
    const officeToggleBarHtml = isToday && canEdit
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="text-xs font-extrabold text-slate-800">반품 접수</span>
            <span class="text-xs font-bold text-slate-400 tabular-nums">${retState.officeItems.length}건</span>
          </div>
          <button
            type="button"
            data-ret-toggle-office-form="1"
            class="px-3.5 py-1.5 rounded-xl ${showOfficeForm ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'ms-brand-btn bg-[#B30E2A] hover:bg-[#960B22] text-white shadow-xs'} text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
          >
            ${showOfficeForm ? '접기' : '+ 접수 등록'}
          </button>
        </div>
      `
      : '';

    const formHtml = !showOfficeForm ? '' : `
      <section id="retOfficeFormSection" class="bg-white rounded-2xl border ${isEditingOffice ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80'} shadow-sm p-3.5 sm:p-4 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h3 class="text-sm font-extrabold ${isEditingOffice ? 'text-blue-700' : 'text-slate-900'}">${isEditingOffice ? '✏️ 반품 접수 내역 수정 중' : '📞 반품 접수 등록 (업체 사진 · 양식)'}</h3>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${renderMeatTypeSelector('data-ret-meat-off', retState.meatType)}
            <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
              <button type="button" data-ret-channel="카카오채널" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${retState.channel === '카카오채널' ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600'}">&lt;카카오채널&gt;</button>
              <button type="button" data-ret-channel="전화" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${retState.channel === '전화' ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600'}">&lt;전화&gt;</button>
            </div>
            <button type="button" data-ret-cancel-edit-off="1" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-extrabold cursor-pointer transition">${isEditingOffice ? '취소' : '접기 ✕'}</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">업체</label>
            <input id="retVendorInput" type="text" value="${esc(retState.vendor)}" placeholder="예: 착한정육점(강태식)서울양천구" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs sm:text-sm font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">제품</label>
            <input id="retProductInput" type="text" value="${esc(retState.product)}" placeholder="예: 돈목살 2.5kg, 미후지" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs sm:text-sm font-bold" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">사유</label>
            <input id="retReasonInput" type="text" value="${esc(retState.reason)}" placeholder="예: 이자, 근출, 파손" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">조치내용</label>
            <input id="retHandlingInput" type="text" value="${esc(retState.handling)}" placeholder="예: 쿠폰 224g 발행완료, 반품회수" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold" />
          </div>
        </div>

        <div>
          <label class="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-extrabold cursor-pointer transition">
            <span>${retState.officeCompressing ? '⏳ 사진 자동 압축 중...' : '📷 업체 반품 사진 첨부 (여러 장 가능 · 자동 압축)'}</span>
            <input id="retOfficePhotoInput" type="file" accept="image/*" multiple ${retState.officeCompressing ? 'disabled' : ''} class="hidden" />
          </label>
          ${renderPhotoThumbs(retState.officePhotos, 'data-ret-rm-off-photo')}
        </div>

        <div class="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <span class="text-[11px] font-bold text-slate-400">${isEditingOffice ? '수정자' : '작성자'}: ${esc(curUser ? curUser.name : '')}</span>
          <div class="flex items-center gap-1.5">
            ${isEditingOffice ? `<button type="button" data-ret-cancel-edit-off="1" class="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer transition">취소</button>` : ''}
            <button type="button" data-ret-submit-office="1" class="px-4 py-2.5 rounded-xl ${isEditingOffice ? 'bg-blue-600 hover:bg-blue-700' : 'bg-[#B30E2A] hover:bg-[#960B22]'} text-white text-xs font-extrabold shadow-sm cursor-pointer transition">
              ${isEditingOffice ? '수정 저장' : '반품 접수 등록'}
            </button>
          </div>
        </div>
      </section>
    `;

    const renderOfficeCard = function (it) {
      const canDel = canEdit && ((curUser && it.authorName === curUser.name) || isAdminUser());
      const isEditingThis = retState.editingOfficeId === it.id;
      return `
        <article data-ret-card-id="${esc(it.id)}" class="bg-white rounded-2xl border ${isEditingThis ? 'border-slate-400 ring-2 ring-slate-200' : (it.done ? 'border-slate-200/70 opacity-75' : 'border-slate-200/90 hover:border-slate-300')} shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 space-y-3 transition">
          <div class="flex items-start justify-between gap-3 flex-wrap">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${renderMeatTypeBadge(it.meatType)}
                <h4 class="text-sm sm:text-[15px] font-extrabold text-slate-900 tracking-tight">${esc(it.vendor || '-')}</h4>
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-bold">${esc(it.channel || '카카오채널')}</span>
                ${renderCarryoverBadge(it)}
                ${it.done ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10.5px] font-extrabold">처리완료${it.doneBy ? ' · ' + esc(it.doneBy) : ''}</span>` : ''}
              </div>
              <p class="text-[11px] font-medium text-slate-400 tabular-nums">
                ${esc(it.authorName || '-')} · ${esc(formatDateTime(it.createdAt))}${it.updatedBy ? ` · 수정 ${esc(it.updatedBy)}` : ''}
              </p>
            </div>

            <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
              <button type="button" data-ret-print-off="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-extrabold cursor-pointer transition">인쇄</button>
              <button type="button" data-ret-excel-off="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">엑셀</button>
              ${canEdit ? `<button type="button" data-ret-edit-off="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">수정</button>` : ''}
              ${canEdit ? (!it.done
                ? `<button type="button" data-ret-done-off="${esc(it.id)}" class="ms-primary-btn px-3 py-1.5 rounded-xl text-white text-[11px] font-extrabold cursor-pointer transition">처리완료</button>`
                : `<button type="button" data-ret-undo-off="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer transition">완료 취소</button>`) : ''}
              ${canDel ? `<button type="button" data-ret-del="${esc(it.id)}" class="px-2 py-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 text-[11px] font-bold cursor-pointer transition">삭제</button>` : ''}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs sm:text-[13px]">
            <div class="flex items-baseline gap-2">
              <span class="text-slate-400 font-semibold shrink-0 w-14">제품</span>
              <span class="text-slate-800 font-semibold break-words">${esc(it.product || '-')}</span>
            </div>
            ${it.reason ? `
              <div class="flex items-baseline gap-2">
                <span class="text-slate-400 font-semibold shrink-0 w-14">사유</span>
                <span class="text-slate-800 font-semibold break-words">${esc(it.reason)}</span>
              </div>
            ` : ''}
            ${it.pickupDate ? `
              <div class="flex items-baseline gap-2">
                <span class="text-slate-400 font-semibold shrink-0 w-14">회수일</span>
                <span class="text-slate-700 font-semibold tabular-nums">${esc(it.pickupDate)}</span>
              </div>
            ` : ''}
            ${it.handling ? `
              <div class="flex items-baseline gap-2 sm:col-span-2">
                <span class="text-slate-400 font-semibold shrink-0 w-14">조치내용</span>
                <span class="text-[#B30E2A] font-bold break-words">${esc(it.handling)}</span>
              </div>
            ` : ''}
          </div>

          ${renderItemPhotosBlock(it)}
          ${renderReturnComments(it)}
        </article>
      `;
    };

    const listHtml = renderSplitReturnSections(
      retState.officeItems,
      renderOfficeCard,
      `${formatDateKo(retState.selectedDate)}에 등록된 반품 접수 내역이 없습니다.`
    );

    return officeToggleBarHtml + formHtml + listHtml;
  }

  function renderFieldTabHtml() {
    const b = getBridge();
    const curUser = b && typeof b.getCurrentUser === 'function' ? b.getCurrentUser() : null;
    const canEdit = canEditReturns();
    const isToday = retState.selectedDate === getTodayKey();

    const isEditingField = canEdit && !!retState.editingFieldId;
    const showFieldForm = canEdit && ((isToday && retState.fieldFormOpen) || isEditingField);
    const fieldToggleBarHtml = isToday && canEdit
      ? `
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="text-xs font-extrabold text-slate-800">반품처리</span>
            <span class="text-xs font-bold text-slate-400 tabular-nums">${retState.fieldItems.length}건</span>
          </div>
          <button
            type="button"
            data-ret-toggle-field-form="1"
            class="px-3.5 py-1.5 rounded-xl ${showFieldForm ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'ms-brand-btn bg-[#B30E2A] hover:bg-[#960B22] text-white shadow-xs'} text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
          >
            ${showFieldForm ? '접기' : '+ 현장 반품 등록'}
          </button>
        </div>
      `
      : '';

    const formHtml = !showFieldForm ? '' : `
      <section id="retFieldFormSection" class="bg-white rounded-2xl border ${isEditingField ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80'} shadow-sm p-3.5 sm:p-4 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-extrabold ${isEditingField ? 'text-blue-700' : 'text-slate-900'}">${isEditingField ? '✏️ 현장 반품 내역 수정 중' : '⚖️ 현장 반품 중량 측정 및 사진 등록'}</h3>
            <span class="text-[11px] font-bold text-slate-400">중량(kg) 숫자가 보이게 촬영</span>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${renderMeatTypeSelector('data-ret-meat-fld', retState.fieldMeatType)}
            <button type="button" data-ret-cancel-edit-field="1" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-extrabold cursor-pointer transition">${isEditingField ? '취소' : '접기 ✕'}</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">업체명</label>
            <input id="retFieldVendorInput" type="text" value="${esc(retState.fieldVendor)}" placeholder="예: 부남, 영양 숯불로, 썰다 옥계" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs sm:text-sm font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">중량 (kg/g)</label>
            <input id="retFieldWeightInput" type="text" value="${esc(retState.fieldWeight)}" placeholder="예: 1.28kg, 224g" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs sm:text-sm font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">사유</label>
            <input id="retFieldReasonInput" type="text" value="${esc(retState.fieldReason)}" placeholder="예: 이자, 근출, 파손, 오배송" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">현장 메모 (선택)</label>
            <input id="retFieldMemoInput" type="text" value="${esc(retState.fieldMemo)}" placeholder="예: 부남 반품입니다" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-medium" />
          </div>
        </div>

        <div>
          <label class="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-amber-400/70 bg-amber-50/50 hover:bg-amber-50 text-amber-900 text-xs font-extrabold cursor-pointer transition">
            <span>${retState.fieldCompressing ? '⏳ 사진 자동 압축 중...' : '📷 중량 · 라벨 사진 촬영/선택 (여러 장 가능 · 자동 압축)'}</span>
            <input id="retFieldPhotoInput" type="file" accept="image/*" multiple ${retState.fieldCompressing ? 'disabled' : ''} class="hidden" />
          </label>
          ${renderPhotoThumbs(retState.fieldPhotos, 'data-ret-rm-fld-photo')}
        </div>

        <div class="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <span class="text-[11px] font-bold text-slate-400">${isEditingField ? '수정자' : '등록자'}: ${esc(curUser ? curUser.name : '')}</span>
          <div class="flex items-center gap-1.5">
            ${isEditingField ? `<button type="button" data-ret-cancel-edit-field="1" class="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer transition">취소</button>` : ''}
            <button type="button" data-ret-submit-field="1" class="px-4 py-2.5 rounded-xl ${isEditingField ? 'bg-blue-600 hover:bg-blue-700' : 'bg-amber-500 hover:bg-amber-600'} text-white text-xs font-extrabold shadow-sm cursor-pointer transition">
              ${isEditingField ? '수정 저장' : '현장 중량/사진 등록'}
            </button>
          </div>
        </div>
      </section>
    `;

    const renderFieldCard = function (it) {
      const canDel = canEdit && ((curUser && it.authorName === curUser.name) || isAdminUser());
      const draftComment = retState.officeCommentDrafts[it.id] != null ? retState.officeCommentDrafts[it.id] : (it.officeComment || '');
      const isEditingThisField = canEdit && retState.editingFieldId === it.id;
      const isEditingComment = canEdit && !!retState.editingFieldComments[it.id];

      return `
        <article data-ret-card-id="${esc(it.id)}" class="bg-white rounded-2xl border ${isEditingThisField ? 'border-slate-400 ring-2 ring-slate-200' : (it.done ? 'border-slate-200/70 opacity-80' : 'border-slate-200/90 hover:border-slate-300')} shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 space-y-3 transition">
          <div class="flex items-start justify-between gap-3 flex-wrap">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${renderMeatTypeBadge(it.meatType)}
                <h4 class="text-sm sm:text-[15px] font-extrabold text-slate-900 tracking-tight">${esc(it.vendor || '-')}</h4>
                ${it.weight ? `<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-extrabold tabular-nums">${esc(it.weight)}</span>` : ''}
                ${renderCarryoverBadge(it)}
                ${it.done ? '<span class="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10.5px] font-extrabold">처리완료</span>' : '<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200/80 text-[#B30E2A] text-[10.5px] font-extrabold">대기</span>'}
              </div>
              <p class="text-[11px] font-medium text-slate-400 tabular-nums">${esc(it.authorName || '-')} · ${esc(formatDateTime(it.createdAt))}</p>
            </div>

            <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
              <button type="button" data-ret-excel-field="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">엑셀</button>
              ${canEdit ? `<button type="button" data-ret-edit-field="${esc(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition">수정</button>` : ''}
              ${canDel ? `<button type="button" data-ret-del="${esc(it.id)}" class="px-2 py-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 text-[11px] font-bold cursor-pointer transition">삭제</button>` : ''}
            </div>
          </div>

          ${(it.reason || it.memo) ? `
            <div class="space-y-1 text-xs sm:text-[13px] pt-2 border-t border-slate-100">
              ${it.reason ? `<p class="text-slate-800 font-semibold"><span class="text-slate-400 font-semibold mr-2">사유</span>${esc(it.reason)}</p>` : ''}
              ${it.memo ? `<p class="text-slate-600 font-medium"><span class="text-slate-400 font-semibold mr-2">메모</span>${esc(it.memo)}</p>` : ''}
            </div>
          ` : ''}

          ${renderItemPhotosBlock(it)}

          <!-- 사무실 처리 코멘트 & 처리완료 영역 -->
          <div class="pt-2.5 border-t border-slate-100 space-y-2">
            ${it.done ? (isEditingComment ? `
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <span class="text-xs font-extrabold text-slate-700">처리 지시 수정</span>
                <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <input
                    type="text"
                    data-ret-comment-input="${esc(it.id)}"
                    value="${esc(draftComment)}"
                    placeholder="처리 지시 입력 (예: 폐기, 재포장, 쿠폰 발행)"
                    class="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-300 bg-white focus:border-slate-500 outline-none text-xs font-bold"
                  />
                  <button
                    type="button"
                    data-ret-save-fld-comment="${esc(it.id)}"
                    class="ms-primary-btn px-3 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    저장
                  </button>
                  <button
                    type="button"
                    data-ret-cancel-fld-comment="${esc(it.id)}"
                    class="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    취소
                  </button>
                </div>
              </div>
            ` : `
              <div class="rounded-xl bg-emerald-50/60 border border-emerald-200/70 px-3 py-2.5 space-y-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <span class="text-xs font-bold text-emerald-800">처리완료 · ${esc(it.doneBy || '')} <span class="text-emerald-700/70 font-medium">(${esc(formatDateTime(it.doneAt))})</span></span>
                  ${canEdit ? `
                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-ret-edit-fld-comment="${esc(it.id)}"
                        class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-bold cursor-pointer transition"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        data-ret-undo-field="${esc(it.id)}"
                        class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-[11px] font-bold cursor-pointer transition"
                      >
                        완료 취소
                      </button>
                    </div>
                  ` : ''}
                </div>
                ${it.officeComment ? `<p class="text-xs sm:text-[13px] font-semibold text-slate-800">${esc(it.officeComment)}</p>` : ''}
              </div>
            `) : (canEdit ? `
              <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <input
                  type="text"
                  data-ret-comment-input="${esc(it.id)}"
                  value="${esc(draftComment)}"
                  placeholder="처리 지시 입력 (예: 폐기, 재포장, 쿠폰 발행)"
                  class="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-400 outline-none text-xs font-medium"
                />
                <button
                  type="button"
                  data-ret-complete-field="${esc(it.id)}"
                  class="ms-primary-btn px-3.5 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap shrink-0"
                >
                  처리완료
                </button>
              </div>
            ` : '')}
          </div>
          ${renderReturnComments(it)}
        </article>
      `;
    };

    const listHtml = renderSplitReturnSections(
      retState.fieldItems,
      renderFieldCard,
      `${formatDateKo(retState.selectedDate)}에 등록된 반품처리 내역이 없습니다.`
    );

    return fieldToggleBarHtml + formHtml + listHtml;
  }

  function render() {
    const container = document.getElementById('returnsTabPanel');
    if (!container) return;

    const b = getBridge();
    if (b && typeof b.canViewCategory === 'function' && !b.canViewCategory('returns')) {
      container.innerHTML = '';
      return;
    }

    const isOffice = retState.subTab === 'office';
    const isToday = retState.selectedDate === getTodayKey();
    const pendingOfficeCount = (retState.officeItems || []).filter(function (x) { return !x.done; }).length;
    const pendingFieldCount = (retState.fieldItems || []).filter(function (x) { return !x.done; }).length;

    const headerHtml = `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 space-y-2.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button type="button" data-ret-subtab="office" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isOffice ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <span>반품 접수</span>
              ${pendingOfficeCount > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${isOffice ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${pendingOfficeCount}</span>` : ''}
            </button>
            <button type="button" data-ret-subtab="field" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${!isOffice ? 'ms-subtab-active bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <span>반품처리</span>
              ${pendingFieldCount > 0 ? `<span class="ms-subtab-badge px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${!isOffice ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${pendingFieldCount}</span>` : ''}
            </button>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" data-ret-date-prev="1" class="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-extrabold flex items-center justify-center cursor-pointer shrink-0">‹</button>
            <input id="retDateInput" type="date" value="${esc(retState.selectedDate)}" class="w-[144px] shrink-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-800 outline-none focus:border-[#B30E2A]" />
            <button type="button" data-ret-date-next="1" class="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-extrabold flex items-center justify-center cursor-pointer shrink-0">›</button>
            <button type="button" data-ret-date-today="1" class="px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap ${isToday ? 'ms-subtab-active bg-[#B30E2A] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'}">오늘</button>
          </div>
        </div>

        <!-- 업체명 통합 검색 바 (반품 접수 + 반품처리 전체 조회) -->
        <div class="flex items-center gap-1.5 w-full">
          <input
            id="retSearchInput"
            type="text"
            value="${esc(retState.searchQuery)}"
            placeholder="업체명 검색 (최근 30일)..."
            class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold"
          />
          <button
            type="button"
            data-ret-search-run="1"
            class="ms-primary-btn px-3.5 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer transition shrink-0 whitespace-nowrap"
          >검색</button>
          ${retState.searchActive ? `
            <button
              type="button"
              data-ret-search-clear="1"
              class="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-extrabold cursor-pointer transition shrink-0"
              title="검색 닫기"
            >✕</button>
          ` : ''}
        </div>
      </section>
    `;

    const searchResultHtml = retState.searchActive
      ? `
        <section class="bg-white rounded-2xl border-2 border-slate-900/15 shadow-sm p-3.5 sm:p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs sm:text-sm font-extrabold text-slate-900">🔍 '${esc(retState.searchQuery)}' 검색 결과</span>
              <span class="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10.5px] font-extrabold">${retState.searchLoading ? '조회 중...' : `${retState.searchResults.length}건`}</span>
            </div>
            <button type="button" data-ret-search-clear="1" class="text-[11px] font-extrabold text-slate-500 hover:text-slate-800 cursor-pointer">검색 닫기 ✕</button>
          </div>
          ${retState.searchLoading
            ? '<p class="py-5 text-center text-xs font-bold text-slate-400">최근 30일 반품 내역을 검색 중입니다...</p>'
            : (retState.searchResults.length === 0
                ? '<p class="py-5 text-center text-xs font-bold text-slate-400">해당 업체의 최근 30일 반품 내역이 없습니다.</p>'
                : `
                  <div class="divide-y divide-slate-100">
                    ${retState.searchResults.map(function (it) {
                      const isFieldKind = it.kind === 'field';
                      const kindBadge = isFieldKind
                        ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">반품처리</span>'
                        : '<span class="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-extrabold shrink-0">반품 접수</span>';
                      const statusBadge = it.done
                        ? `<span class="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold shrink-0">✓ 처리완료${it.doneBy ? ' (' + esc(it.doneBy) + ')' : ''}</span>`
                        : '<span class="px-1.5 py-0.5 rounded-full bg-red-100 text-[#B30E2A] text-[10px] font-extrabold shrink-0">처리 대기</span>';
                      const pCount = getItemPhotoCount(it);
                      const photoBadge = pCount > 0
                        ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-extrabold shrink-0">📷 ${pCount}장</span>`
                        : '';
                      const summaryDetail = isFieldKind
                        ? [it.weight, it.reason, it.memo, it.officeComment ? '지시: ' + it.officeComment : ''].filter(Boolean).join(' · ')
                        : [it.product, it.reason, it.handling].filter(Boolean).join(' · ');

                      return `
                        <button
                          type="button"
                          data-ret-jump-id="${esc(it.id)}"
                          data-ret-jump-date="${esc(it.dateKey || '')}"
                          data-ret-jump-kind="${isFieldKind ? 'field' : 'office'}"
                          class="w-full text-left py-2.5 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div class="min-w-0 space-y-1">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="text-[11px] font-extrabold text-slate-500">${esc(formatShortDateDot(it.dateKey))}</span>
                              ${kindBadge}
                              ${renderMeatTypeBadge(it.meatType)}
                              <span class="text-xs sm:text-sm font-extrabold text-slate-900">${esc(it.vendor || '')}</span>
                              ${statusBadge}
                              ${photoBadge}
                            </div>
                            ${summaryDetail ? `<p class="text-[11px] font-semibold text-slate-500 truncate">${esc(summaryDetail)}</p>` : ''}
                          </div>
                          <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-extrabold shrink-0 whitespace-nowrap">이동 →</span>
                        </button>
                      `;
                    }).join('')}
                  </div>
                `)}
        </section>
      `
      : '';

    container.innerHTML = headerHtml + searchResultHtml + (isOffice ? renderOfficeTabHtml() : renderFieldTabHtml());
  }

  function bindEvents() {
    const container = document.getElementById('returnsTabPanel');
    if (!container || retState.listenersBound) return;
    retState.listenersBound = true;

    container.addEventListener('click', function (e) {
      if (e.target.closest('[data-ret-date-prev]')) {
        clearEditStatesOnDateChange();
        retState.selectedDate = shiftDateKey(retState.selectedDate, -1);
        subscribeDate(retState.selectedDate);
        return;
      }
      if (e.target.closest('[data-ret-date-next]')) {
        clearEditStatesOnDateChange();
        retState.selectedDate = shiftDateKey(retState.selectedDate, 1);
        subscribeDate(retState.selectedDate);
        return;
      }
      if (e.target.closest('[data-ret-date-today]')) {
        clearEditStatesOnDateChange();
        retState.selectedDate = getTodayKey();
        subscribeDate(retState.selectedDate);
        return;
      }

      const subBtn = e.target.closest('[data-ret-subtab]');
      if (subBtn) {
        retState.subTab = subBtn.dataset.retSubtab;
        render();
        return;
      }

      if (e.target.closest('[data-ret-search-run]')) {
        runVendorSearch();
        return;
      }

      if (e.target.closest('[data-ret-search-clear]')) {
        retState.searchQuery = '';
        retState.searchActive = false;
        retState.searchResults = [];
        render();
        return;
      }

      const jumpBtn = e.target.closest('[data-ret-jump-id]');
      if (jumpBtn) {
        const targetId = jumpBtn.dataset.retJumpId;
        const targetDate = jumpBtn.dataset.retJumpDate;
        const targetKind = jumpBtn.dataset.retJumpKind === 'field' ? 'field' : 'office';
        const sameDate = targetDate === retState.selectedDate;
        retState.subTab = targetKind;
        retState.searchActive = false;
        if (sameDate) {
          render();
          scrollToReturnCard(targetId);
        } else {
          retState.selectedDate = targetDate;
          retState.highlightItemId = targetId;
          subscribeDate(targetDate);
        }
        return;
      }

      if (e.target.closest('[data-ret-toggle-office-form]')) {
        if (!canEditReturns()) { const b = getBridge(); if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        if (retState.officeFormOpen || retState.editingOfficeId) {
          resetOfficeForm();
        } else {
          retState.officeFormOpen = true;
        }
        render();
        if (retState.officeFormOpen) {
          setTimeout(function () {
            const inp = document.getElementById('retVendorInput');
            if (inp) inp.focus();
          }, 40);
        }
        return;
      }

      if (e.target.closest('[data-ret-toggle-field-form]')) {
        if (!canEditReturns()) { const b = getBridge(); if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        if (retState.fieldFormOpen || retState.editingFieldId) {
          resetFieldForm();
        } else {
          retState.fieldFormOpen = true;
        }
        render();
        if (retState.fieldFormOpen) {
          setTimeout(function () {
            const inp = document.getElementById('retFieldVendorInput');
            if (inp) inp.focus();
          }, 40);
        }
        return;
      }

      const chBtn = e.target.closest('[data-ret-channel]');
      if (chBtn) {
        retState.channel = chBtn.dataset.retChannel;
        render();
        return;
      }

      const meatOffBtn = e.target.closest('[data-ret-meat-off]');
      if (meatOffBtn) {
        retState.meatType = meatOffBtn.dataset.retMeatOff === '한돈' ? '한돈' : '한우';
        render();
        return;
      }

      const meatFldBtn = e.target.closest('[data-ret-meat-fld]');
      if (meatFldBtn) {
        retState.fieldMeatType = meatFldBtn.dataset.retMeatFld === '한돈' ? '한돈' : '한우';
        render();
        return;
      }

      const excelOffBtn = e.target.closest('[data-ret-excel-off]');
      if (excelOffBtn) {
        const found = retState.officeItems.find(function (x) { return x.id === excelOffBtn.dataset.retExcelOff; });
        if (found) openExcelExportModal(found);
        return;
      }

      const excelFldBtn = e.target.closest('[data-ret-excel-field]');
      if (excelFldBtn) {
        const found = retState.fieldItems.find(function (x) { return x.id === excelFldBtn.dataset.retExcelField; });
        if (found) openExcelExportModal(found);
        return;
      }

      const cmtToggle = e.target.closest('[data-cmt-toggle="1"][data-cmt-scope="return"]');
      if (cmtToggle) {
        const id = cmtToggle.dataset.cmtId;
        if (retState.openCommentIds.has(id)) retState.openCommentIds.delete(id);
        else retState.openCommentIds.add(id);
        render();
        if (retState.openCommentIds.has(id)) {
          setTimeout(function () {
            const inp = document.querySelector(`[data-cmt-input="1"][data-cmt-scope="return"][data-cmt-id="${id}"]`);
            if (inp) inp.focus();
          }, 30);
        }
        return;
      }

      const cmtSubmit = e.target.closest('[data-cmt-submit="1"][data-cmt-scope="return"]');
      if (cmtSubmit) {
        submitReturnComment(cmtSubmit.dataset.cmtId);
        return;
      }

      const cmtDel = e.target.closest('[data-cmt-del="1"][data-cmt-scope="return"]');
      if (cmtDel) {
        deleteReturnComment(cmtDel.dataset.cmtId, cmtDel.dataset.cmtCid);
        return;
      }

      const loadPhotosBtn = e.target.closest('[data-ret-load-photos]');
      if (loadPhotosBtn) {
        const b = getBridge();
        const itemId = loadPhotosBtn.dataset.retLoadPhotos;
        const ver = Number(loadPhotosBtn.dataset.retLoadVer || 0);
        loadItemPhotos(itemId, ver).catch(function (err) {
          console.error('반품 사진 불러오기 오류:', err);
          if (b) b.showToast('사진을 불러오는 중 오류가 발생했습니다.');
        });
        return;
      }

      const zoomImg = e.target.closest('[data-ret-zoom-src]');
      if (zoomImg) {
        openPhotoViewer('반품 사진 확대', zoomImg.dataset.retZoomSrc);
        return;
      }

      const rmOffPhoto = e.target.closest('[data-ret-rm-off-photo]');
      if (rmOffPhoto) {
        const idx = Number(rmOffPhoto.dataset.retRmOffPhoto);
        retState.officePhotos.splice(idx, 1);
        render();
        return;
      }

      const rmFldPhoto = e.target.closest('[data-ret-rm-fld-photo]');
      if (rmFldPhoto) {
        const idx = Number(rmFldPhoto.dataset.retRmFldPhoto);
        retState.fieldPhotos.splice(idx, 1);
        render();
        return;
      }

      if (e.target.closest('[data-ret-submit-office]')) {
        if (!canEditReturns()) { const b = getBridge(); if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        submitOfficeReturn();
        return;
      }

      if (e.target.closest('[data-ret-cancel-edit-off]')) {
        resetOfficeForm();
        render();
        return;
      }

      const printOffBtn = e.target.closest('[data-ret-print-off]');
      if (printOffBtn) {
        const found = retState.officeItems.find(function (x) { return x.id === printOffBtn.dataset.retPrintOff; });
        if (found) openReturnPrintModal(found);
        return;
      }

      const editOffBtn = e.target.closest('[data-ret-edit-off]');
      if (editOffBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const found = retState.officeItems.find(function (x) { return x.id === editOffBtn.dataset.retEditOff; });
        if (found) {
          const openOfficeEdit = function (photoList, metaList) {
            retState.officeFormOpen = true;
            retState.editingOfficeId = found.id;
            retState.channel = found.channel || '카카오채널';
            retState.meatType = found.meatType === '한돈' ? '한돈' : '한우';
            retState.vendor = found.vendor || '';
            retState.product = found.product || '';
            retState.reason = found.reason || '';
            retState.pickupDate = found.pickupDate || '';
            retState.handling = found.handling || '';
            retState.officePhotos = (photoList || []).map(function (url, idx) {
              const m = Array.isArray(metaList) && metaList[idx] ? metaList[idx] : {};
              return { dataUrl: url, origSize: m.origSize || 0, compSize: m.compSize || 0 };
            });
            render();
            setTimeout(function () {
              const formEl = document.getElementById('retOfficeFormSection');
              if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 50);
          };

          const loaded = getItemLoadedPhotos(found);
          if (loaded) {
            openOfficeEdit(loaded.photos, loaded.photoMeta);
          } else if (getItemPhotoCount(found) > 0) {
            if (b) b.showToast('첨부 사진을 불러오는 중입니다...');
            loadItemPhotos(found.id, getItemVersion(found))
              .then(function (entry) {
                openOfficeEdit(entry.photos, entry.photoMeta);
              })
              .catch(function (err) {
                console.error('수정용 사진 로드 오류:', err);
                if (b) b.showToast('기존 사진을 불러오지 못해 수정 모드를 열지 못했습니다. 다시 시도해 주세요.');
              });
          } else {
            openOfficeEdit([], []);
          }
        }
        return;
      }

      if (e.target.closest('[data-ret-submit-field]')) {
        if (!canEditReturns()) { const b = getBridge(); if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        submitFieldReturn();
        return;
      }

      if (e.target.closest('[data-ret-cancel-edit-field]')) {
        resetFieldForm();
        render();
        return;
      }

      const editFldBtn = e.target.closest('[data-ret-edit-field]');
      if (editFldBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const found = retState.fieldItems.find(function (x) { return x.id === editFldBtn.dataset.retEditField; });
        if (found) {
          const openFieldEdit = function (photoList, metaList) {
            retState.fieldFormOpen = true;
            retState.editingFieldId = found.id;
            retState.fieldMeatType = found.meatType === '한돈' ? '한돈' : '한우';
            retState.fieldVendor = found.vendor || '';
            retState.fieldWeight = found.weight || '';
            retState.fieldReason = found.reason || '';
            retState.fieldMemo = found.memo || '';
            retState.fieldPhotos = (photoList || []).map(function (url, idx) {
              const m = Array.isArray(metaList) && metaList[idx] ? metaList[idx] : {};
              return { dataUrl: url, origSize: m.origSize || 0, compSize: m.compSize || 0 };
            });
            render();
            setTimeout(function () {
              const formEl = document.getElementById('retFieldFormSection');
              if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 50);
          };

          const loaded = getItemLoadedPhotos(found);
          if (loaded) {
            openFieldEdit(loaded.photos, loaded.photoMeta);
          } else if (getItemPhotoCount(found) > 0) {
            if (b) b.showToast('첨부 사진을 불러오는 중입니다...');
            loadItemPhotos(found.id, getItemVersion(found))
              .then(function (entry) {
                openFieldEdit(entry.photos, entry.photoMeta);
              })
              .catch(function (err) {
                console.error('수정용 사진 로드 오류:', err);
                if (b) b.showToast('기존 사진을 불러오지 못해 수정 모드를 열지 못했습니다. 다시 시도해 주세요.');
              });
          } else {
            openFieldEdit([], []);
          }
        }
        return;
      }

      const doneOffBtn = e.target.closest('[data-ret-done-off]');
      if (doneOffBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const id = doneOffBtn.dataset.retDoneOff;
        db.collection(COLLECTION).doc(id).update({
          done: true,
          doneBy: user.name,
          doneAt: Date.now(),
          doneDateKey: getTodayKey()
        }).then(function () {
          b.showToast(`반품 처리완료 (${user.name})`);
        });
        return;
      }

      const undoOffBtn = e.target.closest('[data-ret-undo-off]');
      if (undoOffBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        if (!db) return;
        const id = undoOffBtn.dataset.retUndoOff;
        const found = retState.officeItems.find(function (x) { return x.id === id; });
        const doUndo = function () {
          db.collection(COLLECTION).doc(id).update({
            done: false,
            doneBy: null,
            doneAt: null,
            doneDateKey: null
          }).then(function () {
            if (b) b.showToast('반품 처리완료가 취소되었습니다.');
          }).catch(function (err) {
            console.error('처리완료 취소 오류:', err);
            if (b) b.showToast('처리완료 취소 중 오류가 발생했습니다.');
          });
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '처리완료 취소',
            message: `${found && found.vendor ? '[' + found.vendor + ']\n' : ''}처리완료를 취소하고 미완료 상태로 되돌리시겠습니까?`,
            okText: '되돌리기',
            cancelText: '취소',
            onConfirm: doUndo
          });
        } else {
          doUndo();
        }
        return;
      }

      const completeFldBtn = e.target.closest('[data-ret-complete-field]');
      if (completeFldBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const id = completeFldBtn.dataset.retCompleteField;
        const comment = (retState.officeCommentDrafts[id] || '').trim();
        db.collection(COLLECTION).doc(id).update({
          officeComment: comment,
          done: true,
          doneBy: user.name,
          doneAt: Date.now(),
          doneDateKey: getTodayKey()
        }).then(function () {
          delete retState.officeCommentDrafts[id];
          b.showToast(`반품 처리완료 (${user.name})`);
        });
        return;
      }

      const undoFldBtn = e.target.closest('[data-ret-undo-field]');
      if (undoFldBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        if (!db) return;
        const id = undoFldBtn.dataset.retUndoField;
        const found = retState.fieldItems.find(function (x) { return x.id === id; });
        const doUndo = function () {
          db.collection(COLLECTION).doc(id).update({
            done: false,
            doneBy: null,
            doneAt: null,
            doneDateKey: null
          }).then(function () {
            delete retState.editingFieldComments[id];
            if (b) b.showToast('현장 반품 처리완료가 취소되었습니다.');
          }).catch(function (err) {
            console.error('현장 처리완료 취소 오류:', err);
            if (b) b.showToast('처리완료 취소 중 오류가 발생했습니다.');
          });
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '처리완료 취소',
            message: `${found && found.vendor ? '[' + found.vendor + ']\n' : ''}사무실 처리완료를 취소하고 처리 대기 상태로 되돌리시겠습니까?`,
            okText: '되돌리기',
            cancelText: '취소',
            onConfirm: doUndo
          });
        } else {
          doUndo();
        }
        return;
      }

      const editFldCommentBtn = e.target.closest('[data-ret-edit-fld-comment]');
      if (editFldCommentBtn) {
        if (!canEditReturns()) { const b = getBridge(); if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const id = editFldCommentBtn.dataset.retEditFldComment;
        const found = retState.fieldItems.find(function (x) { return x.id === id; });
        retState.editingFieldComments[id] = true;
        retState.officeCommentDrafts[id] = found ? (found.officeComment || '') : '';
        render();
        return;
      }

      const cancelFldCommentBtn = e.target.closest('[data-ret-cancel-fld-comment]');
      if (cancelFldCommentBtn) {
        const id = cancelFldCommentBtn.dataset.retCancelFldComment;
        delete retState.editingFieldComments[id];
        delete retState.officeCommentDrafts[id];
        render();
        return;
      }

      const saveFldCommentBtn = e.target.closest('[data-ret-save-fld-comment]');
      if (saveFldCommentBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const id = saveFldCommentBtn.dataset.retSaveFldComment;
        const comment = (retState.officeCommentDrafts[id] || '').trim();
        db.collection(COLLECTION).doc(id).update({
          officeComment: comment,
          doneBy: user.name,
          doneAt: Date.now()
        }).then(function () {
          delete retState.editingFieldComments[id];
          delete retState.officeCommentDrafts[id];
          render();
          b.showToast('처리 코멘트가 수정되었습니다.');
        }).catch(function (err) {
          console.error('코멘트 수정 오류:', err);
          b.showToast('코멘트 수정 중 오류가 발생했습니다.');
        });
        return;
      }

      const delBtn = e.target.closest('[data-ret-del]');
      if (delBtn) {
        const b = getBridge();
        if (!canEditReturns()) { if (b) b.showToast('반품관리 열람 전용 권한입니다.'); return; }
        const db = b ? b.getDb() : null;
        if (!db) return;
        const id = delBtn.dataset.retDel;
        const doDel = function () {
          db.collection(COLLECTION).doc(id).delete().then(function () {
            db.collection(PHOTO_COLLECTION).doc(id).delete().catch(function () {});
            delete retState.photoCache[id];
            if (retState.editingOfficeId === id) resetOfficeForm();
            if (retState.editingFieldId === id) resetFieldForm();
            delete retState.editingFieldComments[id];
            delete retState.officeCommentDrafts[id];
            if (b) b.showToast('삭제되었습니다.');
          });
        };
        if (b && typeof b.openConfirmModal === 'function') {
          b.openConfirmModal({
            title: '반품 내역 삭제',
            message: '이 반품 기록을 삭제하시겠습니까?',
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
      if (!e.target) return;
      if (e.target.id === 'retDateInput' && e.target.value) {
        clearEditStatesOnDateChange();
        retState.selectedDate = e.target.value;
        subscribeDate(retState.selectedDate);
        return;
      }
      if (e.target.id === 'retOfficePhotoInput') {
        handlePhotoFiles(e.target.files, 'office');
        e.target.value = '';
        return;
      }
      if (e.target.id === 'retFieldPhotoInput') {
        handlePhotoFiles(e.target.files, 'field');
        e.target.value = '';
      }
    });

    container.addEventListener('input', function (e) {
      if (!e.target) return;
      if (e.target.id === 'retSearchInput') retState.searchQuery = e.target.value;
      else if (e.target.id === 'retVendorInput') retState.vendor = e.target.value;
      else if (e.target.id === 'retProductInput') retState.product = e.target.value;
      else if (e.target.id === 'retReasonInput') retState.reason = e.target.value;
      else if (e.target.id === 'retPickupInput') retState.pickupDate = e.target.value;
      else if (e.target.id === 'retHandlingInput') retState.handling = e.target.value;
      else if (e.target.id === 'retFieldVendorInput') retState.fieldVendor = e.target.value;
      else if (e.target.id === 'retFieldWeightInput') retState.fieldWeight = e.target.value;
      else if (e.target.id === 'retFieldReasonInput') retState.fieldReason = e.target.value;
      else if (e.target.id === 'retFieldMemoInput') retState.fieldMemo = e.target.value;
      else if (e.target.dataset.retCommentInput) {
        retState.officeCommentDrafts[e.target.dataset.retCommentInput] = e.target.value;
      }
    });

    container.addEventListener('keydown', function (e) {
      if (e.target && e.target.id === 'retSearchInput' && e.key === 'Enter') {
        e.preventDefault();
        runVendorSearch();
        return;
      }
      if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.cmtInput === '1' && e.target.dataset.cmtScope === 'return') {
        e.preventDefault();
        submitReturnComment(e.target.dataset.cmtId);
      }
    });
  }

  function jumpToItem(dateKey, kind, itemId) {
    const targetKind = kind === 'field' ? 'field' : 'office';
    const targetDate = dateKey || getTodayKey();
    retState.subTab = targetKind;
    retState.searchActive = false;
    if (targetDate === retState.selectedDate) {
      render();
      if (itemId) scrollToReturnCard(itemId);
    } else {
      retState.selectedDate = targetDate;
      retState.highlightItemId = itemId || null;
      subscribeDate(targetDate);
    }
  }

  function jumpToTodayPending() {
    const today = getTodayKey();
    const pendingField = (retState.fieldItems || []).some(function (x) { return !x.done; });
    retState.subTab = pendingField ? 'field' : 'office';
    retState.searchActive = false;
    if (retState.selectedDate !== today) {
      retState.selectedDate = today;
      subscribeDate(today);
    } else {
      render();
    }
  }

  function init() {
    if (retState.initialized) return;
    retState.initialized = true;
    bindEvents();
    subscribeDate(retState.selectedDate);
    setTimeout(pruneOldReturns, 3000);
    render();
  }

  window.MinsokReturns = {
    init: init,
    render: render,
    getTodayPendingCount: function () { return retState.todayPendingCount || 0; },
    jumpToItem: jumpToItem,
    jumpToTodayPending: jumpToTodayPending
  };
})();
