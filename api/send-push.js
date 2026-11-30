const admin = require('firebase-admin');

if (!admin.apps.length) {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();

  const { tokens, title, body } = req.body || {};
  const uniqueTokens = Array.from(
    new Set((Array.isArray(tokens) ? tokens : []).filter((t) => typeof t === 'string' && t.trim().length > 0))
  );

  if (uniqueTokens.length === 0) {
    return res.status(200).json({ message: '보낼 대상 없음', success: 0, failure: 0 });
  }

  const pushTitle = String(title || '민속 알림');
  const pushBody = String(body || '');
  const pushTag = 'minsok-' + Date.now();

  try {
    const response = await admin.messaging().sendEachForMulticast({
      tokens: uniqueTokens,
      notification: {
        title: pushTitle,
        body: pushBody,
      },
      data: {
        title: pushTitle,
        body: pushBody,
        url: 'https://minsok.vercel.app/',
        ts: String(Date.now()),
      },
      android: {
        priority: 'high',
        ttl: 86400 * 1000,
        notification: {
          sound: 'default',
          priority: 'max',
          defaultVibrateTimings: true,
        },
      },
      apns: {
        headers: {
          'apns-priority': '10',
          'apns-push-type': 'alert',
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
          TTL: '86400',
        },
        notification: {
          title: pushTitle,
          body: pushBody,
          icon: '/logo.png',
          badge: '/logo.png',
          tag: pushTag,
          renotify: true,
          requireInteraction: true,
          silent: false,
          vibrate: [200, 100, 200],
        },
        fcmOptions: {
          link: 'https://minsok.vercel.app/',
        },
      },
    });

    res.status(200).json({
      success: response.successCount,
      failure: response.failureCount,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
