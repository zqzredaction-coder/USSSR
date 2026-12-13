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

async function answer(page, key, destination) {
  await page.locator(`[data-fire-choice="${key}"]`).click();
  if (destination) await ready(page, destination);
}

async function proceed(page, destination = 'Event_Screen') {
  await page.locator('.hub-buttons button').click();
  await ready(page, destination);
}

async function redraw(page, passage) {
  const before = await balance(page);
  await page.evaluate(() => SugarCube.Engine.show());
  await ready(page, passage);
  assert.deepEqual(await balance(page), before);
}

async function expectScene(page, key) {
  assert.equal(await page.locator('#passages .fl-media').count(), 1);
  assert.equal(await page.locator(`[data-fl-scene="${key}"] figure.story-media .fl-media`).count(), 1);
  assert.equal(await page.locator('#passages .fl-award').count(), 1);
}

test('opening or closing details does not spend the gift; the separate reply keeps the plan breakdown', async t => {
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
  const first = card(page, 'sp_gather');
  for (let i = 0; i < 3; i++) await openEvent(page, 'sp_gather');
  assert.equal(await first.locator('.event-delta--breakdown').count(), 1);
  assert.equal(await page.locator('.fl-gains, .fl-media, .fl-reading').count(), 0);
  assert.deepEqual(await balance(page), before);
  assert.equal(await page.evaluate(() => !!SugarCube.State.variables.hearth.seen['gather_resources:0']), false);
  const checkReading = async index => {
    await answer(page, 'sp_gather', 'Fire_Chronicle');
    await expectScene(page, 'sp_gather');
    assert.ok(await page.locator('[data-fl-scene="sp_gather"]').evaluate((el, index) => {
      const extra = ChieftainBook.stories.get(`gather_resources:${index}`);
      return el.textContent.includes(ChieftainBook.paths.sp_gather.text) && el.textContent.includes(extra.text) &&
        el.querySelector('.fl-media').getAttribute('src') === extra.media;
    }, index));
  };
  await checkReading(0);
  const paid = await balance(page);
  assert.ok(paid[0] > before[0]);
  assert.equal(paid.at(-1), 1);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.hearth.seen['gather_resources:0']), true);
  await page.reload();
  await ready(page, 'Fire_Chronicle');
  await expectScene(page, 'sp_gather');
  assert.deepEqual(await balance(page), paid);
  await proceed(page);
  assert.equal(await first.locator('.event-delta--breakdown .fl-gains').count(), 1);
  assert.equal(await first.locator('.fl-media').count(), 0);
  await checkReading(0);
  assert.deepEqual(await balance(page), paid);
  await proceed(page);
  // Restoring the first report must not detach the remaining queue entries.
  await openEvent(page, 'sp_breed');
  assert.deepEqual(await balance(page), paid);
  await answer(page, 'sp_breed', 'Fire_Chronicle');
  await expectScene(page, 'sp_breed');
  const both = await balance(page);
  assert.equal(both.at(-1), 2);
  await proceed(page);
  await page.reload();
  await ready(page, 'Event_Screen');
  assert.equal(await page.locator('.event-card-body .fl-media').count(), 0);
  assert.equal(await page.locator('.event-card-body .fl-gains').count(), 2);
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
  await checkReading(1);
  assert.equal((await balance(page)).at(-1), 3);
});

test('a direct story reply leaves the original Twine action intact; a hearing has two exclusive outcomes', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    setup.eventEngine.queueMajorEventById('tutorial_0');
    setup.eventEngine.queueMajorEventById('fire_salt');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, 'tutorial_0');
  await ready(page, 'Event_Tutorial_0');
  const bonus = () => page.evaluate(() => SugarCube.setup.fire.checkBonus('charisma'));
  assert.equal(await bonus(), 0);
  assert.equal(await page.locator('.fl-media').count(), 0);
  const original = await page.locator('.hub-buttons button:not([data-fire-choice])').elementHandle();
  await answer(page, 'tutorial_0');
  await expectScene(page, 'tutorial_0');
  assert.ok(await original.evaluate(el => el.isConnected));
  assert.equal(await bonus(), 2);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await page.reload();
  await ready(page, 'Event_Tutorial_0');
  await expectScene(page, 'tutorial_0');
  assert.deepEqual(await balance(page), paid);
  await proceed(page, 'Event_Tutorial_1');
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.match(await page.locator('.hub-textbox').innerText(), /За свои сапоги/);
  await proceed(page);
  assert.equal(await bonus(), 0);
  assert.equal((await balance(page)).at(-1), paid.at(-1));
  await openEvent(page, 'fire_salt');
  await ready(page, 'Fire_Hearing');
  assert.equal(await page.locator('.fl-media, .fl-award').count(), 0);
  assert.equal(await page.locator('.hub-buttons [data-fire-choice]').count(), 2);
  const food = (await balance(page))[2];
  await answer(page, 'fire_salt', 'Fire_Resolve');
  await expectScene(page, 'fire_salt');
  assert.equal((await balance(page))[2], food + 14);
  await redraw(page, 'Fire_Resolve');
  assert.equal(await page.locator('[data-fire-choice]').count(), 0);
  await proceed(page);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.eventQueue.some(e => SugarCube.setup.eventEngine.blocksTurn(e))), false);
});

