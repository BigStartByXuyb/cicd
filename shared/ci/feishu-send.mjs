import { resolveFeishuRecipients } from '../../projects/plugin-marketplace/scripts/ci/lib/feishu-notification.mjs';

/*
 * 飞书文本消息发送（所有套件共用一份实现）。
 * 只负责「拿 token → 解析收件人 → 逐条发送」，消息文案由调用方按自己的口径拼好传进来。
 */
export async function sendFeishuText({ appId, appSecret, chatId, recipientMap = {}, authorLogin, reviewerLogins = [], markdown, includeDefaultChat = true, fetchImpl = fetch }) {
  if (!appId || !appSecret) {
    return { skipped: true, reason: '未配置飞书应用凭据（FEISHU_APP_ID / FEISHU_APP_SECRET）' };
  }
  if (!markdown) throw new Error('markdown is required');

  const recipients = resolveFeishuRecipients({
    authorLogin,
    reviewerLogins,
    recipientMap,
    defaultChatId: includeDefaultChat ? chatId : undefined,
  });
  if (recipients.length === 0) return { skipped: true, reason: '没有已映射收件人' };

  const tokenResponse = await fetchImpl('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  if (!tokenResponse.ok) throw new Error(`Feishu token request failed: ${tokenResponse.status}`);
  const { tenant_access_token: token } = await tokenResponse.json();

  const failures = [];
  let delivered = 0;
  for (const recipient of recipients) {
    const messageResponse = await fetchImpl(`https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=${recipient.receiveIdType}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ receive_id: recipient.receiveId, msg_type: 'text', content: JSON.stringify({ text: markdown }) }),
    });
    if (!messageResponse.ok) {
      const detail = await messageResponse.text();
      failures.push({ receiveIdType: recipient.receiveIdType, status: messageResponse.status, detail: detail.slice(0, 500) });
      continue;
    }
    delivered += 1;
  }
  if (delivered === 0) throw new Error(`Feishu message request failed: ${JSON.stringify(failures)}`);
  return { delivered, failed: failures.length, failures };
}

// 环境变量里读收件人映射表：坏 JSON 只警告，不阻塞通知（此时没有私信收件人）。
export function readRecipientMap(rawValue) {
  if (!rawValue) return {};
  try {
    const parsed = JSON.parse(rawValue);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('recipient map must be a JSON object');
    return parsed;
  } catch {
    console.warn('FEISHU_RECIPIENT_MAP_JSON is invalid JSON; no per-user recipients');
    return {};
  }
}
