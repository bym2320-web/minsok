const { getAdmin, getDb, verifyInternalKey } = require('./_firebase-admin');

// 24시간 뒤 자동 삭제되는 임시 사진 컬렉션은 기본 백업에서 제외 (필요 시 includeEphemeral=1)
const DEFAULT_EXCLUDED = new Set(['ephemeralPhotos']);
// base64 사진이 들어있는 대형 컬렉션은 페이지 크기를 작게 제한
const LARGE_COLLECTIONS = new Set(['hanwooReturnPhotos', 'hanwooGradingSheets']);
// Vercel 응답 한도(4.5MB) 및 Windows PowerShell 5.1 파서 한도(2MB)를 여유 있게 통과하도록 1.5MB에서 끊음
const MAX_PAYLOAD_BYTES = 1.5 * 1024 * 1024;

function serializeValue(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return { __type: 'date', value: val.toISOString() };
  if (typeof val.toDate === 'function' && typeof val.seconds === 'number') {
    return { __type: 'timestamp', seconds: val.seconds, nanoseconds: val.nanoseconds || 0 };
  }
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val)) {
      out[k] = serializeValue(val[k]);
    }
    return out;
  }
  return val;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const auth = verifyInternalKey(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  try {
    const admin = getAdmin();
    const db = getDb();
    const action = String((req.query && req.query.action) || '').trim();

    if (action === 'list') {
      const includeEphemeral = String((req.query && req.query.includeEphemeral) || '') === '1';
      const cols = await db.listCollections();
      const names = cols
        .map((c) => c.id)
        .filter((name) => includeEphemeral || !DEFAULT_EXCLUDED.has(name))
        .sort();
      return res.status(200).json({
        ok: true,
        collections: names,
        generatedAt: new Date().toISOString(),
      });
    }

    const colName = String((req.query && req.query.collection) || '').trim();
    if (!colName || !/^[A-Za-z0-9_-]{1,80}$/.test(colName)) {
      return res.status(400).json({ ok: false, error: 'Invalid collection name' });
    }

    const defaultLimit = LARGE_COLLECTIONS.has(colName) ? 4 : 100;
    const reqLimit = parseInt((req.query && req.query.limit) || String(defaultLimit), 10);
    const limit = Math.max(1, Math.min(200, Number.isFinite(reqLimit) ? reqLimit : defaultLimit));
    const cursor = String((req.query && req.query.cursor) || '').trim();

    const docIdField = admin.firestore.FieldPath.documentId();
    let query = db.collection(colName).orderBy(docIdField).limit(limit);
    if (cursor) {
      query = query.startAfter(cursor);
    }

    const snap = await query.get();
    const docs = [];
    let totalBytes = 0;
    let lastIncludedId = null;
    let truncatedBySize = false;

    for (const doc of snap.docs) {
      const entry = {
        id: doc.id,
        data: serializeValue(doc.data()),
      };
      const entryBytes = Buffer.byteLength(JSON.stringify(entry), 'utf8');
      if (docs.length > 0 && totalBytes + entryBytes > MAX_PAYLOAD_BYTES) {
        truncatedBySize = true;
        break;
      }
      docs.push(entry);
      totalBytes += entryBytes;
      lastIncludedId = doc.id;
    }

    const hasMore = truncatedBySize || snap.docs.length === limit;
    return res.status(200).json({
      ok: true,
      collection: colName,
      count: docs.length,
      hasMore,
      nextCursor: hasMore ? lastIncludedId : null,
      docs,
    });
  } catch (err) {
    console.error('db-backup error:', err);
    return res.status(500).json({ ok: false, error: err && err.message ? err.message : 'Backup failed' });
  }
};
