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
    latestTokens,
    stackTokens,
    displayMode,
    title,
    body,
    targetTab,
    targetSubTab,
    targetDate,
    targetId,
  } = req.body || {};

  const normalizeTokenList = (arr) =>
    Array.from(
      new Set((Array.isArray(arr) ? arr : []).filter((t) => typeof t === 'string' && t.trim().length > 0))
    );

  let groupLatest = [];
  let groupStack = [];
  if (Array.isArray(latestTokens) || Array.isArray(stackTokens)) {
    groupStack = normalizeTokenList(stackTokens);
    const stackSet = new Set(groupStack);
    groupLatest = normalizeTokenList(latestTokens).filter((t) => !stackSet.has(t));
  } else {
    const legacyTokens = normalizeTokenList(tokens);
    if (displayMode === 'stack') {
      groupStack = legacyTokens;
    } else {
      groupLatest = legacyTokens;
    }
  }

  if (groupLatest.length === 0 && groupStack.length === 0) {
    return res.status(200).json({ message: '보낼 대상 없음', success: 0, failure: 0, invalidTokens: [] });
  }

  const pushTitle = String(title || '민속 알림');
  const pushBody = String(body || '');
  const nowTs = Date.now();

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

  const buildMulticastPayload = (groupTokens, mode) => {
    const isStack = mode === 'stack';
    // latest: 고정 태그로 최신 1건 교체 + 자동 닫힘 / stack: 고유 태그로 순서대로 쌓기 + 직접 닫기 전까지 유지
    const pushTag = isStack
      ? `minsok-stack-${nowTs}-${Math.random().toString(36).slice(2, 6)}`
      : 'minsok-latest';

    const payloadData = {
      title: pushTitle,
      body: pushBody,
      url: targetUrl,
      pushTab: String(targetTab || ''),
      pushSubTab: String(targetSubTab || ''),
      pushDate: String(targetDate || ''),
      pushId: String(targetId || ''),
      displayMode: isStack ? 'stack' : 'latest',
      ts: String(nowTs),
    };

    const androidConfig = {
      priority: 'high',
      ttl: 3600 * 1000, // 1시간 (절전 해제 시 오래된 밀린 알림이 뒤죽박죽 쏟아지는 현상 방지)
      notification: {
        tag: pushTag,
        sound: 'default',
        priority: 'max',
        defaultVibrateTimings: true,
      },
    };
    if (!isStack) {
      androidConfig.collapseKey = pushTag;
    }

    const apnsHeaders = {
      'apns-priority': '10',
      'apns-push-type': 'alert',
    };
    if (!isStack) {
      apnsHeaders['apns-collapse-id'] = pushTag;
    }

    return {
      tokens: groupTokens,
      notification: {
        title: pushTitle,
        body: pushBody,
      },
      data: payloadData,
      android: androidConfig,
      apns: {
        headers: apnsHeaders,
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
          renotify: !isStack,
          requireInteraction: isStack, // stack 모드: 클릭/X 전까지 유지, latest 모드: 자동 닫힘
          silent: false,
          vibrate: [200, 100, 200],
          data: payloadData,
        },
        fcmOptions: {
          link: targetUrl,
        },
      },
    };
  };

  try {
    const jobs = [];
    if (groupLatest.length > 0) {
      jobs.push({ tokens: groupLatest, mode: 'latest' });
    }
    if (groupStack.length > 0) {
      jobs.push({ tokens: groupStack, mode: 'stack' });
    }

    const results = await Promise.all(
      jobs.map((job) => admin.messaging().sendEachForMulticast(buildMulticastPayload(job.tokens, job.mode)))
    );

    let totalSuccess = 0;
    let totalFailure = 0;
    const invalidTokens = [];

    results.forEach((response, jobIdx) => {
      totalSuccess += response.successCount || 0;
      totalFailure += response.failureCount || 0;
      const jobTokens = jobs[jobIdx].tokens;
      if (Array.isArray(response.responses)) {
        response.responses.forEach((r, idx) => {
          if (!r.success && r.error) {
            const code = r.error.code || '';
            if (
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token'
            ) {
              invalidTokens.push(jobTokens[idx]);
            }
          }
        });
      }
    });

    res.status(200).json({
      success: totalSuccess,
      failure: totalFailure,
      invalidTokens,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
