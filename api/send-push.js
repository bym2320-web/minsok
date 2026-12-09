const admin = require('firebase-admin');

if (!admin.apps.length) {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();

  const {
    tokens,
    title,
    body,
    targetTab,
    targetSubTab,
    targetDate,
    targetId,
  } = req.body || {};
  const uniqueTokens = Array.from(
    new Set((Array.isArray(tokens) ? tokens : []).filter((t) => typeof t === 'string' && t.trim().length > 0))
  );

  if (uniqueTokens.length === 0) {
    return res.status(200).json({ message: '보낼 대상 없음', success: 0, failure: 0, invalidTokens: [] });
  }

  const pushTitle = String(title || '민속 알림');
  const pushBody = String(body || '');
  // 고정 태그 사용: PC/웹에서 알림이 위로 쌓이지 않고 항상 제일 최신 알림으로 교체됨
  const pushTag = 'minsok-latest';

  // 알림 클릭 시 해당 페이지(탭·서브탭·날짜·항목)로 바로 이동하는 딥링크 URL 생성
  const qs = new URLSearchParams();
  if (targetTab) qs.set('pushTab', String(targetTab));
  if (targetSubTab) qs.set('pushSubTab', String(targetSubTab));
  if (targetDate) qs.set('pushDate', String(targetDate));
  if (targetId) qs.set('pushId', String(targetId));
  const queryStr = qs.toString();
  const targetUrl = queryStr
    ? `https://minsok.vercel.app/?${queryStr}`
    : 'https://minsok.vercel.app/';

  const payloadData = {
    title: pushTitle,
    body: pushBody,
    url: targetUrl,
    pushTab: String(targetTab || ''),
    pushSubTab: String(targetSubTab || ''),
    pushDate: String(targetDate || ''),
    pushId: String(targetId || ''),
    ts: String(Date.now()),
  };

  try {
    const response = await admin.messaging().sendEachForMulticast({
      tokens: uniqueTokens,
      notification: {
        title: pushTitle,
        body: pushBody,
      },
      data: payloadData,
      android: {
        priority: 'high',
        ttl: 3600 * 1000, // 1시간 (절전 해제 시 오래된 밀린 알림이 뒤죽박죽 쏟아지는 현상 방지)
        collapseKey: pushTag,
        notification: {
          tag: pushTag,
          sound: 'default',
          priority: 'max',
          defaultVibrateTimings: true,
        },
      },
      apns: {
        headers: {
          'apns-priority': '10',
          'apns-push-type': 'alert',
          'apns-collapse-id': pushTag,
        },
        payload: {
          aps: {
            alert: {
              title: pushTitle,
              body: pushBody,
            },
            sound: 'default',
            badge: 1,
          },
        },
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '3600',
        },
        notification: {
          title: pushTitle,
          body: pushBody,
          icon: '/logo.png',
          badge: '/badge.png',
          tag: pushTag,
          renotify: true,
          requireInteraction: false, // PC에서 X를 누르지 않아도 자동으로 내려감
          silent: false,
          vibrate: [200, 100, 200],
          data: payloadData,
        },
        fcmOptions: {
          link: targetUrl,
        },
      },
    });

    // 만료·삭제된 기기 토큰을 클라이언트에서 정리할 수 있도록 반환
    const invalidTokens = [];
    if (Array.isArray(response.responses)) {
      response.responses.forEach((r, idx) => {
        if (!r.success && r.error) {
          const code = r.error.code || '';
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            invalidTokens.push(uniqueTokens[idx]);
          }
        }
      });
    }

    res.status(200).json({
      success: response.successCount,
      failure: response.failureCount,
      invalidTokens,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
