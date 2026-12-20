const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require('@playwright/test');
const { staticPreview, releasePort, browserOptions, withPage } = require('./run-e2e.cjs');
const { back, boardTile, button, check, enter, generate, input, mode, openBoard, output, results, textToTiles } = require('./helpers/board-navigator.cjs');
const cases = require('./fixtures/receiver-b1.json');

const full = page => page.getByRole('dialog', { name: '接收端全屏展示' });
const pictures = scope => scope.locator('.CommunicationSupportPanel__displayItem img');
const answer = scope => scope.getByRole('region', { name: '看图作答' });
const imageIds = row => row.tiles.map(tile => tile.tileId || tile.assetPath);

async function openFull(page) {
  await page.getByRole('button', { name: /^(全屏展示|确认并全屏播报|由伙伴辅助展示)$/ }).first().click();
  const proceed = button(page, '我会辅助解释，继续展示');
  if (await proceed.isVisible()) await proceed.click();
  await check(full(page)).toBeVisible();
  return full(page);
}

async function reopenHistory(page, sentence) {
  await openBoard(page);
  await mode(page, 'receive');
  await page.getByText('最近历史', { exact: true }).click();
  const row = page.locator('.CommunicationSupportPanel__historyRow').filter({ hasText: sentence }).first();
  await button(row, '查看确认快照').click();
  const dialog = page.getByRole('dialog', { name: '历史回看' });
  await check(dialog).toBeVisible();
  return dialog;
}

