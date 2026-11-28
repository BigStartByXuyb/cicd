import test from 'node:test';
import assert from 'node:assert/strict';

import { sendFeishuText } from './feishu-send.mjs';

test('missing Feishu credentials skip delivery without making a request', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error('fetch must not run when credentials are absent');
  };
  try {
    const result = await sendFeishuText({ markdown: 'report' });
    assert.equal(result.skipped, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a failed direct recipient does not block the default chat', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/tenant_access_token/internal')) {
      return new Response(JSON.stringify({ tenant_access_token: 'token' }), { status: 200 });
    }
    if (url.includes('receive_id_type=open_id')) {
      return new Response(JSON.stringify({ code: 230001, msg: 'invalid receive_id' }), { status: 400 });
    }
    return new Response(JSON.stringify({ code: 0, msg: 'success' }), { status: 200 });
  };

  const result = await sendFeishuText({
    appId: 'app',
    appSecret: 'secret',
    chatId: 'oc_group',
    recipientMap: { alice: 'ou_invalid' },
    authorLogin: 'alice',
    markdown: 'report',
    fetchImpl,
  });

  assert.equal(result.delivered, 1);
  assert.equal(result.failed, 1);
  assert.equal(calls.length, 3);
});

test('sends only to mapped recipients when the default chat is disabled', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith('/tenant_access_token/internal')) {
      return new Response(JSON.stringify({ tenant_access_token: 'token' }), { status: 200 });
    }
    return new Response(JSON.stringify({ code: 0, msg: 'success' }), { status: 200 });
  };

  const result = await sendFeishuText({
    appId: 'app',
    appSecret: 'secret',
    chatId: 'oc_group',
    recipientMap: { alice: 'alice@example.test' },
    authorLogin: 'alice',
    markdown: 'report',
    includeDefaultChat: false,
    fetchImpl,
  });

  assert.equal(result.delivered, 1);
  assert.equal(calls.filter((url) => url.includes('receive_id_type=email')).length, 1);
  assert.equal(calls.filter((url) => url.includes('receive_id_type=chat_id')).length, 0);
});

test('skips without a request when the author is unmapped and the default chat is disabled', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error('fetch must not run when there are no recipients');
  };
  try {
    const result = await sendFeishuText({
      appId: 'app',
      appSecret: 'secret',
      chatId: 'oc_group',
      recipientMap: {},
      authorLogin: 'alice',
      markdown: 'report',
      includeDefaultChat: false,
    });
    assert.equal(result.skipped, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
