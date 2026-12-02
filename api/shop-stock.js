// 회사 온라인 쇼핑몰(minsokmeat.com/shopin)의 냉동 한우·한돈 실시간 재고만 추출하는 Vercel API
// (냉장 및 주문현황은 읽지 않으며, Firebase 읽기·쓰기를 전혀 사용하지 않음)

const iconv = require('iconv-lite');

const SHOP_STOCK_URL = 'https://minsokmeat.com/shopin/delivery_list_2.php';

function decodeEucKr(arrayBuffer) {
  const nodeBuf = Buffer.from(arrayBuffer);
  try {
    return iconv.decode(nodeBuf, 'cp949');
  } catch (e0) {
    try {
      return new TextDecoder('euc-kr').decode(new Uint8Array(arrayBuffer));
    } catch (e1) {
      return nodeBuf.toString('utf8');
    }
  }
}

function stripTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanProductName(rawName) {
  return String(rawName || '')
    .replace(/-(sale|new)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSectionItems(sectionHtml) {
  const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  const cells = [];
  let m;
  while ((m = tdRegex.exec(sectionHtml)) !== null) {
    const text = stripTags(m[1]);
    if (!text) continue;
    if (text === '상품명' || text === '재고') continue;
    if (/^민속\s*친한[우돈]\s*-\s*냉[장동]$/.test(text)) continue;
    cells.push(text);
  }

  const items = [];
  for (let i = 0; i < cells.length - 1; i += 2) {
    const rawName = cells[i];
    const qtyText = cells[i + 1];
    // 재고 칸이 숫자 형태인지 확인
    if (!/^-?\d+(?:\.\d+)?$/.test(qtyText.replace(/,/g, ''))) {
      continue;
    }
    const qty = Number(qtyText.replace(/,/g, '')) || 0;
    items.push({
      rawName: rawName,
      name: cleanProductName(rawName),
      qty: qty,
    });
  }
  return items;
}

function extractFrozenSections(html) {
  // 섹션 헤더("민속 친한우 - 냉장/냉동", "민속 친한돈 - 냉장/냉동") 기준으로 분리
  const parts = String(html || '').split(/(?=<span[^>]*>\s*민속\s*친한[우돈]\s*-\s*냉[장동]\s*<\/span>)/i);
  let hanwoo = [];
  let handon = [];

  for (const part of parts) {
    const headerMatch = /<span[^>]*>\s*(민속\s*친한([우돈])\s*-\s*냉동)\s*<\/span>/i.exec(part);
    if (!headerMatch) continue;
    const kind = headerMatch[2];
    const parsed = parseSectionItems(part);
    if (kind === '우') {
      hanwoo = parsed;
    } else if (kind === '돈') {
      handon = parsed;
    }
  }

  return { hanwoo, handon };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const response = await fetch(SHOP_STOCK_URL, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'ko-KR,ko;q=0.9',
        Referer: 'https://minsokmeat.com/shopin/',
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return res.status(502).json({
        ok: false,
        error: `온라인 사이트 응답 오류 (HTTP ${response.status})`,
      });
    }

    const buf = await response.arrayBuffer();
    const html = decodeEucKr(buf);
    const { hanwoo, handon } = extractFrozenSections(html);

    if (req.query && req.query.debug === '1') {
      return res.status(200).json({
        ok: true,
        httpStatus: response.status,
        finalUrl: response.url,
        contentType: response.headers.get('content-type') || '',
        byteLength: buf.byteLength,
        hasFrozenWord: html.includes('냉동'),
        snippet: html.slice(0, 600),
        hanwooCount: hanwoo.length,
        handonCount: handon.length,
      });
    }

    return res.status(200).json({
      ok: true,
      fetchedAt: Date.now(),
      hanwoo,
      handon,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : '온라인 재고를 불러오지 못했습니다.',
    });
  }
};

