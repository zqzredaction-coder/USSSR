// Run with playwright-core and CHROMIUM_PATH, like startup.test.cjs.
// Exercise the packed SugarCube story, not a second implementation of the feed.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); });
after(async () => { await browser?.close(); });

async function ready(page, name) {
  await page.waitForFunction(title => window.SugarCube?.State.passage === title &&
    !document.documentElement.hasAttribute('data-init') && !document.querySelector('.passage-in'), name);
  assert.deepEqual(await page.locator('#passages .error-view, #passages span.error[title], dialog[open]').allTextContents(), []);
}

async function camp(t) {
  const page = await browser.newPage({ offline: true, locale: 'ru-RU', viewport: { width: 390, height: 844 } });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('dialog', d => { errors.push(d.message()); return d.dismiss(); });
  page.on('pageerror', err => errors.push(err.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(pathToFileURL(path.join(root, 'public.html')).href);
  await ready(page, 'Main_Menu');
  await page.evaluate(() => {
    const { State, settings, setup } = SugarCube;
    settings.nsfwEnabled = true;
    Object.assign(State.variables, {
      turn: 5, user: 'Ветер', hearthAge: 25, hearthAdult: true, pops: 20,
      belief: 100, food: 400, goods: 50, resources: 200, stability: 20, zeal: 20
    });
    setup.eventEngine.ensureState();
  });
  return page;
}

const card = (page, id) => page.locator(`[data-fl-id="${id}"]`);
const openEvent = (page, id) => card(page, id).locator('button.event-action').click();
const balance = page => page.evaluate(() => {
  const v = SugarCube.State.variables;
  return [v.resources, v.zeal, v.food, v.goods, v.belief, v.stability, v.firelight?.personal || 0];
});

test('native details lazily show the scene, keep the plan breakdown and pay once per occurrence', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    State.variables.seasonPlanFlags = { gather_resources: true, breed: true };
    setup.seasonPlan.applySelectedPlans();
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  const before = await balance(page);
  assert.equal(before.at(-1), 0);
  assert.equal(await page.locator('.fl-media, .fl-route, .fl-option').count(), 0);
  const first = card(page, 'sp_gather');
  await openEvent(page, 'sp_gather');
  await first.locator('.event-card-body .fl-media').waitFor();
  assert.equal(await first.locator('.event-delta--breakdown .fl-gains').count(), 1);
  const checkReading = index => first.evaluate((el, index) => {
    const extra = ChieftainBook.stories.get(`gather_resources:${index}`);
    const copy = el.querySelector('.fl-reading').textContent;
    return copy.includes(ChieftainBook.paths.sp_gather.text) && copy.includes(extra.text) &&
      el.querySelector('.fl-media').getAttribute('src') === extra.media;
  }, index);
  assert.ok(await checkReading(0));
  const paid = await balance(page);
  assert.ok(paid[0] > before[0]);
  assert.equal(paid.at(-1), 1);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.hearth.seen['gather_resources:0']), true);
  await openEvent(page, 'sp_gather');
  assert.equal(await first.locator('.fl-media').count(), 0);
  await openEvent(page, 'sp_gather');
  await first.locator('.fl-media').waitFor();
  assert.deepEqual(await balance(page), paid);
  // Committing the first disclosure must not detach the remaining queue entries.
  await openEvent(page, 'sp_breed');
  const both = await balance(page);
  assert.equal(both.at(-1), 2);
  await page.reload();
  await ready(page, 'Event_Screen');
  assert.equal(await page.locator('.event-card-body .fl-media').count(), 2);
  assert.ok(await checkReading(0));
  assert.deepEqual(await balance(page), both);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    State.variables.turn++;
    State.variables.eventQueue = [];
    State.variables.seasonPlanFlags = { gather_resources: true };
    setup.seasonPlan.applySelectedPlans();
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, 'sp_gather');
  assert.ok(await checkReading(1));
  assert.equal((await balance(page)).at(-1), 3);
});

