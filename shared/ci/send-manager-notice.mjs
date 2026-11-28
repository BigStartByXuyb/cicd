import fs from 'node:fs';

import { readRecipientMap, sendFeishuText } from './feishu-send.mjs';

/*
 * 全部检查通过后给管理者的验收私信（GitHub 侧）。GitLab 侧同一职责由
 * send-admin-acceptance.mjs 实现；两处都只发私信，不发群。
 * 用法：node send-manager-notice.mjs --input <feishu-input.json> --logins <逗号分隔的账号> [--dry-run]
 */

function arg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

const inputPath = arg('--input');
if (!inputPath) throw new Error('--input is required');
const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const logins = [...new Set(String(arg('--logins') ?? '')
  .split(',')
  .map((login) => login.trim())
  .filter(Boolean))];

const markdown = [
  `【MW CI/CD｜PASS｜待管理者验收】${input.repository ?? ''}`,
  '',
  `提交：${String(input.commitSha ?? '').slice(0, 12) || '未知'}`,
  ...(input.pullRequestNumber ? [`PR：#${input.pullRequestNumber} ${input.pullRequestTitle ?? ''}`] : []),
  '',
  '所有 CI job 与语义审计均为 PASS，请完成验收。',
  `CI 详情：${input.reportUrl ?? ''}`,
].join('\n');

if (process.argv.includes('--dry-run')) {
  process.stdout.write(`${JSON.stringify({ logins, markdown }, null, 2)}\n`);
  process.exit(0);
}

const recipientMap = readRecipientMap(process.env.FEISHU_RECIPIENT_MAP_JSON);
const mappedLogins = logins.filter((login) => recipientMap[login]);
const unmappedManagerLogins = logins.filter((login) => !recipientMap[login]);
if (mappedLogins.length === 0) {
  process.stdout.write(`${JSON.stringify({ acceptance: 'skipped', reason: '没有已映射的管理者', unmappedManagerLogins })}\n`);
  process.exit(0);
}

const delivery = await sendFeishuText({
  appId: process.env.FEISHU_APP_ID,
  appSecret: process.env.FEISHU_APP_SECRET,
  recipientMap,
  reviewerLogins: mappedLogins,
  markdown,
  includeDefaultChat: false,
});
process.stdout.write(`${JSON.stringify({
  acceptance: 'requested',
  delivery: delivery.skipped ? 'skipped' : 'sent',
  delivered: delivery.delivered ?? 0,
  unmappedManagerLogins,
})}\n`);