test('skipping a reply keeps the original route, and the regular hearing outcome has its own effect', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    setup.eventEngine.queueMajorEventById('tutorial_0');
    setup.eventEngine.queueMajorEventById('fire_salt');
    Engine.play('Event_Screen');
  });
  await openEvent(page, 'tutorial_0');
  await ready(page, 'Event_Tutorial_0');
  await page.locator('.hub-buttons button:not([data-fire-choice])').click();
  await ready(page, 'Event_Tutorial_1');
  assert.doesNotMatch(await page.locator('.hub-textbox').innerText(), /За свои сапоги/);
  await proceed(page);
  await openEvent(page, 'fire_salt');
  await ready(page, 'Fire_Hearing');
  const food = (await balance(page))[2];
  await answer(page, 'fire_salt:regular', 'Fire_Resolve');
  assert.equal((await balance(page))[2], food + 10);
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.firelight.completed.salt), 'regular');
  await proceed(page);
  assert.equal((await balance(page)).at(-1), 0);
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
  const original = await balance(page);
  assert.equal(original[0], before[0] + 65);
  assert.equal(original.at(-1), 0);
  await redraw(page, 'Event_Major_WildlingFinal_Return');
  await answer(page, 'major_wildling_final_return', 'Fire_Resolve');
  await expectScene(page, 'major_wildling_final_return');
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  const extra = await page.evaluate(() => SugarCube.State.variables.currentEvent.fireResult.gains.resources || 0);
  assert.equal(paid[0], before[0] + 65 + extra);
  await redraw(page, 'Fire_Resolve');
  await proceed(page);
  assert.deepEqual(await balance(page), paid);
});

test('the report and its native response are independent; neither reopens a resolved action', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    if (!setup.npcDeathDebug.forceDeath('old_age').ok) throw Error('Missing incident');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  const id = 'minor_npc_death_aftermath';
  const report = card(page, id);
  await openEvent(page, id);
  assert.equal((await balance(page)).at(-1), 0);
  await answer(page, id, 'Fire_Chronicle');
  await expectScene(page, id);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await proceed(page);
  await report.locator('[data-action-id="npc_death_family_handles"]').click();
  assert.equal(await report.locator('.event-inline-actions').count(), 0);
  assert.equal(await report.locator('.fl-gains').count(), 1);
  await openEvent(page, id);
  await openEvent(page, id);
  await answer(page, id, 'Fire_Chronicle');
  await expectScene(page, id);
  assert.equal((await balance(page)).at(-1), 1);
  await proceed(page);
  assert.equal(await report.locator('[data-action-id="npc_death_family_handles"]:enabled').count(), 0);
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
      { pairingState: { data: { partner: { age: 16 } } } },
      { someState: { result: { concubineB: { age: 17 } } } } ];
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
  assert.equal(await page.locator('.fl-media, [data-fire-choice]').count(), 0);
  assert.ok(await card(page, 'sp_silk_house').evaluate(el => el.innerText.includes(ChieftainBook.plans.silk_house.plainName)));
  await openEvent(page, 'fire_salt');
  await ready(page, 'Fire_Hearing');
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.equal(await page.locator('[data-fire-choice]').count(), 1);
  await answer(page, 'fire_salt:regular', 'Fire_Resolve');
  assert.equal(await page.locator('.fl-media').count(), 0);
  await proceed(page);
  assert.equal((await balance(page)).at(-1), 0);
});

test('regional stories return to the same disclosure and pay once per theme and turn', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, Engine } = SugarCube;
    State.variables.lastTribeWorldTick = {
      turn: State.variables.turn,
      allItems: ['one', 'two'].map(tribeId => ({ key: 'trade', tribeId, forceActorKnown: true, tribeName: tribeId }))
    };
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await page.locator('.event-tab').last().click();
  const cards = page.locator('.foreign-family--trade[data-report-id]');
  assert.equal(await cards.count(), 2);
  let paid;
  for (let i = 0; i < 2; i++) {
    const toggle = cards.nth(i).locator('.foreign-disclosure-toggle');
    await toggle.click();
    assert.equal(await page.locator('.fl-media').count(), 0);
    assert.equal((await balance(page)).at(-1), i);
    await cards.nth(i).locator('[data-fire-choice="news_trade"]').click();
    await ready(page, 'Fire_Chronicle');
    await expectScene(page, 'news_trade');
    if (!paid) paid = await balance(page);
    assert.equal(paid.at(-1), 1);
    await proceed(page);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await toggle.isVisible(), true);
    assert.deepEqual(await balance(page), paid);
  }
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
  assert.equal(await page.locator('[data-fire-choice]').count(), 0);
  await page.locator('[data-ritual-subtype-choice]').first().click();
  await page.locator('.ritual-result-actions [data-fire-choice]').waitFor();
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.equal((await balance(page)).at(-1), 0);
  await page.locator('.ritual-result-actions [data-fire-choice]').click();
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
    if (rows.some(r => !r.choice || !r.text || !art[r.media] || !r.reward)) throw Error('Incomplete event');
    if (Object.values(cases).some(r => !r.regular?.choice || !r.regular.text || !r.regular.reward)) throw Error('Missing route');
    if (Object.keys(cases).length !== 60 || stories.size !== 75) throw Error('Missing chapter');
    if (Array.from(stories.values()).some(s => !s.text || !art.includes(s.media))) throw Error('Incomplete reading');
    return Array.from(new Set(rows.map(r => art[r.media])));
  });
  assert.equal(files.length, 47);
  for (const file of files) assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
});
