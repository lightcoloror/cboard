import { test, expect } from '@playwright/test';
import {
  activate,
  blockRemoteHttpRequests
} from './helpers/communicationSupport';

test.use({ serviceWorkers: 'block', locale: 'zh-CN' });

test('a returning patient selects both caregivers’ photos without a conflict dialog', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await blockRemoteHttpRequests(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    const profile = {
      id: 'handoff',
      familyId: 'synthetic',
      relationship: { role: 'patient', defaultMode: 'expression' }
    };
    localStorage.setItem('care-offline-selection-v1', JSON.stringify(profile));
    localStorage.setItem(
      'communication-v2:offline:synthetic:handoff:cboard_communication_preferences',
      JSON.stringify({
        onboardingComplete: true,
        candidateAutoplayDelaySeconds: 0
      })
    );
    const resources = {};
    const media = {};
    const put = (kind, id, value) => {
      resources[kind + ':' + id] = { kind, id, value, version: 2, seq: 4 };
    };
    put('board', 'shift', {
      name: '换班图板',
      tileIds: ['no', 'day', 'night']
    });
    put('tile', 'no', { label: '不要' });
    for (const [id, label, color] of [
      ['day', '白班水杯', 'blue'],
      ['night', '晚班靠垫', 'green']
    ]) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 16, 16);
      media[id] = {
        mediaId: id,
        type: 'image/png',
        data: canvas.toDataURL().split(',')[1]
      };
      put('tile', id, { label, mediaId: id });
    }
    resources['tile:day'].alternatives = [
      { label: '白班水杯', mediaId: 'day' },
      { label: '待核对的杯子' }
    ];
    put('handoff', 'note', { message: '合成换班留言', turn: 1 });
    const state = {
      resources,
      media,
      cursor: 4,
      permissions: ['read'],
      relationship: profile.relationship,
      queue: [],
      conflicts: [
        {
          operation: {
            kind: 'tile',
            resourceId: 'no',
            operationId: 'pending',
            baseVersion: 1,
            action: 'put',
            value: { label: '待核对的拒绝' }
          },
          current: resources['tile:no']
        }
      ]
    };
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('tuyujia-care-v1', 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('profiles');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('profiles', 'readwrite');
        tx.objectStore('profiles').put(
          JSON.stringify(state),
          'care-v1:offline:synthetic:handoff'
        );
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
  });
  const dialogs = [];
  const errors = [];
  page.on('dialog', async dialog => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.handoffDialogSeen = false;
    const selector = 'dialog,[role="dialog"],[role="alertdialog"]';
    new MutationObserver(records => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (
            node.nodeType === 1 &&
            (node.matches(selector) || node.querySelector(selector))
          )
            window.handoffDialogSeen = true;
        }
    }).observe(document, { childList: true, subtree: true });
  });
  // Guest startup can redirect to /board/root. Offline profile restore opens /.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const expression = page.locator('#communication-expression-panel');
  await expect(expression).toBeVisible();
  await activate(
    expression.getByRole('button', { name: '选择图卡：不要', exact: true }),
    touch
  );
  await expect(
    expression.locator('.CommunicationSupportPanel__sequenceLabel')
  ).toHaveText(['不要']);
  await activate(
    expression.getByRole('button', { name: '撤回最后一张', exact: true }),
    touch
  );
  await expect(
    expression.locator('.CommunicationSupportPanel__sequenceLabel')
  ).toHaveCount(0);
  await activate(
    expression.locator('summary').filter({ hasText: '文字目录' }),
    touch
  );
  const nav = page.getByRole('navigation', { name: '选择沟通图板' });
  await activate(
    nav.getByRole('button', { name: '换班图板', exact: true }),
    touch
  );
  const selected = [];
  for (const label of ['不要', '白班水杯', '晚班靠垫']) {
    const button = expression.getByRole('button', {
      name: '选择图卡：' + label,
      exact: true
    });
    await expect(button).toBeVisible();
    if (label !== '不要') {
      await expect
        .poll(() => button.locator('img').evaluate(img => img.naturalWidth))
        .toBe(16);
    }
    await activate(button, touch);
    selected.push(label);
    await expect(
      expression.locator('.CommunicationSupportPanel__sequenceLabel')
    ).toHaveText(selected);
  }
  await expect(page.locator('body')).not.toContainText(
    /同步冲突|待核对的|合成换班留言/
  );
  expect(await page.evaluate(() => window.handoffDialogSeen)).toBe(false);
  expect(dialogs).toEqual([]);
  expect(errors).toEqual([]);
});
