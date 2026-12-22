// 대한민국 공휴일(법정공휴일·대체공휴일·임시공휴일·선거일) 실시간 조회 Vercel API
// 출처: 우주항공청 월력요항·관보 기반 공개 JSON (https://holidays.hyunbin.page)
// Firebase 읽기·쓰기를 전혀 사용하지 않으며, Vercel CDN에 12시간 캐시해 빠르게 응답합니다.

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // 12시간 CDN 캐시 + 만료 후 백그라운드 갱신 (정부 임시공휴일 발표 시 하루 내 자동 반영)
  res.setHeader('Cache-Control', 'public, s-maxage=43200, stale-while-revalidate=86400');

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const rawYear = String((req.query && req.query.year) || new Date().getFullYear()).trim();
  if (!/^(20\d{2})$/.test(rawYear)) {
    return res.status(400).json({ ok: false, error: 'Invalid year' });
  }

  const targetUrl = `https://holidays.hyunbin.page/${rawYear}.json`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'MinsokApp-Holidays/1.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      return res.status(200).json({
        ok: false,
        year: Number(rawYear),
        status: upstream.status,
        holidays: {},
      });
    }

    const data = await upstream.json();
    const cleaned = {};
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [dateKey, names] of Object.entries(data)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
        if (Array.isArray(names) && names.length > 0) {
          cleaned[dateKey] = names.map((n) => String(n || '').trim()).filter(Boolean);
        } else if (typeof names === 'string' && names.trim()) {
          cleaned[dateKey] = [names.trim()];
        }
      }
    }

    return res.status(200).json({
      ok: true,
      year: Number(rawYear),
      source: 'holidays.hyunbin.page',
      holidays: cleaned,
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      year: Number(rawYear),
      error: err && err.message ? err.message : 'Fetch failed',
      holidays: {},
    });
  }
};
