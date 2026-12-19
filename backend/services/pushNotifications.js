/**
 * backend/services/pushNotifications.js
 * Remote Expo Push Notification Dispatcher (works even when app is closed / backgrounded)
 */
const https = require('https');

function isExpoPushToken(token) {
  return (
    typeof token === 'string' &&
    (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['))
  );
}

function postJsonHttps(urlString, payload) {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(urlString);
      const data = JSON.stringify(payload);
      const req = https.request(
        {
          hostname: url.hostname,
          port: url.port || 443,
          path: url.pathname + url.search,
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data),
          },
          timeout: 8000,
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode, data: JSON.parse(body || '{}') });
            } catch (e) {
              resolve({ status: res.statusCode, data: body });
            }
          });
        }
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy(new Error('Expo push API timeout'));
      });
      req.write(data);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function sendExpoPushNotifications(tokens = [], { title, body, data = {}, channelId = 'security_alerts' }) {
  const uniqueTokens = Array.from(new Set(tokens.filter(Boolean)));
  const validTokens = uniqueTokens.filter(isExpoPushToken);
  const skipped = uniqueTokens.length - validTokens.length;

  if (validTokens.length === 0) {
    return { sent: 0, skipped, tickets: [] };
  }

  const messages = validTokens.map((to) => ({
    to,
    sound: 'default',
    priority: 'high',
    channelId,
    title: title || 'VehicleGuard Security Alert',
    body: body || 'Security event detected on your protected vehicle.',
    data,
  }));

  try {
    const response = await postJsonHttps('https://exp.host/--/api/v2/push/send', messages);
    console.log(`[Push] Dispatched ${messages.length} Expo push notification(s). HTTP ${response.status}`);
    return { sent: messages.length, skipped, tickets: response.data?.data || [] };
  } catch (err) {
    console.warn('[Push] Expo push dispatch warning:', err.message);
    return { sent: 0, skipped: uniqueTokens.length, error: err.message };
  }
}

module.exports = {
  isExpoPushToken,
  sendExpoPushNotifications,
};
