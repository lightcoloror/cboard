/* eslint-env node */
const { chromium } = require('playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
let root, build, tag, base;
const h = fs.readFileSync(
  path.resolve(__dirname, '../tests/offline/helpers/communicationSupport.js'),
  'utf8'
);
// Reuse the repository-owned deterministic TTS fixture; no remote code is evaluated.
// eslint-disable-next-line no-new-func
const installTts = new Function(
  'return ' +
    h
      .slice(
        h.indexOf('export async function installBrowserTtsHarness('),
        h.indexOf('export async function completeCommunicationOnboarding')
      )
      .replace(/^export /, '')
)();
const languageFiles = { en: [], zh: [] };
const source = '我今晚不回家吃饭，明晚七点半请你带两瓶水。';
const cases = [
  source,
  '我今晚回家吃饭',
  '我今晚不回家吃饭',
  '我明晚回家吃饭',
  '我要洗手液',
  '我要洗衣液',
  '你今晚回家吃饭'
];
const report = { tag, languageFiles, source, cases, runs: [] };
const intlProbe = () => {
  const n = document.querySelector('.CommunicationSupportPanel');
  if (!n) return null;
  const key = Object.keys(n).find(
    k => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber')
  );
  let f = n[key];
  while (f) {
    const p = f.memoizedProps;
    if (p && p.intl) {
      const m = p.intl.messages || {};
      return {
        locale: p.intl.locale,
        keys: Object.keys(m).length,
        no: m['symbol.descriptiveState.no'] || null,
        please: m['cboard.symbol.please'] || null,
        boardIds: (p.boards || []).map(b => b.id)
      };
    }
    f = f.return;
  }
  return null;
};
async function run(
  id,
  {
    holdEnglish = false,
    holdChinese = false,
    locale = 'en-US',
    profile = id,
    imagesFail = false
  } = {}
) {
  const r = { id, locale, requests: [], snapshots: [] };
  const c = await chromium.launchPersistentContext(
    path.join(root, tag + '-profile-' + profile),
    {
      channel: 'chrome',
      headless: true,
      viewport: { width: 1280, height: 900 },
      locale,
      serviceWorkers: 'block'
    }
  );
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  let released = !(holdEnglish || holdChinese);
  try {
    await c.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(base).origin || u.pathname.startsWith('/api/')) {
        r.requests.push({ path: u.pathname, blocked: true });
        return route.abort();
      }
      const file = u.pathname.split('/').pop(),
        lang = languageFiles.en.includes(file)
          ? 'en'
          : languageFiles.zh.includes(file)
          ? 'zh'
          : null;
      if (lang)
        r.requests.push({
          path: u.pathname,
          lang,
          phase: 'requested',
          time: Date.now()
        });
      if (
        ((holdEnglish && lang === 'en') || (holdChinese && lang === 'zh')) &&
        !released
      )
        await gate;
      if (imagesFail && /\.(png|svg|jpg|webp)$/.test(u.pathname))
        return route.abort();
      await route.continue();
      if (lang)
        r.requests.push({
          path: u.pathname,
          lang,
          phase: 'released',
          time: Date.now()
        });
    });
    const p = c.pages()[0];
    await installTts(p);
    p.setDefaultTimeout(12000);
    const snapshot = async (label, text = source) => {
      if (!(await p.locator('#receiver-input').isVisible()))
        await p
          .locator('.CommunicationSupportPanel')
          .getByRole('button', { name: '接收理解', exact: true })
          .click();
      const first = p.getByRole('button', { name: '开始使用', exact: true });
      if (await first.isVisible()) await first.click();
      const previous = await p.evaluate(() =>
        Math.max(
          0,
          ...JSON.parse(
            localStorage.getItem('cboard_communication_receiver_records') ||
              '[]'
          ).map(r => r.updatedAt || 0)
        )
      );
      await p.locator('#receiver-input').fill(text);
      await p
        .getByRole('button', { name: '生成图片序列', exact: true })
        .click();
      await p.getByRole('textbox', { name: '分词结果（可修改）' }).waitFor();
      await p.waitForFunction(
        previous =>
          JSON.parse(
            localStorage.getItem('cboard_communication_receiver_records') ||
              '[]'
          ).some(r => r.updatedAt > previous && r.output.length > 0),
        previous
      );
      const rows = await p.evaluate(() =>
        JSON.parse(
          localStorage.getItem('cboard_communication_receiver_records') || '[]'
        )
      );
      const record = rows.reduce(
        (a, b) => (!a || a.updatedAt < b.updatedAt ? b : a),
        null
      );
      const x = {
        label,
        requestedText: text,
        intl: await p.evaluate(intlProbe),
        htmlLang: await p.locator('html').getAttribute('lang'),
        boardLabels: await p
          .locator('button.Tile .Symbol__label')
          .allTextContents(),
        input: record.inputText,
        output: record.output.map(t => ({
          id: t.id,
          label: t.label,
          textOnly: !!t.textOnly
        })),
        sequence: record.pictogramSequence,
        segmentation: await p
          .getByRole('textbox', { name: '分词结果（可修改）' })
          .inputValue()
      };
      assert.equal(x.input, text);
      assert.equal(x.intl.no, '不');
      assert.equal(x.intl.please, '请');
      r.snapshots.push(x);
      return x;
    };
    const earlyEnglishFinished = holdChinese
      ? p.waitForEvent('requestfinished', {
          predicate: req =>
            languageFiles.en.includes(
              new URL(req.url()).pathname.split('/').pop()
            )
        })
      : null;
    await p.goto(base + '/board/root');
    if (holdChinese) {
      await earlyEnglishFinished;
      await p.evaluate(
        () =>
          new Promise(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          )
      );
      r.pendingLanguage = {
        panelCount: await p.locator('.CommunicationSupportPanel').count(),
        englishCompleted: true,
        chineseHeld: true
      };
      assert.equal(
        r.pendingLanguage.panelCount,
        0,
        'Do not expose matching against old English messages under the current Chinese language'
      );
      await p.screenshot({
        path: path.join(root, tag + '-' + id + '-language-pending.png')
      });
      const finished = p.waitForEvent('requestfinished', {
        predicate: req =>
          languageFiles.zh.includes(
            new URL(req.url()).pathname.split('/').pop()
          )
      });
      released = true;
      release();
      await finished;
    }
    await p.locator('.CommunicationSupportPanel').waitFor();
    const skip = p.locator('[data-test-id="button-skip"]');
    if (await skip.isVisible()) await skip.click();
    for (const text of cases) await snapshot('active-language-ready', text);
    if (holdEnglish) {
      const finished = p.waitForEvent('requestfinished', {
        predicate: req =>
          languageFiles.en.includes(
            new URL(req.url()).pathname.split('/').pop()
          )
      });
      released = true;
      release();
      await finished;
      for (const text of cases)
        await snapshot('after-stale-English-completion', text);
    }
    await p.screenshot({
      path: path.join(root, tag + '-' + id + '-matched.png'),
      fullPage: true
    });
    r.audio = await p.evaluate(() => window.__cboardTtsHarness.calls);
    r.modelAttempts = r.requests.filter(x => /gpt|funding|usage/.test(x.path));
    assert.equal(r.audio.length, 0);
    assert.deepEqual(r.modelAttempts, []);
    r.success = true;
  } catch (e) {
    r.error = e.stack;
    r.success = false;
  } finally {
    released = true;
    release();
    await c.close();
    report.runs.push(r);
    fs.writeFileSync(
      path.join(root, tag + '-browser-results.json'),
      JSON.stringify(report, null, 2)
    );
    console.log(
      id,
      r.success,
      r.snapshots.map(x => ({
        lang: x.htmlLang,
        ids: x.output.map(y => y.id)
      })),
      r.error?.slice(0, 120)
    );
  }
}
async function main() {
  root = process.env.CONSISTENCY_EVIDENCE_DIR;
  build = process.env.CONSISTENCY_BUILD;
  tag = process.env.CONSISTENCY_TAG || 'candidate';
  base = process.env.CONSISTENCY_BASE;
  assert(
    root && build && base,
    'Explicit isolated evidence directory, URL and production build required'
  );
  fs.mkdirSync(root, { recursive: true });
  report.tag = tag;
  for (const file of fs
    .readdirSync(path.join(build, 'static/js'))
    .filter(n => n.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(build, 'static/js', file), 'utf8');
    if (s.includes('symbol.descriptiveState.no":"no"') && s.includes('Go back'))
      languageFiles.en.push(file);
    if (s.includes('symbol.descriptiveState.no":"\\u4e0d"'))
      languageFiles.zh.push(file);
  }

  await run('late-zh-cold', { holdChinese: true, profile: 'cold-warm' });
  await run('same-profile-reopen', { profile: 'cold-warm' });
  await run('late-old-english', { holdEnglish: true });
  await run('fixed-zh-cold', { locale: 'zh-CN' });
  await run('fixed-zh-images-blocked', { locale: 'zh-CN', imagesFail: true });
  assert(
    report.runs.every(r => r.success),
    'Every controlled startup must pass; inspect evidence for failures'
  );
  const expected = report.runs[0].snapshots;
  for (const r of report.runs)
    for (const x of r.snapshots) {
      const reference = expected.find(s => s.requestedText === x.requestedText);
      assert.deepEqual(
        x.output,
        reference.output,
        'Same source must keep ordered candidate identities across launches'
      );
      assert.equal(x.segmentation, reference.segmentation);
      assert.deepEqual(x.intl.boardIds, reference.intl.boardIds);
    }
  report.pass = true;
  fs.writeFileSync(
    path.join(root, tag + '-browser-results.json'),
    JSON.stringify(report, null, 2)
  );
  return report;
}
module.exports = main;
if (require.main === module)
  main().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
