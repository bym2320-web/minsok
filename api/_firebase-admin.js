const crypto = require('crypto');
const admin = require('firebase-admin');

function getAdmin() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT 환경변수가 설정되지 않았습니다.');
    }
    const serviceAccount = JSON.parse(raw);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
  return admin;
}

function getDb() {
  return getAdmin().firestore();
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyInternalKey(req) {
  const expected = process.env.MINSOK_INTERNAL_KEY;
  if (!expected) {
    return { ok: false, status: 503, error: 'MINSOK_INTERNAL_KEY not configured' };
  }
  const provided =
    (req.headers && (req.headers['x-minsok-key'] || req.headers['X-Minsok-Key'])) || '';
  if (!safeEqual(provided, expected)) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  return { ok: true };
}

module.exports = {
  getAdmin,
  getDb,
  safeEqual,
  verifyInternalKey,
};
