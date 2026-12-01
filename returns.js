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
    editingOfficeId: null,
    channel: '카카오채널', // '카카오채널' | '전화'
    vendor: '',
    product: '',
    reason: '',
    pickupDate: '',
    handling: '',
    officePhotos: [], // [{ dataUrl, origSize, compSize }]
    officeCompressing: false,

    // 현장 저울/무게 등록 폼
    editingFieldId: null,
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

  function openPhotoViewer(title, src) {
    let modal = document.getElementById('retPhotoZoomModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'retPhotoZoomModal';
      modal.style.backgroundColor = 'rgba(2, 6, 23, 0.94)';
      modal.className = 'hidden fixed inset-0 z-[85] flex flex-col';
      modal.innerHTML = `
        <div class="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <p id="retZoomTitle" class="text-xs sm:text-sm font-extrabold text-white truncate">반품 사진</p>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" id="retZoomSaveBtn" class="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold cursor-pointer transition whitespace-nowrap">💾 사진 저장</button>
            <button type="button" id="retZoomCloseBtn" class="px-3 py-1.5 rounded-lg bg-[#B30E2A] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap">닫기 ✕</button>
          </div>
        </div>
        <div class="flex-1 overflow-auto flex items-center justify-center p-3">
          <img id="retZoomImg" src="" alt="반품 사진 확대" class="max-w-full max-h-full object-contain rounded-xl" />
        </div>
        <div class="px-4 py-2 text-center border-t border-slate-800 shrink-0">
          <p class="text-[11px] font-semibold text-white/65">PC·안드로이드: '💾 사진 저장' 클릭 · 아이폰: '💾 사진 저장' 후 이미지 저장 또는 사진 꾹 누르기</p>
        </div>
      `;
      document.body.appendChild(modal);
      modal.querySelector('#retZoomSaveBtn').addEventListener('click', function () {
        const b = getBridge();
        const imgSrc = modal.querySelector('#retZoomImg').src;
        const t = modal.querySelector('#retZoomTitle').textContent || '반품사진';
        if (b && typeof b.saveDataUrlImage === 'function') {
          b.saveDataUrlImage(imgSrc, t);
        }
      });
      modal.querySelector('#retZoomCloseBtn').addEventListener('click', function () {
        modal.classList.add('hidden');
      });
      modal.addEventListener('click', function (e) {
        if (e.target === modal) modal.classList.add('hidden');
      });
    }
    modal.querySelector('#retZoomTitle').textContent = title || '반품 사진';
    modal.querySelector('#retZoomImg').src = src;
    modal.classList.remove('hidden');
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

  function formatOfficeItemCopy(it) {
    const lines = [
      `<${it.channel || '카카오채널'}>`,
      `날짜:${formatShortDateDot(it.dateKey)}`,
      `업체:${it.vendor || ''}`,
      `제품:${it.product || ''}`,
      `사유:${it.reason || ''}`
    ];
    if (it.pickupDate) lines.push(`회수일자:${it.pickupDate}`);
    if (it.handling) lines.push(`처리방법:${it.handling}`);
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
    const b = getBridge();
    if (!b) return;
    const db = b.getDb();
    if (!db) return;

    retState.unsubscribe = db.collection(COLLECTION)
      .where('dateKey', '==', dateKey)
      .onSnapshot(function (snapshot) {
        const nowTs = Date.now();
        const off = [];
        const fld = [];
        const expiredIds = [];

        snapshot.forEach(function (doc) {
          const d = doc.data();
          if (!d || !d.id) return;
          if (d.createdAt && (nowTs - d.createdAt >= THIRTY_DAYS_MS)) {
            expiredIds.push(doc.id);
            return;
          }
          // 다른 기기에서 수정된 항목이면 로컬 사진 캐시 무효화
          const cached = retState.photoCache[d.id];
          const docVer = getItemVersion(d);
          if (cached && cached.version && docVer && cached.version !== docVer) {
            delete retState.photoCache[d.id];
          }
          if (d.kind === 'field') fld.push(d);
          else off.push(d);
        });

        if (expiredIds.length > 0) {
          expiredIds.forEach(function (docId) {
            db.collection(COLLECTION).doc(docId).delete().catch(function () {});
            db.collection(PHOTO_COLLECTION).doc(docId).delete().catch(function () {});
            delete retState.photoCache[docId];
          });
        }

        off.sort(function (a, b) {
          const ad = a.done ? 1 : 0;
          const bd = b.done ? 1 : 0;
          if (ad !== bd) return ad - bd;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });

        fld.sort(function (a, b) {
          const ad = a.done ? 1 : 0;
          const bd = b.done ? 1 : 0;
          if (ad !== bd) return ad - bd;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });

        retState.officeItems = off;
        retState.fieldItems = fld;
        if (dateKey === getTodayKey()) {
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
      }, function (err) {
        console.error('hanwooReturns onSnapshot 오류:', err);
      });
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
    retState.editingOfficeId = null;
    retState.channel = '카카오채널';
    retState.vendor = '';
    retState.product = '';
    retState.reason = '';
    retState.pickupDate = '';
    retState.handling = '';
    retState.officePhotos = [];
  }

  function resetFieldForm() {
    retState.editingFieldId = null;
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
          b.sendFcmPushForReturnsOfficeAdmins(`[반품접수] ${vendor} · ${product} (${payload.reason || '사유 확인'})`, user.name);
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
          b.sendFcmPushForReturnsOfficeAdmins(`[현장 반품] ${vendor}${payload.weight ? ' (' + payload.weight + ')' : ''}${payload.reason ? ' · ' + payload.reason : ''} 사진 등록`, user.name);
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
      isOpen: retState.openCommentIds.has(it.id)
    });
  }

  function findReturnItemById(id) {
    return (retState.officeItems || []).find(function (x) { return x.id === id; })
      || (retState.fieldItems || []).find(function (x) { return x.id === id; })
      || null;
  }

  function submitReturnComment(itemId) {
    const b = getBridge();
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
          b.sendFcmPushToAuthor(target.authorName, `[반품 댓글] ${user.name}${label}`, pushBody, user.name);
        }
      })
      .catch(function (err) {
        console.error('반품 댓글 저장 오류:', err);
        b.showToast('댓글 등록 중 오류가 발생했습니다.');
      });
  }

  function deleteReturnComment(itemId, cid) {
    const b = getBridge();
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

  function renderOfficeTabHtml() {
    const b = getBridge();
    const curUser = b && typeof b.getCurrentUser === 'function' ? b.getCurrentUser() : null;
    const isToday = retState.selectedDate === getTodayKey();

    const isEditingOffice = !!retState.editingOfficeId;
    const formHtml = `
      <section id="retOfficeFormSection" class="bg-white rounded-2xl border ${isEditingOffice ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80'} shadow-sm p-3.5 sm:p-4 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h3 class="text-sm font-extrabold ${isEditingOffice ? 'text-blue-700' : 'text-slate-900'}">${isEditingOffice ? '✏️ 반품 접수 내역 수정 중' : '📞 반품 접수 등록 (업체 사진 · 양식)'}</h3>
          <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button type="button" data-ret-channel="카카오채널" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${retState.channel === '카카오채널' ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600'}">&lt;카카오채널&gt;</button>
            <button type="button" data-ret-channel="전화" class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${retState.channel === '전화' ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600'}">&lt;전화&gt;</button>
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

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">사유</label>
            <input id="retReasonInput" type="text" value="${esc(retState.reason)}" placeholder="예: 이자, 근출, 파손" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">회수일자</label>
            <input id="retPickupInput" type="text" value="${esc(retState.pickupDate)}" placeholder="예: 26.12.02 또는 화요일" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-500 mb-1">처리방법</label>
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

    const listHtml = retState.officeItems.length === 0
      ? `<div class="bg-white rounded-2xl border border-slate-200/80 py-10 px-4 text-center text-xs font-bold text-slate-400">${esc(formatDateKo(retState.selectedDate))}에 등록된 반품 접수 내역이 없습니다.</div>`
      : retState.officeItems.map(function (it) {
          const canDel = (curUser && it.authorName === curUser.name) || isAdminUser();
          const isEditingThis = retState.editingOfficeId === it.id;
          return `
            <article data-ret-card-id="${esc(it.id)}" class="bg-white rounded-2xl border ${isEditingThis ? 'border-blue-400 ring-2 ring-blue-100' : (it.done ? 'border-emerald-300 bg-emerald-50/20 opacity-75' : 'border-slate-200/90')} shadow-sm p-3.5 sm:p-4 space-y-2.5 transition">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span class="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-extrabold">&lt;${esc(it.channel || '카카오채널')}&gt;</span>
                  <span class="text-xs font-extrabold text-slate-900">등록: ${esc(it.authorName || '-')}</span>
                  <span class="text-[11px] font-semibold text-slate-400">${esc(formatDateTime(it.createdAt))}</span>
                  ${it.updatedBy ? `<span class="text-[10.5px] font-semibold text-blue-600">(수정: ${esc(it.updatedBy)})</span>` : ''}
                  ${it.done ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">✓ 처리완료 (${esc(it.doneBy || '')})</span>` : ''}
                </div>
                <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <button type="button" data-ret-copy-off="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-900 text-[11px] font-extrabold cursor-pointer">복사</button>
                  <button type="button" data-ret-edit-off="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-extrabold cursor-pointer">수정</button>
                  ${!it.done ? `<button type="button" data-ret-done-off="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer">처리완료</button>` : ''}
                  ${canDel ? `<button type="button" data-ret-del="${esc(it.id)}" class="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-extrabold cursor-pointer">삭제</button>` : ''}
                </div>
              </div>

              <div class="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs sm:text-sm font-semibold text-slate-800 space-y-1 leading-relaxed">
                <p><span class="text-slate-500 font-bold">날짜:</span> ${esc(formatShortDateDot(it.dateKey))}</p>
                <p><span class="text-slate-500 font-bold">업체:</span> <strong class="text-slate-900">${esc(it.vendor)}</strong></p>
                <p><span class="text-slate-500 font-bold">제품:</span> ${esc(it.product)}</p>
                ${it.reason ? `<p><span class="text-slate-500 font-bold">사유:</span> ${esc(it.reason)}</p>` : ''}
                ${it.pickupDate ? `<p><span class="text-slate-500 font-bold">회수일자:</span> ${esc(it.pickupDate)}</p>` : ''}
                ${it.handling ? `<p><span class="text-slate-500 font-bold">처리방법:</span> <span class="text-[#B30E2A] font-extrabold">${esc(it.handling)}</span></p>` : ''}
              </div>

              ${renderItemPhotosBlock(it)}
              ${renderReturnComments(it)}
            </article>
          `;
        }).join('');

    return ((isToday || isEditingOffice) ? formHtml : '') + `<div class="space-y-3">${listHtml}</div>`;
  }

  function renderFieldTabHtml() {
    const b = getBridge();
    const curUser = b && typeof b.getCurrentUser === 'function' ? b.getCurrentUser() : null;
    const isToday = retState.selectedDate === getTodayKey();

    const isEditingField = !!retState.editingFieldId;
    const formHtml = `
      <section id="retFieldFormSection" class="bg-white rounded-2xl border ${isEditingField ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80'} shadow-sm p-3.5 sm:p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold ${isEditingField ? 'text-blue-700' : 'text-slate-900'}">${isEditingField ? '✏️ 현장 반품 내역 수정 중' : '⚖️ 현장 반품 중량 측정 및 사진 등록'}</h3>
          <span class="text-[11px] font-bold text-slate-400">중량(kg) 숫자가 보이게 촬영</span>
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

    const listHtml = retState.fieldItems.length === 0
      ? `<div class="bg-white rounded-2xl border border-slate-200/80 py-10 px-4 text-center text-xs font-bold text-slate-400">${esc(formatDateKo(retState.selectedDate))}에 등록된 현장 반품처리 내역이 없습니다.</div>`
      : retState.fieldItems.map(function (it) {
          const canDel = (curUser && it.authorName === curUser.name) || isAdminUser();
          const draftComment = retState.officeCommentDrafts[it.id] != null ? retState.officeCommentDrafts[it.id] : (it.officeComment || '');
          const isEditingThisField = retState.editingFieldId === it.id;
          const isEditingComment = !!retState.editingFieldComments[it.id];

          return `
            <article data-ret-card-id="${esc(it.id)}" class="bg-white rounded-2xl border ${isEditingThisField ? 'border-blue-400 ring-2 ring-blue-100' : (it.done ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200/90')} shadow-sm p-3.5 sm:p-4 space-y-2.5 transition">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                  <span class="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-extrabold">현장 측정</span>
                  <h4 class="text-sm sm:text-base font-extrabold text-slate-900">${esc(it.vendor)}</h4>
                  ${it.weight ? `<span class="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold">${esc(it.weight)}</span>` : ''}
                  ${it.done ? '<span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">✓ 처리완료</span>' : '<span class="px-2 py-0.5 rounded-full bg-red-100 text-[#B30E2A] text-[10px] font-extrabold">처리 대기</span>'}
                </div>
                <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <span class="text-[11px] font-bold text-slate-500">등록: ${esc(it.authorName || '-')} (${esc(formatDateTime(it.createdAt))})</span>
                  <button type="button" data-ret-edit-field="${esc(it.id)}" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-extrabold cursor-pointer">수정</button>
                  ${canDel ? `<button type="button" data-ret-del="${esc(it.id)}" class="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-extrabold cursor-pointer">삭제</button>` : ''}
                </div>
              </div>

              ${it.reason ? `<p class="text-xs font-bold text-slate-800 bg-amber-50/70 rounded-xl px-3 py-2 border border-amber-200/70"><span class="text-amber-800 font-extrabold">사유:</span> ${esc(it.reason)}</p>` : ''}
              ${it.memo ? `<p class="text-xs font-bold text-slate-700 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">${esc(it.memo)}</p>` : ''}

              ${renderItemPhotosBlock(it)}

              <!-- 사무실 처리 코멘트 & 처리완료 영역 -->
              <div class="pt-2.5 border-t border-slate-100 space-y-2">
                ${it.done ? (isEditingComment ? `
                  <div class="rounded-xl bg-emerald-50 border border-emerald-300 p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <span class="text-xs font-extrabold text-emerald-800">✏️ 처리 코멘트 수정 중</span>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      <input
                        type="text"
                        data-ret-comment-input="${esc(it.id)}"
                        value="${esc(draftComment)}"
                        placeholder="사무실 처리 지시 입력 (예: 폐기 처리, 재포장 후 출고, 쿠폰 발행)"
                        class="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-emerald-300 bg-white focus:border-emerald-600 outline-none text-xs font-bold"
                      />
                      <button
                        type="button"
                        data-ret-save-fld-comment="${esc(it.id)}"
                        class="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs cursor-pointer transition whitespace-nowrap shrink-0"
                      >
                        수정 저장
                      </button>
                      <button
                        type="button"
                        data-ret-cancel-fld-comment="${esc(it.id)}"
                        class="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-extrabold cursor-pointer transition whitespace-nowrap shrink-0"
                      >
                        취소
                      </button>
                    </div>
                  </div>
                ` : `
                  <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <span class="text-xs font-extrabold text-emerald-800">✅ 사무실 처리완료 · ${esc(it.doneBy || '')} (${esc(formatDateTime(it.doneAt))})</span>
                      <button
                        type="button"
                        data-ret-edit-fld-comment="${esc(it.id)}"
                        class="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-extrabold cursor-pointer transition"
                      >
                        수정
                      </button>
                    </div>
                    ${it.officeComment ? `<p class="text-xs sm:text-sm font-extrabold text-slate-900">처리 지시: ${esc(it.officeComment)}</p>` : ''}
                  </div>
                `) : `
                  <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                    <input
                      type="text"
                      data-ret-comment-input="${esc(it.id)}"
                      value="${esc(draftComment)}"
                      placeholder="사무실 처리 지시 입력 (예: 폐기 처리, 재포장 후 출고, 쿠폰 발행)"
                      class="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-emerald-600 outline-none text-xs font-bold"
                    />
                    <button
                      type="button"
                      data-ret-complete-field="${esc(it.id)}"
                      class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs cursor-pointer transition whitespace-nowrap shrink-0"
                    >
                      코멘트 저장 · 처리완료
                    </button>
                  </div>
                `}
              </div>
              ${renderReturnComments(it)}
            </article>
          `;
        }).join('');

    return ((isToday || isEditingField) ? formHtml : '') + `<div class="space-y-3">${listHtml}</div>`;
  }

  function render() {
    const container = document.getElementById('returnsTabPanel');
    if (!container) return;

    const isOffice = retState.subTab === 'office';
    const isToday = retState.selectedDate === getTodayKey();
    const pendingFieldCount = (retState.fieldItems || []).filter(function (x) { return !x.done; }).length;

    const headerHtml = `
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <h2 class="text-sm font-extrabold text-slate-900">↩️ 반품관리</h2>
            <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10.5px] font-bold">⏱️ 등록 후 1개월(30일) 자동 삭제</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" data-ret-date-prev="1" class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer">‹</button>
            <input id="retDateInput" type="date" value="${esc(retState.selectedDate)}" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-800 outline-none focus:border-[#B30E2A]" />
            <button type="button" data-ret-date-next="1" class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer">›</button>
            <button type="button" data-ret-date-today="1" class="px-2.5 py-1 rounded-lg border text-xs font-extrabold cursor-pointer ${isToday ? 'bg-[#B30E2A] text-white border-[#B30E2A]' : 'bg-white text-slate-700 border-slate-200'}">오늘</button>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button type="button" data-ret-subtab="office" class="px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${isOffice ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              📞 반품 접수 (${retState.officeItems.length})
            </button>
            <button type="button" data-ret-subtab="field" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${!isOffice ? 'bg-[#B30E2A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <span>⚖️ 현장 반품처리</span>
              ${pendingFieldCount > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${!isOffice ? 'bg-white text-[#B30E2A]' : 'bg-[#B30E2A] text-white'}">${pendingFieldCount}</span>` : ''}
            </button>
          </div>

          <!-- 업체명 통합 검색 바 (반품 접수 + 현장 반품처리 전체 조회) -->
          <div class="flex items-center gap-1.5 flex-1 min-w-[220px] sm:max-w-[340px]">
            <input
              id="retSearchInput"
              type="text"
              value="${esc(retState.searchQuery)}"
              placeholder="업체명 검색 (최근 30일 전체)..."
              class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 focus:bg-white focus:border-[#B30E2A] outline-none text-xs font-bold"
            />
            <button
              type="button"
              data-ret-search-run="1"
              class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer transition shrink-0 whitespace-nowrap"
            >🔍 검색</button>
            ${retState.searchActive ? `
              <button
                type="button"
                data-ret-search-clear="1"
                class="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-extrabold cursor-pointer transition shrink-0"
                title="검색 닫기"
              >✕</button>
            ` : ''}
          </div>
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
                        ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">현장 반품처리</span>'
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

      const chBtn = e.target.closest('[data-ret-channel]');
      if (chBtn) {
        retState.channel = chBtn.dataset.retChannel;
        render();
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
        submitOfficeReturn();
        return;
      }

      if (e.target.closest('[data-ret-cancel-edit-off]')) {
        resetOfficeForm();
        render();
        return;
      }

      const editOffBtn = e.target.closest('[data-ret-edit-off]');
      if (editOffBtn) {
        const b = getBridge();
        const found = retState.officeItems.find(function (x) { return x.id === editOffBtn.dataset.retEditOff; });
        if (found) {
          const openOfficeEdit = function (photoList, metaList) {
            retState.editingOfficeId = found.id;
            retState.channel = found.channel || '카카오채널';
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
        const found = retState.fieldItems.find(function (x) { return x.id === editFldBtn.dataset.retEditField; });
        if (found) {
          const openFieldEdit = function (photoList, metaList) {
            retState.editingFieldId = found.id;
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

      const copyBtn = e.target.closest('[data-ret-copy-off]');
      if (copyBtn) {
        const found = retState.officeItems.find(function (x) { return x.id === copyBtn.dataset.retCopyOff; });
        if (found) copyText(formatOfficeItemCopy(found), '반품 양식이 복사되었습니다.');
        return;
      }

      const doneOffBtn = e.target.closest('[data-ret-done-off]');
      if (doneOffBtn) {
        const b = getBridge();
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const id = doneOffBtn.dataset.retDoneOff;
        db.collection(COLLECTION).doc(id).update({
          done: true,
          doneBy: user.name,
          doneAt: Date.now()
        }).then(function () {
          b.showToast(`반품 처리완료 (${user.name})`);
        });
        return;
      }

      const completeFldBtn = e.target.closest('[data-ret-complete-field]');
      if (completeFldBtn) {
        const b = getBridge();
        const db = b ? b.getDb() : null;
        const user = b ? b.getCurrentUser() : null;
        if (!db || !user) return;
        const id = completeFldBtn.dataset.retCompleteField;
        const comment = (retState.officeCommentDrafts[id] || '').trim();
        db.collection(COLLECTION).doc(id).update({
          officeComment: comment,
          done: true,
          doneBy: user.name,
          doneAt: Date.now()
        }).then(function () {
          delete retState.officeCommentDrafts[id];
          b.showToast(`반품 처리완료 (${user.name})`);
        });
        return;
      }

      const editFldCommentBtn = e.target.closest('[data-ret-edit-fld-comment]');
      if (editFldCommentBtn) {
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
