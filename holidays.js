// 대한민국 공휴일(법정공휴일·대체공휴일·임시공휴일) 자동 연동 + 내장 백업 모듈
// - 실시간 연동: /api/holidays?year=YYYY (우주항공청 월력요항·관보 기반, 대체/임시공휴일 자동 반영)
// - 오프라인·장애 대비: 2025~2027 기본 공휴일 내장 백업 + 브라우저 localStorage 12시간 캐시
(function () {
  'use strict';

  const STORAGE_KEY = 'minsok_kr_holidays_cache_v1';
  const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12시간

  // 외부 서버 연결이 일시적으로 안 될 때도 공휴일이 유지되도록 기본 내장 백업 데이터 보유
  const BUILTIN_HOLIDAYS = {
    2025: {
      '2025-01-01': ['1월 1일'],
      '2025-01-27': ['임시공휴일'],
      '2025-01-28': ['설날 전날'],
      '2025-01-29': ['설날'],
      '2025-01-30': ['설날 다음 날'],
      '2025-03-01': ['3·1절'],
      '2025-03-03': ['대체공휴일(3·1절)'],
      '2025-05-05': ['어린이날', '부처님 오신 날'],
      '2025-05-06': ['대체공휴일(부처님 오신 날)'],
      '2025-06-03': ['임시공휴일(대통령선거)'],
      '2025-06-06': ['현충일'],
      '2025-08-15': ['광복절'],
      '2025-10-03': ['개천절'],
      '2025-10-05': ['추석 전날'],
      '2025-10-06': ['추석'],
      '2025-10-07': ['추석 다음 날'],
      '2025-10-08': ['대체공휴일(추석)'],
      '2025-10-09': ['한글날'],
      '2025-12-25': ['기독탄신일'],
    },
    2026: {
      '2026-01-01': ['1월 1일'],
      '2026-02-16': ['설날 전날'],
      '2026-02-17': ['설날'],
      '2026-02-18': ['설날 다음 날'],
      '2026-03-01': ['3·1절'],
      '2026-03-02': ['대체공휴일(3·1절)'],
      '2026-05-01': ['노동절'],
      '2026-05-05': ['어린이날'],
      '2026-05-24': ['부처님 오신 날'],
      '2026-05-25': ['대체공휴일(부처님 오신 날)'],
      '2026-06-03': ['전국동시지방선거'],
      '2026-06-06': ['현충일'],
      '2026-07-17': ['제헌절'],
      '2026-08-15': ['광복절'],
      '2026-08-17': ['대체공휴일(광복절)'],
      '2026-09-24': ['추석 전날'],
      '2026-09-25': ['추석'],
      '2026-09-26': ['추석 다음 날'],
      '2026-10-03': ['개천절'],
      '2026-10-05': ['대체공휴일(개천절)'],
      '2026-10-09': ['한글날'],
      '2026-12-25': ['기독탄신일'],
    },
    2027: {
      '2027-01-01': ['1월 1일'],
      '2027-02-06': ['설날 전날'],
      '2027-02-07': ['설날'],
      '2027-02-08': ['설날 다음 날'],
      '2027-02-09': ['대체공휴일(설날)'],
      '2027-03-01': ['3·1절'],
      '2027-05-01': ['노동절'],
      '2027-05-03': ['대체공휴일(노동절)'],
      '2027-05-05': ['어린이날'],
      '2027-05-13': ['부처님 오신 날'],
      '2027-06-06': ['현충일'],
      '2027-07-17': ['제헌절'],
      '2027-07-19': ['대체공휴일(제헌절)'],
      '2027-08-15': ['광복절'],
      '2027-08-16': ['대체공휴일(광복절)'],
      '2027-09-14': ['추석 전날'],
      '2027-09-15': ['추석'],
      '2027-09-16': ['추석 다음 날'],
      '2027-10-03': ['개천절'],
      '2027-10-04': ['대체공휴일(개천절)'],
      '2027-10-09': ['한글날'],
      '2027-10-11': ['대체공휴일(한글날)'],
      '2027-12-25': ['기독탄신일'],
      '2027-12-27': ['대체공휴일(기독탄신일)'],
    },
  };

  // 연도별 공휴일 맵: { [year]: { 'YYYY-MM-DD': string[] } }
  const yearDataMap = {};
  const inflightMap = {};
  const fetchedThisSession = {};
  const listeners = [];

  function readStorageCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeStorageCache(cacheObj) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cacheObj));
    } catch (e) {
      // ignore quota/private mode errors
    }
  }

  function normalizeYearMap(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object') return out;
    Object.keys(rawMap).forEach(function (dateKey) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      const val = rawMap[dateKey];
      if (Array.isArray(val) && val.length > 0) {
        out[dateKey] = val.map(function (s) { return String(s || '').trim(); }).filter(Boolean);
      } else if (typeof val === 'string' && val.trim()) {
        out[dateKey] = [val.trim()];
      }
    });
    return out;
  }

  function hydrateInitialData() {
    // 1) 내장 백업 적재
    Object.keys(BUILTIN_HOLIDAYS).forEach(function (yr) {
      yearDataMap[String(yr)] = normalizeYearMap(BUILTIN_HOLIDAYS[yr]);
    });
    // 2) 브라우저 캐시 덮어쓰기 (최신 대체·임시공휴일 우선)
    const cache = readStorageCache();
    Object.keys(cache).forEach(function (yr) {
      const entry = cache[yr];
      if (entry && entry.holidays && Object.keys(entry.holidays).length > 0) {
        yearDataMap[String(yr)] = normalizeYearMap(entry.holidays);
      }
    });
  }

  function notifyListeners() {
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (e) {
        // ignore listener error
      }
    });
  }

  function onUpdate(fn) {
    if (typeof fn === 'function' && listeners.indexOf(fn) === -1) {
      listeners.push(fn);
    }
  }

  function shortenHolidayName(rawName) {
    const name = String(rawName || '').trim();
    if (!name) return '';
    if (name === '1월 1일' || name === '신정') return '신정';
    if (name === '기독탄신일') return '성탄절';
    if (name === '부처님 오신 날') return '부처님오신날';
    if (name === '설날 전날' || name === '설날 다음 날') return '설날연휴';
    if (name === '추석 전날' || name === '추석 다음 날') return '추석연휴';
    if (name === '전국동시지방선거') return '지방선거';
    if (name.indexOf('대체공휴일') === 0) return '대체공휴일';
    if (name.indexOf('임시공휴일') === 0) return '임시공휴일';
    return name;
  }

  function formatFullHolidayName(rawName) {
    const name = String(rawName || '').trim();
    if (!name) return '';
    if (name === '1월 1일') return '신정(1월 1일)';
    if (name === '기독탄신일') return '성탄절';
    return name;
  }

  function getHolidayInfo(dateKey) {
    if (!dateKey || typeof dateKey !== 'string' || dateKey.length < 10) return null;
    const yr = dateKey.slice(0, 4);
    const map = yearDataMap[yr];
    if (!map || !map[dateKey] || map[dateKey].length === 0) return null;

    const rawNames = map[dateKey];
    const fullNames = rawNames.map(formatFullHolidayName).filter(Boolean);
    const shortNames = [];
    rawNames.forEach(function (n) {
      const s = shortenHolidayName(n);
      if (s && shortNames.indexOf(s) === -1) shortNames.push(s);
    });

    const fullName = fullNames.join(' · ');
    const shortName = shortNames.join('·');
    const isSubstitute = rawNames.some(function (n) {
      return n.indexOf('대체공휴일') !== -1 || n.indexOf('임시공휴일') !== -1;
    });

    return {
      dateKey: dateKey,
      names: rawNames.slice(),
      fullName: fullName,
      shortName: shortName,
      isSubstitute: isSubstitute,
    };
  }

  async function fetchYearFromServer(yearStr) {
    // 1차: 같은 도메인의 Vercel API (/api/holidays) 사용 (사내 방화벽에서도 안정적)
    try {
      const res = await fetch('/api/holidays?year=' + encodeURIComponent(yearStr), {
        method: 'GET',
        cache: 'default',
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok && json.holidays && Object.keys(json.holidays).length > 0) {
          return normalizeYearMap(json.holidays);
        }
      }
    } catch (e) {
      // 로컬 테스트 등 /api 미지원 환경에서는 2차 직접 조회 시도
    }

    // 2차: 공개 공휴일 JSON 직접 조회
    try {
      const res2 = await fetch('https://holidays.hyunbin.page/' + encodeURIComponent(yearStr) + '.json', {
        method: 'GET',
      });
      if (res2.ok) {
        const raw = await res2.json();
        const normalized = normalizeYearMap(raw);
        if (Object.keys(normalized).length > 0) {
          return normalized;
        }
      }
    } catch (e2) {
      // 오프라인·장애 시 내장 백업 유지
    }

    return null;
  }

  function ensureYear(year) {
    const yrNum = Number(year);
    if (!yrNum || yrNum < 2020 || yrNum > 2099) return Promise.resolve();
    const yearStr = String(yrNum);

    if (fetchedThisSession[yearStr]) return Promise.resolve();
    if (inflightMap[yearStr]) return inflightMap[yearStr];

    // localStorage 캐시가 12시간 이내면 네트워크 재요청 생략
    const cache = readStorageCache();
    const cachedEntry = cache[yearStr];
    if (
      cachedEntry &&
      cachedEntry.updatedAt &&
      Date.now() - cachedEntry.updatedAt < CACHE_TTL_MS &&
      cachedEntry.holidays &&
      Object.keys(cachedEntry.holidays).length > 0
    ) {
      fetchedThisSession[yearStr] = true;
      return Promise.resolve();
    }

    const promise = fetchYearFromServer(yearStr)
      .then(function (liveMap) {
        fetchedThisSession[yearStr] = true;
        if (!liveMap || Object.keys(liveMap).length === 0) return;

        const prevJson = JSON.stringify(yearDataMap[yearStr] || {});
        const nextJson = JSON.stringify(liveMap);
        yearDataMap[yearStr] = liveMap;

        const latestCache = readStorageCache();
        latestCache[yearStr] = {
          updatedAt: Date.now(),
          holidays: liveMap,
        };
        writeStorageCache(latestCache);

        if (prevJson !== nextJson) {
          notifyListeners();
        }
      })
      .finally(function () {
        delete inflightMap[yearStr];
      });

    inflightMap[yearStr] = promise;
    return promise;
  }

  function ensureYearsForMonth(year, monthIndex) {
    const years = [year];
    if (monthIndex === 0) years.push(year - 1);
    if (monthIndex === 11) years.push(year + 1);
    years.forEach(function (y) {
      ensureYear(y);
    });
  }

  hydrateInitialData();

  window.MinsokHolidays = {
    getHolidayInfo: getHolidayInfo,
    ensureYear: ensureYear,
    ensureYearsForMonth: ensureYearsForMonth,
    onUpdate: onUpdate,
  };
})();