test('story scenes do not choose a branch; a hearing has one result and a working return', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    setup.eventEngine.queueMajorEventById('tutorial_0');
    setup.eventEngine.queueMajorEventById('fire_salt');
    Engine.play('Event_Screen');
  });
  await openEvent(page, 'tutorial_0');
  await ready(page, 'Event_Tutorial_0');
  assert.equal(await page.locator('[data-fl-scene="tutorial_0"] .fl-media').count(), 1);
  assert.equal(await page.evaluate(() => SugarCube.setup.fire.checkBonus('charisma')), 2);
  const paid = await balance(page);
  await page.locator('.hub-buttons button').click();
  await ready(page, 'Event_Tutorial_1');
  assert.equal(await page.locator('.fl-media').count(), 0);
  await page.locator('.hub-buttons button').click();
  await ready(page, 'Event_Screen');
  assert.equal((await balance(page)).at(-1), paid.at(-1));
  await openEvent(page, 'fire_salt');
  await ready(page, 'Fire_Hearing');
  assert.equal(await page.locator('.fl-case .fl-media').count(), 1);
  const result = await balance(page);
  await page.evaluate(() => SugarCube.Engine.show());
  await ready(page, 'Fire_Hearing');
  assert.deepEqual(await balance(page), result);
  await page.locator('.fl-case button').click();
  await ready(page, 'Event_Screen');
  assert.equal(await page.evaluate(() => SugarCube.State.variables.eventQueue.some(e => SugarCube.setup.eventEngine.blocksTurn(e))), false);
});

test('Nara’s return is an event opening, not a quest exit; both rewards are applied once', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, State, Engine } = SugarCube;
    setup.campNpcs.addWildling();
    setup.people.syncCampNpcsToPeople();
    setup.wildlingSecondQuest.ensureState().questFlags.q_wildling_final_route = 'love';
    setup.wildlingFinal.finishDeparture();
    State.variables.turn++;
    if (!setup.wildlingFinal.tryQueueReturn()) throw Error('Return not queued');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  const before = await balance(page);
  await openEvent(page, 'major_wildling_final_return');
  await ready(page, 'Event_Major_WildlingFinal_Return');
  assert.equal(await page.locator('[data-fl-scene="major_wildling_final_return"] .fl-media').count(), 1);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  const extra = await page.evaluate(() => SugarCube.State.variables.currentEvent.fireResult.gains.resources || 0);
  assert.equal(paid[0], before[0] + 65 + extra);
  await page.evaluate(() => SugarCube.Engine.show());
  await ready(page, 'Event_Major_WildlingFinal_Return');
  assert.deepEqual(await balance(page), paid);
});

test('a native response redraws the report without removing the scene or paying twice', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    if (!setup.npcDeathDebug.forceDeath('old_age').ok) throw Error('Missing incident');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  const report = card(page, 'minor_npc_death_aftermath');
  await openEvent(page, 'minor_npc_death_aftermath');
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await report.locator('[data-action-id="npc_death_family_handles"]').click();
  assert.equal(await report.locator('.event-inline-actions').count(), 0);
  assert.equal(await report.locator('.fl-reading').count(), 1);
  await openEvent(page, 'minor_npc_death_aftermath');
  await openEvent(page, 'minor_npc_death_aftermath');
  assert.equal(await report.locator('.fl-media').count(), 1);
  assert.equal((await balance(page)).at(-1), 1);
});

