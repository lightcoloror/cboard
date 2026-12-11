import { expect, test } from '@playwright/test';
import {
  activate,
  blockRemoteHttpRequests,
  completeCommunicationOnboarding,
  dismissBoardTour,
  waitForProductionServiceWorker
} from './helpers/communicationSupport';

const boardId = 'ptds-synthetic-board';
const missingKey = 'cboard_communication_missing_tokens';
const workspace = page => page.getByRole('dialog', { name: /接收理解/ });
const display = page => page.getByRole('dialog', { name: '接收端全屏展示' });
const assistance = page => page.getByRole('dialog', { name: '由伙伴辅助展示' });
const button = (scope, name) =>
  scope.getByRole('button', { name, exact: true });
const row = (scope, token) =>
  scope.locator(
    '.CommunicationSupportPanel__matchRow:has(.CommunicationSupportPanel__token:text-is(' +
      JSON.stringify(token) +
      '))'
  );
const motherToFather = '妈妈把水递给爸爸';
const fatherToMother = '爸爸把水递给妈妈';

async function makePngs(page, colors) {
  return page.evaluate(
    values =>
      values.map(color => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const drawing = canvas.getContext('2d');
        drawing.fillStyle = color;
        drawing.fillRect(0, 0, 32, 32);
        return canvas.toDataURL('image/png');
      }),
    colors
  );
}

async function seedBoard(page, tiles) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const open = indexedDB.open('cboard');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              if (!db.objectStoreNames.contains('cboard_store')) {
                db.close();
                resolve(false);
                return;
              }
              const tx = db.transaction('cboard_store', 'readonly');
              const read = tx.objectStore('cboard_store').get('persist:root');
              tx.oncomplete = () => {
                db.close();
                resolve(Boolean(read.result));
              };
              tx.onabort = () => {
                db.close();
                reject(tx.error);
              };
            };
          })
      )
    )
    .toBe(true);
  await page.evaluate(
    ({ boardId, tiles }) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('cboard');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('cboard_store', 'readwrite');
          const store = tx.objectStore('cboard_store');
          const read = store.get('persist:root');
          read.onsuccess = () => {
            try {
              const persisted = JSON.parse(read.result);
              const board = JSON.parse(persisted.board);
              board.boards = board.boards.filter(item => item.id !== boardId);
              board.boards.push({
                id: boardId,
                name: 'PTDS 合成看板',
                isPublic: false,
                hidden: false,
                tiles
              });
              persisted.board = JSON.stringify(board);
              store.put(JSON.stringify(persisted), 'persist:root');
            } catch (error) {
              tx.abort();
              reject(error);
            }
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error);
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    { boardId, tiles }
  );
  await page.reload();
}

const tile = (id, label, image, extra = {}) => ({
  id: 'ptds-' + id,
  label,
  vocalization: label,
  image,
  ...extra
});

async function openReceiver(page, touch, first = false) {
  await dismissBoardTour(page, touch);
  await activate(
    button(page.locator('.CommunicationSupportPanel'), '接收理解'),
    touch
  );
  if (first) await completeCommunicationOnboarding(page, touch);
  await expect(workspace(page).locator('#receiver-input')).toBeVisible();
}

