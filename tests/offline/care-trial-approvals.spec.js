import { expect, test } from '@playwright/test';
import { persistAuthenticatedUser } from './helpers/authentication';
import { blockRemoteHttpRequests } from './helpers/communicationSupport';

test('web operator approves a trial and the family owner can claim it', async ({
  page
}) => {
  const owner = '000000000000000000000001';
  const operator = '000000000000000000000002';
  const familyId = 'synthetic-trial-family';
  const family = { id: familyId, name: '合成试用家庭' };
  const trialEmail = 'family@example.test';
  let approval;
  let ownerApprovalRequests = 0;
  const writes = [];
  await blockRemoteHttpRequests(page);
  await page.route('**/api/care/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const isOperator =
      request.headers().authorization === 'Bearer synthetic-operator';
    const send = (body, status = 200) => route.fulfill({ status, json: body });
    if (path.endsWith('/trial-approvals')) {
      if (!isOperator) {
        ownerApprovalRequests += 1;
        return send({ code: 'USER_ACCESS_FORBIDDEN' }, 403);
      }
      if (request.method() === 'GET')
        return send({ items: approval ? [approval] : [] });
      writes.push(request.postDataJSON());
      approval = {
        accountId: owner,
        emailHint: 'f***@example.test',
        claimUntil: Date.now() + 86400000 * 7,
        status: 'approved'
      };
      return send({ accountId: owner, claimUntil: approval.claimUntil });
    }
    if (path.endsWith('/trial-claims')) {
      expect(request.postDataJSON()).toEqual({ familyId });
      if (approval?.status !== 'approved') {
        return send({ code: 'TRIAL_APPROVAL_REQUIRED' }, 403);
      }
      approval.status = 'bound';
      return send({ status: 'complete' });
    }
    if (path.endsWith('/families')) return send(isOperator ? [] : [family]);
    return send([]);
  });
  await page.goto('/care', { waitUntil: 'domcontentloaded' });

  async function session(token, id, role) {
    await persistAuthenticatedUser(page, token, { id, role, locale: 'zh-CN' });
    await page.reload({ waitUntil: 'domcontentloaded' });
  }

  const entry = page.getByRole('button', {
    name: '运营 · 试用审批',
    exact: true
  });
  const claim = page.getByRole('button', { name: '开通体验', exact: true });
  await session('synthetic-owner', owner, 'user');
  await expect(entry).toHaveCount(0);
  await claim.click();
  await expect(
    page.getByText('当前账号和家庭没有可用的试用资格，请联系审核人员核对。')
  ).toBeVisible();

  await session('synthetic-operator', operator, 'admin');
  await entry.click();
  await expect(page.getByText('暂无审批记录。')).toBeVisible();
  await page.getByLabel('申请人账号').fill(trialEmail);
  await page.getByRole('button', { name: '批准试用', exact: true }).click();
  await expect(
    page.getByText('f***@example.test', { exact: true })
  ).toBeVisible();
  await expect(page.getByLabel('申请人账号')).toHaveValue('');
  expect(writes).toEqual([
    { action: 'approve', email: trialEmail, validDays: 7 }
  ]);

  await session('synthetic-owner', owner, 'user');
  await expect(entry).toHaveCount(0);
  await claim.click();
  await expect(page.getByText('已保存；本地待同步修改会保留。')).toBeVisible();
  expect(ownerApprovalRequests).toBe(0);

  await session('synthetic-operator', operator, 'admin');
  await entry.click();
  await expect(page.getByRole('list', { name: '最近审批记录' })).toContainText(
    '已绑定家庭'
  );
  await expect(page.getByRole('button', { name: '撤销资格' })).toHaveCount(0);
});
