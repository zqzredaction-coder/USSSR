// Developer smoke tests: npm install --no-save playwright-core
// CHROMIUM_PATH=/path/to/chromium node --test tools/startup.test.cjs
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const game = path.resolve(__dirname, '../public.html');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); });
after(async () => { await browser?.close(); });

async function ready(page, title) {
  await page.waitForFunction(name => window.SugarCube?.State.passage === name &&
    document.querySelector('#passages .passage:not(.passage-in)'), title);
  assert.deepEqual(await page.locator('#passages .error, .error-view').allTextContents(), []);
}

async function open(t, init, standalone = false) {
  let file = game;
  if (standalone) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    file = path.join(dir, 'public.html');
    fs.copyFileSync(game, file);
  }
  const page = await browser.newPage({ offline: true, locale: 'ru-RU', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { errors.push(dialog.message()); return dialog.dismiss(); });
  page.on('requestfailed', request => {
    if (!standalone && !request.failure().errorText.includes('ABORTED')) errors.push(request.url());
  });
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  if (init) await page.addInitScript(init);
  await page.goto(pathToFileURL(file).href);
  await ready(page, 'Main_Menu');
  assert.ok(await page.evaluate(() => !!SugarCube.setup.fire));
  assert.match(await page.locator('.fg-action-primary').textContent(), /Начать путь/i);
  return page;
}

async function begin(page) {
  await page.locator('.fg-action-primary button').click();
  await ready(page, 'Age_Check');
  await page.locator('.system-notice-actions button').first().click();
  await ready(page, 'Age1_World_Gen');
  await page.locator('.worldgen-actions button').click();
  await ready(page, 'START');
  await page.locator('#passages button').first().click();
  await ready(page, 'Vessel_Creation');
}

const save = page => page.evaluate(() => SugarCube.Save.browser.slot.save(0, 'Проверка'));
const load = async page => {
  await page.locator('[data-save-action="load"][data-save-slot="0"]').click();
  await ready(page, 'Vessel_Creation');
};

test('normal reload, then invalid settings and missing passage do not destroy manual saves', async t => {
  const page = await open(t);
  await begin(page);
  await save(page);
  await page.reload();
  await ready(page, 'Vessel_Creation');
  assert.equal(await page.locator('#fl-startup-note').count(), 0);
  await page.evaluate(() => {
    const { session, Story, State } = SugarCube;
    session.set('state', { index: 0, delta: [{ title: 'RemovedChapter', variables: State.variables }] });
    localStorage.setItem(Story.id + '.settings', 'broken');
    localStorage.setItem('unrelated', 'keep');
  });
  await page.reload();
  await ready(page, 'Main_Menu');
  assert.match(await page.locator('#fl-startup-note').innerText(), /восстановить вкладку/);
  assert.equal(await page.evaluate(() => localStorage.getItem('unrelated')), 'keep');
  await page.locator('#fl-startup-note button').click();
  await page.getByText('Загрузить', { exact: true }).click();
  await load(page);
});

test('isolated HTML works without Web Storage or Intl.PluralRules and can export a slot', async t => {
  const page = await open(t, () => {
    delete Intl.PluralRules;
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    }
  }, true);
  assert.match(await page.locator('#fl-startup-note').innerText(), /Временный режим/);
  await page.locator('#fl-startup-note button').click();
  await begin(page);
  await save(page);
  const pending = page.waitForEvent('download');
  await page.evaluate(() => SugarCube.setup.systemSaves.exportSaves());
  const file = await pending;
  assert.match(file.suggestedFilename(), /\.savesbundle$/);
  const buffer = fs.readFileSync(await file.path());
  await page.reload();
  await ready(page, 'Main_Menu');
  await page.locator('#fl-startup-note button').click();
  await page.getByText('Загрузить', { exact: true }).click();
  await ready(page, 'System_Saves');
  assert.equal(await page.locator('[data-save-action="load"]').count(), 0);
  const choosing = page.waitForEvent('filechooser');
  await page.locator('[data-save-action="import"]').click();
  await (await choosing).setFiles({ name: file.suggestedFilename(), mimeType: 'text/plain', buffer });
  await load(page);
});

test('full session storage and disabled autoplay leave browser slots usable', async t => {
  const page = await open(t, () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, data) {
      if (this === sessionStorage && data.length > 500) throw new DOMException('Full', 'QuotaExceededError');
      return set.call(this, key, data);
    };
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
  });
  assert.deepEqual(await page.evaluate(() => [SugarCube.storage.name, SugarCube.session.name]), ['localStorage', 'memory']);
  await page.locator('#fl-startup-note button').click();
  await begin(page);
  await save(page);
  await page.reload();
  await ready(page, 'Main_Menu');
  await page.locator('#fl-startup-note button').click();
  await page.getByText('Загрузить', { exact: true }).click();
  await load(page);
});