async function match(page, text, touch) {
  const panel = workspace(page);
  await panel.locator('#receiver-input').fill(text);
  await activate(button(panel, '生成图片序列'), touch);
  const segBox = panel.getByRole('textbox', { name: '分词结果（可修改）' });
  await expect(segBox).toBeVisible();
  const expectedCompact = text.replace(/[\s/"]/g, '');
  await expect
    .poll(async () => (await segBox.inputValue()).replace(/[\s/"]/g, ''))
    .toBe(expectedCompact);
}

async function swap(page, tokenRow, label, touch) {
  await activate(button(tokenRow, '换图'), touch);
  await page.getByPlaceholder('搜索标签或同义词').fill(label);
  const candidate = page
    .locator('.CommunicationSupportPanel__swapOption')
    .filter({ hasText: 'PTDS 合成看板' })
    .filter({ hasText: label });
  await activate(candidate, touch);
}

async function keepMissing(panel, touch) {
  const keep = button(panel, '保留文字');
  let remaining = await keep.count();
  while (remaining > 0) {
    await activate(keep.first(), touch);
    await expect.poll(() => keep.count()).toBeLessThan(remaining);
    remaining = await keep.count();
  }
}

async function show(page, text, touch) {
  const panel = workspace(page);
  await keepMissing(panel, touch);
  await activate(button(panel, '全屏展示'), touch);
  const confirm = button(assistance(page), '我会辅助解释，继续展示');
  await expect(display(page).or(assistance(page))).toBeVisible();
  if (await confirm.isVisible()) await activate(confirm, touch);
  await expect(
    display(page).locator('.CommunicationSupportPanel__originalText')
  ).toHaveText(text);
}

async function closeDisplay(page, touch) {
  await activate(display(page).getByRole('button', { name: '回退' }), touch);
  await expect(display(page)).toBeHidden();
}

async function loadedSources(images) {
  await expect(images.first()).toBeVisible();
  await expect
    .poll(() =>
      images.evaluateAll(
        nodes =>
          nodes.length > 0 &&
          nodes.every(img => img.complete && img.naturalWidth > 0)
      )
    )
    .toBe(true);
  return images.evaluateAll(nodes => nodes.map(img => img.getAttribute('src')));
}

test('PTDS-01 remembers a real picture replacement only for sensation after offline reopen', async ({
  page,
  context,
  hasTouch
}) => {
  await blockRemoteHttpRequests(page);
  await page.route('**/api/**', route => route.abort('internetdisconnected'));
  await page.goto('/board/root');
  const [person, drink] = await makePngs(page, ['#2277aa', '#42ba91']);
  await seedBoard(page, [
    tile('cold-person', '体感冷', person, { vocalization: '冷' }),
    tile('cold-drink', '低温饮品', drink)
  ]);
  await openReceiver(page, hasTouch, true);
  await match(page, '你冷不冷？', hasTouch);
  const cold = row(workspace(page), '冷').first();
  await swap(page, cold, '体感冷', hasTouch);
  await expect(cold.locator('img').first()).toHaveAttribute('src', person);
  const learn = workspace(page).getByRole('checkbox', {
    name: '记住本次人工换图和删除'
  });
  await learn.check();
  await expect(learn).toBeChecked();
  await show(page, '你冷不冷？', hasTouch);
  expect(await loadedSources(display(page).locator('img:visible'))).toContain(
    person
  );
  await waitForProductionServiceWorker(page);
  await context.setOffline(true);
  await page.close();
  const offline = await context.newPage();
  await offline.goto('/board/root');
  await expect.poll(() => offline.evaluate(() => navigator.onLine)).toBe(false);
  await openReceiver(offline, hasTouch);
  for (const text of ['我有点冷', '我要喝冷水', '这杯水很冷']) {
    await match(offline, text, hasTouch);
    await show(offline, text, hasTouch);
    const sources = await loadedSources(
      display(offline).locator('img:visible')
    );
    expect(sources.includes(person)).toBe(text === '我有点冷');
    await closeDisplay(offline, hasTouch);
  }
});

test('PTDS-03 renders directional choices and separate clauses, and blocks same-image roles', async ({
  page,
  hasTouch
}) => {
  await blockRemoteHttpRequests(page);
  await page.route('**/api/**', route => route.abort('internetdisconnected'));
  await page.goto('/board/root');
  const [mother, father, water, give] = await makePngs(page, [
    '#a83874',
    '#2872a3',
    '#55aaff',
    '#707020'
  ]);
  const peopleBoard = dad => [
    tile('mother', '妈妈', mother),
    tile('father', '爸爸', dad),
    tile('water', '水', water),
    tile('give', '递给', give)
  ];
  await seedBoard(page, peopleBoard(father));
  await openReceiver(page, hasTouch, true);
  const choices = () =>
    display(page).locator('.CommunicationSupportPanel__receiverChoiceCard');
  const selectFixtureCards = async pairs => {
    for (const [token, source] of pairs) {
      const rows = row(workspace(page), token);
      await expect(rows.first()).toBeVisible();
      for (const item of await rows.all()) {
        const current = item.locator(
          '.CommunicationSupportPanel__matchPreview img'
        );
        if (
          (await current.count()) &&
          (await current.getAttribute('src')) === source
        )
          continue;
        await swap(page, item, token, hasTouch);
        await expect(current).toHaveAttribute('src', source);
      }
    }
  };
  for (const [first, second, sender, recipient] of [
    [motherToFather, fatherToMother, mother, father],
    [fatherToMother, motherToFather, father, mother]
  ]) {
    await match(page, first, hasTouch);
    await selectFixtureCards([
      ['妈妈', mother],
      ['爸爸', father],
      ['水', water],
      ['递给', give]
    ]);
    await show(page, first, hasTouch);
    const standalone = await loadedSources(
      display(page).locator('img:visible')
    );
    expect(standalone.filter(src => src === mother || src === father)).toEqual([
      sender,
      recipient
    ]);
    await expect(choices()).toHaveCount(0);
    await closeDisplay(page, hasTouch);

    // ReceiverChoice requires an explicit alternatives question.
    const question = first + '，还是' + second + '？';
    await match(page, question, hasTouch);
    await selectFixtureCards([
      ['妈妈', mother],
      ['爸爸', father],
      ['水', water],
      ['递给', give]
    ]);
    await show(page, question, hasTouch);
    await expect(choices()).toHaveCount(2);
    expect(
      await loadedSources(
        choices()
          .nth(0)
          .locator('img')
      )
    ).toEqual([sender, water, give, recipient]);
    expect(
      await loadedSources(
        choices()
          .nth(1)
          .locator('img')
      )
    ).toEqual([recipient, water, give, sender]);
    await expect(choices().nth(0)).toBeEnabled();
    await expect(choices().nth(1)).toBeEnabled();
    await closeDisplay(page, hasTouch);
  }

  const medicine = '现在别吃药，饭后再吃';
  await match(page, medicine, hasTouch);
  await show(page, medicine, hasTouch);
  await activate(
    display(page)
      .locator('.CommunicationSupportPanel__spatialToggle')
      .filter({ hasText: '按分步语法查看' }),
    hasTouch
  );
  const clauses = display(page).locator('.ClauseBoardRenderer__clause');
  const negative = clauses.and(page.locator('[data-polarity="negated"]'));
  const positive = clauses.and(page.locator('[data-polarity="affirmed"]'));
  await expect(negative).toBeVisible();
  await expect(positive).toBeVisible();
  const [a, b] = await Promise.all([
    negative.boundingBox(),
    positive.boundingBox()
  ]);
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  expect(Math.max(0, width) * Math.max(0, height)).toBe(0);
  await closeDisplay(page, hasTouch);

  await seedBoard(page, peopleBoard(mother));
  await openReceiver(page, hasTouch);
  for (const text of [motherToFather, '请' + motherToFather + '。']) {
    await match(page, text, hasTouch);
    await selectFixtureCards([
      ['妈妈', mother],
      ['爸爸', mother],
      ['递给', give]
    ]);
    await keepMissing(workspace(page), hasTouch);
    await activate(button(workspace(page), '全屏展示'), hasTouch);
    await expect(assistance(page)).toContainText('递给方向');
    await expect(display(page)).toBeHidden();
    await activate(button(assistance(page), '返回复核'), hasTouch);
  }
});

test('PTDS-04 rejects a stored image review when the same candidate URL returns new PNG bytes', async ({
  page,
  hasTouch
}) => {
  await blockRemoteHttpRequests(page);
  await page.route('**/api/**', route => route.abort('internetdisconnected'));
  await page.goto('/board/root');
  const token = '眼镜盒';
  const path = '/api/pictograms/curated/glasses_case/image';
  const [imageA, imageB] = await makePngs(page, ['#8232ab', '#126166']);
  let currentImage = imageA;
  await page.route('**' + path, route =>
    route.fulfill({
      contentType: 'image/png',
      headers: { 'cache-control': 'no-store' },
      body: Buffer.from(currentImage.split(',')[1], 'base64')
    })
  );

  const fetchDigest = () =>
    page.evaluate(async path => {
      const response = await fetch(path, { cache: 'no-store' });
      if (!response.ok)
        throw new Error('Synthetic pictogram could not be fetched');
      const digest = await crypto.subtle.digest(
        'SHA-256',
        await response.arrayBuffer()
      );
      return Array.from(new Uint8Array(digest), byte =>
        byte.toString(16).padStart(2, '0')
      ).join('');
    }, path);
  const digestA = await fetchDigest();
  const picture = {
    id: 'tile-9002',
    label: token,
    image: path,
    source: {
      provider: 'tuyujia-curated',
      originalId: 'glasses_case',
      name: '图语家',
      license: 'curated',
      sourceUrl: 'https://example.test/glasses_case'
    }
  };
  const record = {
    id: 'ptds-suggested-glasses-case',
    normalizedToken: token,
    status: 'suggested',
    suggestedPictograms: [picture],
    contextualVisualReview: {
      intent: token,
      preferredId: picture.id,
      reviews: [
        { id: picture.id, image: path, sha256: digestA, verdict: 'match' }
      ]
    }
  };
  await page.evaluate(
    ({ key, record }) => localStorage.setItem(key, JSON.stringify([record])),
    {
      key: missingKey,
      record
    }
  );
  await page.reload();
  await openReceiver(page, hasTouch, true);
  await match(page, token, hasTouch);
  const target = () => row(workspace(page), token);
  await expect(target()).toContainText('已暂配，可更换');
  await expect(
    target().locator('.CommunicationSupportPanel__matchPreview img')
  ).toHaveAttribute('src', imageA);

  currentImage = imageB;
  expect(await fetchDigest()).not.toBe(digestA);
  await page.reload();
  const persisted = await page.evaluate(
    key => JSON.parse(localStorage.getItem(key)),
    missingKey
  );
  expect(
    persisted.find(item => item.id === record.id).contextualVisualReview.reviews
  ).toContainEqual(
    expect.objectContaining({ id: picture.id, image: path, sha256: digestA })
  );
  await openReceiver(page, hasTouch);
  const recheck = () =>
    page.waitForResponse(
      response =>
        new URL(response.url()).pathname === path &&
        response.request().resourceType() === 'xhr' &&
        response.ok()
    );
  const automatic = recheck();
  await match(page, token, hasTouch);
  expect(await (await automatic).body()).toEqual(
    Buffer.from(imageB.split(',')[1], 'base64')
  );
  const candidate = target()
    .getByRole('group', { name: token + '的在线补图候选' })
    .getByRole('button');
  await expect(candidate).toBeVisible();
  const manual = recheck();
  await activate(candidate, hasTouch);
  await manual;
  await expect(workspace(page)).toContainText(
    '候选图片下载或核验未完成，可重试。'
  );
  await expect(target()).not.toContainText('已暂配，可更换');
  await expect(
    target().locator('.CommunicationSupportPanel__matchPreview img')
  ).toHaveCount(0);
});