test('age notices, legacy age fields and the content switch cannot reveal a scene or block an old case', async t => {
  const page = await camp(t);
  const flags = await page.evaluate(() => {
    const { setup, State, Engine, settings } = SugarCube;
    const deaths = setup.npcDeath.ensureState();
    deaths.incidents.recent = { victim: { ageGroup: 'adolescent' } };
    deaths.archive.past = { victim: { ageGroup: 'mature' }, cause: { killer: { age: 17 } } };
    const flags = [ { id: 'minor_npc_age_development' }, { data: { age: 17 } },
      { event: { data: { npc: { ageCategory: 'teen' } } } }, { data: { ageGroup: 'child' } },
      { data: { incidentId: 'recent' } }, { event: { data: { incidentId: 'past' } } },
      { pairingState: { data: { partner: { age: 16 } } } } ];
    const illustrated = entry => !!setup.fire.present(entry, { title: 'News' }).illustrated;
    const visible = flags.map(illustrated);
    State.variables.hearthAge = 17;
    visible.push(illustrated({ id: 'sp_gather' }));
    State.variables.hearthAge = 25;
    setup.eventEngine.queueMajorEventById('fire_salt');
    settings.nsfwEnabled = false;
    setup.eventEngine.queueNormalEvent({ id: 'sp_silk_house', title: 'Report' });
    Engine.play('Event_Screen');
    return visible;
  });
  assert.ok(flags.every(flag => !flag));
  await openEvent(page, 'sp_silk_house');
  assert.equal(await page.locator('.fl-media, .fl-reading').count(), 0);
  assert.ok(await card(page, 'sp_silk_house').evaluate(el => el.innerText.includes(ChieftainBook.plans.silk_house.plainName)));
  await openEvent(page, 'fire_salt');
  await ready(page, 'Fire_Hearing');
  assert.equal(await page.locator('.fl-media').count(), 0);
  await page.locator('.fl-case button').click();
  await ready(page, 'Event_Screen');
  assert.equal((await balance(page)).at(-1), 0);
});

test('regional stories are displayed per report but paid per theme and turn', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    Engine.play('Event_Screen');
    const panel = document.querySelector('.event-tab-panel--rumors');
    for (const id of ['one', 'two']) {
      panel.append(setup.foreignReports.renderRow({
        id, title: 'Торговля', activityKey: 'trade', family: 'trade', effects: []
      }));
    }
  });
  await page.locator('.event-tab').last().click();
  const first = page.locator('[data-report-id="one"]');
  const second = page.locator('[data-report-id="two"]');
  await first.locator('.foreign-disclosure-toggle').click();
  await first.locator('.foreign-report-detail .fl-media').waitFor();
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await second.locator('.foreign-disclosure-toggle').click();
  await second.locator('.fl-media').waitFor();
  await page.locator('.event-tab').first().click();
  assert.equal(await page.locator('.foreign-report-detail .fl-media').count(), 0);
  assert.deepEqual(await balance(page), paid);
});

test('the weather ritual waits for a choice, then restores the result rather than paying again', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, Engine, setup } = SugarCube;
    State.variables.ritualResult = {
      id: 'bargainWithSky', passage: 'Ritual_Result', turn: State.variables.turn,
      lines: [], pendingSubtypeChoice: true, subtypeChoiceState: setup.worldSeason.getNextSeasonChoiceState()
    };
    Engine.play('Ritual_Result');
  });
  await ready(page, 'Ritual_Result');
  assert.equal(await page.locator('.fl-media').count(), 0);
  await page.locator('[data-ritual-subtype-choice]').first().click();
  await page.locator('[data-rr-narrative] .fl-media').waitFor();
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await page.reload();
  await ready(page, 'Ritual_Result');
  assert.equal(await page.locator('[data-ritual-subtype-choice]').count(), 0);
  assert.equal(await page.locator('[data-rr-narrative] .fl-media').count(), 1);
  assert.deepEqual(await balance(page), paid);
});

test('all authored events and archive entries resolve to packaged files', async t => {
  const page = await camp(t);
  const files = await page.evaluate(() => {
    const { paths, cases, art, stories } = ChieftainBook;
    const rows = [...Object.values(paths), ...Object.values(cases)];
    if (rows.some(r => !r.text || !art[r.media] || !r.reward)) throw Error('Incomplete event');
    if (Array.from(stories.values()).some(s => !s.text || !art.includes(s.media))) throw Error('Incomplete reading');
    return Array.from(new Set(rows.map(r => art[r.media])));
  });
  assert.equal(files.length, 47);
  for (const file of files) assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
});