async function capturePair(page, out, name) {
  const dialog = full(page);
  await check.poll(() => pictures(dialog).evaluateAll(images =>
    images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  await page.screenshot({ path: path.join(out, name + '-regular.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const style = await page.addStyleTag({ content: `
    .CommunicationSupportPanel__displayScreen { font-size: 1.5rem; }
    .CommunicationSupportPanel__displayScreen .Symbol__label,
    .CommunicationSupportPanel__originalText,
    .CommunicationSupportPanel__answerOption > span:last-child,
    .CommunicationSupportPanel__withdrawalLabel { visibility: hidden !important; }
  ` });
  const width = await dialog.locator('.CommunicationSupportPanel__displayScreen')
    .evaluate(element => [element.clientWidth, element.scrollWidth]);
  assert(width[1] <= width[0] + 1, 'wide content in narrow viewport');
  const cropped = await dialog.locator('.CommunicationSupportPanel__displayItem--relation').evaluateAll(cards =>
    cards.some(card => {
      const image = card.querySelector('img')?.getBoundingClientRect();
      const outer = card.getBoundingClientRect();
      return image && (image.top < outer.top - 1 || image.bottom > outer.bottom + 1);
    }));
  assert.equal(cropped, false, 'relation picture is cropped in the narrow viewport');
  await page.screenshot({ path: path.join(out, name + '-masked-muted-narrow-large.png') });
  await style.evaluate(node => node.remove());
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function verify(page, id, observations, out) {
  if (id === 'H08') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const [index, original] of observations.entries()) {
      const pasted = {};
      await textToTiles(page, original.sentence, pasted, () => null, async (field, text) => {
        await field.fill('');
        await page.evaluate(value => navigator.clipboard.writeText(value), text);
        await field.press('Control+v');
        await check(field).toHaveValue(text);
      });
      assert.deepEqual(imageIds(pasted), imageIds(original));
      assert.deepEqual(pasted.receiverRows.map(item => item.token), original.receiverRows.map(item => item.token));
      original.paste = imageIds(pasted);

      await page.getByRole('button', { name: /^(说话，转成图片|语音输入)$/ }).click();
      await page.waitForFunction(() => typeof window.__acceptSyntheticTranscript === 'function');
      await page.evaluate(text => window.__acceptSyntheticTranscript(text), original.sentence);
      await check(input(page)).toHaveValue(original.sentence);
      if (index < 3) {
        // These mixed Cantonese clauses require review before matching.
        await check(page.getByText('请核对识别文字，再转成图片。', { exact: true })).toBeVisible();
        await check(results(page)).not.toBeVisible();
        await generate(page).click();
        original.transcriptReviewed = true;
      }
      await check(full(page)).not.toBeVisible();
      const previews = results(page).locator('.CommunicationSupportPanel__matchPreview').filter({ has: page.locator('.Symbol') });
      await check(previews).toHaveCount(original.tiles.length);
      const voice = await previews.evaluateAll(nodes => nodes.map(node =>
        node.getAttribute('data-tile-id') || node.querySelector('.Symbol').getAttribute('image')));
      assert.deepEqual(voice, imageIds(original));
      original.transcript = voice;
    }
    assert(observations[1].tiles.some(tile => tile.label === '不要'));
    assert(observations[2].tiles.some(tile => tile.label === '冷水'));
    return;
  }
  for (const observation of observations) {
    await textToTiles(page, observation.sentence, {}, () => null);
    const dialog = await openFull(page);
    if (id === 'H03') {
      const correction = observation === observations[0];
      await check(dialog.locator('[data-receiver-status="retracted"]')).toHaveCount(correction ? 1 : 0);
      if (correction) {
        await check(pictures(dialog)).toHaveCount(2);
        await capturePair(page, out, 'H03-correction');
        await button(dialog, '没明白').click();
        await button(dialog, '全部没明白').click();
        await check(dialog).toBeHidden();
        await button(page, '我换个说法').click();
        await input(page).fill('我要喝水');
        await button(page, '取消修改并返回原记录').click();
        const history = await reopenHistory(page, observation.sentence);
        await check(history.locator('[data-receiver-status="retracted"]')).toHaveCount(1);
        await check(pictures(history)).toHaveCount(2);
        await button(history, '回退').click();
        continue;
      } else if (observation === observations[1]) await capturePair(page, out, 'H03-negation');
    }
    if (id === 'H04') {
      await capturePair(page, out, 'H04-' + (observations.indexOf(observation) + 1));
    }
    if (id === 'H19') {
      const question = [0, 2].includes(observations.indexOf(observation));
      await check(answer(dialog)).toHaveCount(question ? 1 : 0);
      if (question) {
        await check(button(answer(dialog), '去厕所')).toBeVisible();
        await check(button(answer(dialog), '不去厕所')).toBeVisible();
      }
      if (observation === observations[0] || observation === observations[1])
        await capturePair(page, out, 'H19-' + (question ? 'question' : 'statement'));
    }
    if (id === 'H01' && observation === observations[0]) {
      const choices = answer(dialog);
      await check(choices.getByText('未作答')).toBeVisible();
      for (const label of ['水', '茶', '两样都不要', '不确定']) {
        const option = button(choices, label);
        await option.click();
        await check(option).toHaveAttribute('aria-pressed', 'true');
        await check(choices.getByText('待确认')).toBeVisible();
        await button(choices, '确认作答').click();
        await check(choices.getByText('已确认')).toBeVisible();
      }
      await button(choices, '水').click();
      await button(choices, '取消本次选择').click();
      await check(button(choices, '不确定')).toHaveAttribute('aria-pressed', 'true');
      await button(choices, '取消这项回答').click();
      await button(choices, '确认作答').click();
      await check(choices.getByText('未作答')).toBeVisible();
      await capturePair(page, out, 'H01-beverages');
      await button(choices, '这组都不对').click();
      await check(choices.getByText('已停止这组作答')).toBeVisible();
      await check(button(dialog, '再说一次')).toBeDisabled();
      await button(choices, '撤销拒绝').click();
      await check(choices.getByText('未作答')).toBeVisible();
      await button(choices, '茶').click();
      await button(choices, '确认作答').click();
      await button(dialog, '没明白').click();
      await button(dialog, '全部没明白').click();
      await check(dialog).toBeHidden();
      await check(page.getByRole('region', { name: '误解修复' })).toBeVisible();
      const history = await reopenHistory(page, observation.sentence);
      await check(button(answer(history), '茶')).toHaveAttribute('aria-pressed', 'true');
      await check(button(answer(history), '两样都不要')).toHaveAttribute('aria-pressed', 'false');
      await button(history, '回退').click();
      continue;
    }
    if (id === 'H01' && observation === observations[1]) {
      await check(answer(dialog)).toHaveCount(0);
      await check(dialog.getByText(/核对否定的是哪一项/)).toBeVisible();
    }
    if (id === 'H01' && observation === observations[2]) {
      const left = answer(dialog).getByRole('group', { name: '左手' });
      const right = answer(dialog).getByRole('group', { name: '右手' });
      await button(left, '左手不痛').click();
      await button(answer(dialog), '确认作答').click();
      await check(left.getByText('已确认')).toBeVisible();
      await check(right.getByText('未作答')).toBeVisible();
    }
    await button(dialog, '回退').click();
    await check(dialog).toBeHidden();
  }
}

async function run(build, out, option) {
  build = path.resolve(build);
  await fs.mkdir(out, { recursive: true });
  const server = staticPreview(build).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const manifest = JSON.parse(await fs.readFile(path.join(build, 'asset-manifest.json'), 'utf8'));
  const entry = manifest.files['main.js'];
  const sha256 = createHash('sha256').update(await fs.readFile(path.join(build, entry))).digest('hex');
  const report = { rows: [], port, portReleased: false, sha256 };
  let browser;
  try {
    browser = await chromium.launch(browserOptions());
    for (const [id, sentences] of Object.entries(cases)) {
      const row = { id, observations: [] };
      report.rows.push(row);
      await withPage(browser, 'http://127.0.0.1:' + port, {}, row, async page => {
        await page.addInitScript(() => {
          if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
        });
        if (id === 'H08' && option === '--verify') {
          await page.route('**/sensevoice-adapter.js*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
              window.SpeechRecognition = class {
                start() {
                  window.__acceptSyntheticTranscript = (text) => {
                    delete window.__acceptSyntheticTranscript;
                    const result = [{ transcript: text }];
                    result.isFinal = true;
                    this.onresult({ results: [result], resultIndex: 0 });
                    this.onend();
                  };
                  this.onstart();
                }
                stop() { this.onend?.(); }
                abort() { this.onend?.(); }
              };
            `
          }));
        }
        await openBoard(page);
        for (const sentence of sentences) {
          const observation = { sentence };
          row.observations.push(observation);
          try {
            await textToTiles(page, sentence, observation, () => null,
              id === 'H08' && option === '--verify' ? async (field, value) => {
                await field.fill('');
                await field.pressSequentially(value);
                await check(field).toHaveValue(value);
              } : undefined);
            const review = page.locator('.CommunicationSupportPanel__results');
            observation.review = await review.innerText();
            const index = row.observations.length;
            if (index === 1 || id === 'H04' && index === 2)
              await page.screenshot({ path: path.join(out, id + '-' + index + '.png') });
          } catch (error) {
            observation.error = error.message;
          }
        }
        if (option === '--verify') {
          try {
            await verify(page, id, row.observations, out);
            row.status = 'pass';
          } catch (error) {
            row.status = 'fail';
            row.error = error.message;
            await page.screenshot({ path: path.join(out, id + '-failure.png') });
          }
        }
      });
    }
    if (option === '--verify') {
      const row = { id: 'H07' };
      report.rows.push(row);
      await withPage(browser, 'http://127.0.0.1:' + port, {}, row, async page => {
        try {
          await openBoard(page);
          await mode(page, 'express');
          const root = page.url();
          await enter(page, '饮品');
          await boardTile(page, '水', false).click();
          await check(output(page)).toHaveText(['水']);
          await back(page).click();
          await check(page).toHaveURL(root);
          await check(output(page)).toHaveText(['水']);
          row.status = 'pass';
        } catch (error) {
          row.status = 'fail';
          row.error = error.message;
          await page.screenshot({ path: path.join(out, 'H07-failure.png') });
        }
      });
      const emergency = { id: 'S02-offline' };
      report.rows.push(emergency);
      await withPage(browser, 'http://127.0.0.1:' + port, { serviceWorkers: 'allow' }, emergency, async page => {
        try {
          await page.addInitScript(() => {
            if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
          });
          await openBoard(page);
          await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 30000 });
          await page.context().setOffline(true);
          await page.reload({ waitUntil: 'domcontentloaded' });
          emergency.originReachable = await page.evaluate(() =>
            fetch('/uncached-offline-probe', { method: 'POST' }).then(() => true, () => false));
          assert.equal(emergency.originReachable, false);
          const board = page.url();
          await button(page, '紧急求助').click();
          const dialog = page.getByRole('dialog', { name: '紧急求助' });
          const fixedImages = dialog.locator('img.CommunicationSupportPanel__emergencyPictogram');
          await check.poll(() => fixedImages.evaluateAll(images => images.length > 0 &&
            images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
          await dialog.locator('[data-emergency-phrase]').first().click();
          await check(dialog.getByRole('status')).toBeVisible();
          await check(dialog.locator('a[href^="tel:"]')).toHaveCount(0);
          await check(page).toHaveURL(board);
          await page.screenshot({ path: path.join(out, 'S02-offline.png') });
          emergency.status = 'pass';
        } catch (error) {
          emergency.status = 'fail';
          emergency.error = error.message;
          await page.screenshot({ path: path.join(out, 'S02-offline-failure.png') });
        }
      });
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await releasePort(server, port);
      report.portReleased = true;
      await fs.writeFile(path.join(out, 'receiver-b1.json'), JSON.stringify(report, null, 2));
    }
  }
  if (report.rows.some(row => row.status === 'fail' || row.pageErrors.length || row.observations?.some(item => item.error)))
    process.exitCode = 1;
}

run(...process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
