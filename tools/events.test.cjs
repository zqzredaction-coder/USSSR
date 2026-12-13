// Run with playwright-core and CHROMIUM_PATH, like startup.test.cjs.
// Exercise the packed SugarCube story, not a second implementation of the feed.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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

async function camp(t, directory = root) {
  const page = await browser.newPage({ offline: true, locale: 'ru-RU', viewport: { width: 390, height: 844 } });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('dialog', d => { errors.push(d.message()); return d.dismiss(); });
  page.on('pageerror', err => errors.push(err.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(pathToFileURL(path.join(directory, 'public.html')).href);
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

test('a commission is chosen and refunded in the planner, not bought from a finished report', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    setup.hearth.shapeWorld();
    Object.assign(State.variables, { energy: 1, energyMax: 1, tutorialOnboardingActive: false });
    Engine.play('SeasonPlan');
  });
  await ready(page, 'SeasonPlan');
  assert.equal(await page.locator('[data-fire-order]').count(), 26);
  const snapshot = () => page.evaluate(() => {
    const { State, setup } = SugarCube, v = State.variables;
    return [v.energy, v.food, setup.seasonPlan.isSelected('gather_resources'), setup.fire.hasOrder('gather_resources'),
      v.firelight?.personal || 0, !!v.hearth.seen['gather_resources:0']];
  });
  const before = await snapshot();
  const cost = await page.evaluate(() => SugarCube.setup.seasonPlan.getCost('gather_resources').food);
  const ordinary = '.seasonplan-action[data-season-plan-id="gather_resources"]';
  const personal = '[data-fire-order="gather_resources"]';
  const choose = async selector => {
    await page.locator(selector).click();
    await ready(page, 'SeasonPlan');
    return snapshot();
  };
  const selected = [0, before[1] - cost, true, true, 0, false];
  const terms = await page.evaluate(() => ChieftainBook.stories.get('gather_resources:0').choice);
  assert.ok((await page.locator(personal).textContent()).includes(terms));
  assert.match(await page.locator(personal).textContent(), /Материалы \+23/);
  assert.deepEqual(await choose(personal), selected);
  assert.equal(await page.locator(personal).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-fire-order="breed"]').isDisabled(), true);
  assert.deepEqual(await choose(ordinary), [0, before[1] - cost, true, false, 0, false]);
  assert.deepEqual(await choose(personal), selected);
  assert.deepEqual(await choose(personal), before);
  await choose(personal);
  await page.reload();
  await ready(page, 'SeasonPlan');
  assert.deepEqual(await snapshot(), selected);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    State.variables.turn++;
    State.variables.seasonPlanFlags.breed = true;
    setup.seasonPlan.applySelectedPlans();
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  assert.deepEqual(await page.evaluate(() => {
    const v = SugarCube.State.variables, e = v.eventQueue.find(e => e.id === 'sp_gather');
    return [e.fireResult.duskId, e.fireResult.gains.resources, e.fireResult.gains.stability, v.hearth.seen['gather_resources:0']];
  }), ['gather_resources:0', 23, -1, true]);
  const first = card(page, 'sp_gather');
  assert.equal(await page.locator('.fl-media').count(), 0);
  for (let i = 0; i < 2; i++) {
    await openEvent(page, 'sp_gather');
    assert.equal(await first.locator('.event-delta--breakdown').count(), 1);
    await expectScene(page, 'sp_gather');
    assert.ok(await first.evaluate(el => {
      const contract = ChieftainBook.stories.get('gather_resources:0');
      const base = ChieftainBook.paths.sp_gather;
      return !el.textContent.includes(base.text) && el.textContent.split(base.premise).length === 2 &&
        el.textContent.includes(contract.line) && el.textContent.includes(contract.text) &&
        el.querySelector('.fl-media').getAttribute('src') === contract.media;
    }));
    await openEvent(page, 'sp_gather');
    assert.equal(await first.locator('.fl-media').count(), 0);
  }
  await openEvent(page, 'sp_breed');
  assert.equal(await page.locator('[data-fire-choice], .fl-media').count(), 0);
  await page.reload();
  await ready(page, 'Event_Screen');
  assert.deepEqual(await balance(page), paid);
  assert.ok(await page.evaluate(() => {
    const { setup, State } = SugarCube, v = State.variables;
    v.autoSeasonPlanSet = ['gather_resources'];
    v.autoSeasonPlanEnabled = true;
    setup.seasonPlan.resetForNewTurn();
    return setup.seasonPlan.isSelected('gather_resources') && !setup.fire.hasOrder('gather_resources');
  }));
});

test('all 26 commissions share the original plan flags; relocation and both contact reports settle once', async t => {
  const page = await camp(t);
  const report = await page.evaluate(() => {
    const { State, setup, settings } = SugarCube, v = State.variables;
    setup.hearth.shapeWorld();
    const ids = Object.keys(ChieftainBook.plans);
    const apply = (list, enabled) => {
      v.turn++;
      settings.nsfwEnabled = enabled;
      v.eventQueue = [];
      v.seasonPlanFlags = Object.fromEntries(list.map(id => [id, true]));
      v.fireOrders = { ...v.seasonPlanFlags };
      setup.seasonPlan.applySelectedPlans();
      setup.fire.finishSeason();
      return v.eventQueue.filter(e => e.firePlan);
    };
    setup.seasonPlan.tryMeetOtherTribe = () => ({ status: 'fail' });
    const first = apply(ids, true);
    for (const entry of first) setup.fire.settlePlan(ChieftainBook.plans.gather_resources.id, entry);
    const credited = v.firelight.personal;
    setup.seasonPlan.tryMeetOtherTribe = () => ({ status: 'success', tribeName: 'Первый берег' });
    const [contact] = apply(['seek_other_tribes'], true);
    const [off] = apply(['gather_resources'], false);
    return [first.length, first.every(e => e.fireResult?.key === e.id), credited,
      first.some(e => e.id === 'sp_relocate'), first.some(e => e.id === 'sp_seek_fail'),
      contact.fireResult.key, contact.fireResult.duskId, off.firePlan, v.firelight.personal];
  });
  assert.deepEqual(report, [26, true, 26, true, true, 'sp_meet_tribe', 'seek_other_tribes:1', 'regular', 27]);
});

test('the seasonal cases are drawn from real work, once per season and once per cycle', async t => {
  const page = await camp(t);
  const result = await page.evaluate(() => {
    const { State, setup } = SugarCube, v = State.variables;
    setup.hearth.shapeWorld();
    Object.assign(v, { questFlags: { q_tutorial_end_complete: true }, prologueStage: 'complete' });
    const sources = Object.keys(ChieftainBook.plans), drawn = new Set();
    let direct = 0;
    for (let i = 0; i < 60; i++) {
      v.turn++;
      v.eventQueue = [];
      const source = sources[i % sources.length];
      v.seasonPlanFlags = { [source]: true };
      setup.fire.finishSeason();
      setup.fire.finishSeason();
      const queue = v.eventQueue.filter(e => e.id.startsWith('fire_'));
      if (queue.length !== 1) throw Error(`Expected a single case, got ${queue.length}`);
      const [entry] = queue;
      drawn.add(entry.id);
      if (i < sources.length && entry.fireSource === source && setup.fire.path(entry).source === source &&
          setup.fire.present(entry, {}).text.includes(setup.fire.planName(source))) direct++;
    }
    return [direct, drawn.size];
  });
  assert.deepEqual(result, [26, 60]);
});

test('a new contract replaces the last one; earlier reports and the journal keep the price that was paid', async t => {
  const page = await camp(t);
  const editions = await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube, v = State.variables;
    setup.hearth.shapeWorld();
    const id = 'gather_resources', results = [];
    for (let i = 0; i < 4; i++) {
      const quote = setup.hearth.nextStory(id);
      v.turn++;
      v.eventQueue = [];
      v.fireOrders = { [id]: true };
      v.seasonPlanFlags = { [id]: true };
      setup.seasonPlan.applySelectedPlans();
      const paid = v.eventQueue.find(e => e.id === 'sp_gather').fireResult;
      results.push([quote?.id || null, paid.duskId || null, paid.gains.resources]);
    }
    Engine.play('Hub_1');
    return results;
  });
  await ready(page, 'Hub_1');
  assert.deepEqual(editions, [0, 1, 2, 3].map(i => {
    const id = i < 3 ? `gather_resources:${i}` : null;
    return [id, id, id ? 23 : 8];
  }));
  const paid = await balance(page);
  await page.locator('[data-fl-rep]').click();
  const first = page.locator('.fl-log details').last();
  await first.locator('summary').click();
  await first.locator('.fl-media').waitFor();
  assert.ok(await first.evaluate(el => {
    const first = ChieftainBook.stories.get('gather_resources:0');
    return el.textContent.includes(first.text) && el.querySelector('.fl-media').getAttribute('src') === first.media &&
      el.textContent.includes('Материалы +23') && !el.textContent.includes(ChieftainBook.paths.sp_gather.text);
  }));
  assert.deepEqual(await balance(page), paid);
});

test('an unclaimed old invitation still pays once and never replaces a new ordinary plan', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    const entry = setup.eventEngine.queueNormalEvent({ id: 'sp_gather', title: 'Old report' });
    entry.duskId = setup.hearth.offer('gather_resources');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, 'sp_gather');
  const before = await balance(page);
  await answer(page, 'sp_gather', 'Fire_Chronicle');
  await expectScene(page, 'sp_gather');
  const paid = await balance(page);
  assert.equal(paid[0], before[0] + 23);
  await proceed(page);
  await answer(page, 'sp_gather', 'Fire_Chronicle');
  assert.deepEqual(await balance(page), paid);
});

test('a reply starts the relocation quest immediately, with one result and no bonus to unrelated checks', async t => {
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
  await answer(page, 'tutorial_0', 'Event_Tutorial_1');
  await expectScene(page, 'tutorial_0');
  assert.equal(await original.evaluate(el => el.isConnected), false);
  assert.equal(await page.locator('[data-fire-choice]').count(), 0);
  const accepted = () => page.evaluate(() => SugarCube.State.variables.quests
    .filter(q => q.id === 'q_tutorial_migration_01').map(q => q.status));
  assert.deepEqual(await accepted(), ['active']);
  assert.equal(await bonus(), 0);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await page.reload();
  await ready(page, 'Event_Tutorial_1');
  await expectScene(page, 'tutorial_0');
  assert.deepEqual(await balance(page), paid);
  assert.deepEqual(await accepted(), ['active']);
  assert.match(await page.locator('.hub-textbox').innerText(), /Пояс мне застегни/);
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
  assert.doesNotMatch(await page.locator('.hub-textbox').innerText(), /Пояс мне застегни/);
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

test('a delegated burial settles the real incident; no second answer or new award on replay', async t => {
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
  assert.equal(await report.locator('.event-inline-action-controls [data-fire-choice]').count(), 2);
  await answer(page, id, 'Fire_Chronicle');
  await expectScene(page, id);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await proceed(page);
  assert.equal(await report.locator('.event-inline-actions').count(), 0);
  assert.equal(await report.locator('.fl-gains').count(), 1);
  assert.ok(await page.evaluate(id => {
    const { State, setup } = SugarCube, e = State.variables.eventQueue.find(e => e.id === id);
    return setup.eventEngine.normalizeEntry(e).closed && e.actionStates.npc_death_family_handles.state === 'completed';
  }, id));
  await answer(page, id, 'Fire_Chronicle');
  await expectScene(page, id);
  assert.deepEqual(await balance(page), paid);
});

test('taking responsibility opens the existing hearing, not another family response', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    setup.npcDeathDebug.forceDeath('old_age');
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, 'minor_npc_death_aftermath');
  await answer(page, 'death_council', 'Event_Major_NpcDeathIntervention');
  await expectScene(page, 'death_council');
  assert.ok(await page.locator('[data-fire-way="major_npc_death_intervention"]').count());
  assert.equal(await page.evaluate(() => SugarCube.State.variables.currentEvent.id), 'major_npc_death_intervention');
  await redraw(page, 'Event_Major_NpcDeathIntervention');
});

test('the envoys notice opens the chosen council petition and preserves both answers there', async t => {
  const page = await camp(t);
  const requestId = await page.evaluate(() => {
    const { setup, State, Engine } = SugarCube, v = State.variables;
    setup.hearth.shapeWorld();
    v.federation = { active: true, name: 'Союз', cohesion: 61, members: v.tribes.slice(0, 2).map(t => t.id) };
    setup.federation.ensureState();
    const request = setup.federation.generateCouncilRequest({ type: 'dispute' });
    Engine.play('Event_Screen');
    return request.id;
  });
  await ready(page, 'Event_Screen');
  const id = 'n_federation_request_board_petition';
  await openEvent(page, id);
  await answer(page, id, 'Event_Federation_Dispute');
  await expectScene(page, id);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.currentEvent.councilRequestId), requestId);
  assert.ok(await page.locator('[data-fire-way="major_federation_dispute"]').count() >= 2);
  await redraw(page, 'Event_Federation_Dispute');
});

test('a normal answer to a camp dispute rules out the alternative without consuming its next encounter', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup, Engine } = SugarCube;
    setup.hearth.offer('Camp_Works');
    setup.fire.finishSeason();
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, 'camp_works');
  assert.match(await page.locator('[data-fire-choice=camp_works]').textContent(), /Материалы \+20/);
  await answer(page, 'camp_works:regular', 'Fire_Chronicle');
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.equal((await balance(page)).at(-1), 0);
  await proceed(page);
  assert.equal(await page.locator('[data-fire-choice="camp_works"]').count(), 0);
  assert.equal(await page.evaluate(() => SugarCube.setup.hearth.pending('Camp_Works')), 'Camp_Works:0');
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
      { someState: { result: { concubineB: { age: 17 } } } },
      { pairingState: { result: { data: { npc1: { ageGroup: 'child' } } } } } ];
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
  assert.match(await card(page, 'sp_silk_house').innerText(), /Приём гостей/);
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

test('service is an alternative ritual price, not a free reward after an ordinary rite', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, Engine } = SugarCube;
    Object.assign(State.variables, { food: 12, ritual: { sel: 'simpleOffering' } });
    Engine.play('Ritual');
  });
  await ready(page, 'Ritual');
  await page.locator('[data-ritual-begin="simpleOffering"]').click();
  await ready(page, 'Ritual_simpleOffering');
  assert.ok(await page.locator('.ritual-result-actions button').first().isDisabled());
  await answer(page, 'rite_simpleOffering', 'Ritual_Result_simpleOffering');
  const paid = await balance(page);
  assert.deepEqual(paid.slice(2, 4), [2, 40]);
  assert.equal(paid.at(-1), 1);
  await page.reload();
  await ready(page, 'Ritual_Result_simpleOffering');
  assert.deepEqual(await balance(page), paid);
  assert.equal(await page.locator('[data-rr-narrative] .fl-media').count(), 1);
  assert.equal(await page.locator('[data-fire-choice]').count(), 0);
  assert.ok(await page.evaluate(() => {
    const { State, setup } = SugarCube;
    State.variables.food = 200;
    return !setup.fire.riteAccess('simpleOffering').ok;
  }));
});

test('a negotiated weather ritual still requires the native season decision and pays only once', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { setup } = SugarCube;
    const aspects = setup.aspects.ensureState();
    aspects.primary = 'elements';
    aspects.points.elements = setup.aspects.getMaxPoints('elements');
    setup.rituals.openStart('bargainWithSky');
  });
  await ready(page, 'Ritual_bargainWithSky');
  await answer(page, 'rite_bargainWithSky', 'Ritual_Result');
  const paid = await balance(page);
  assert.equal(paid[0], 180);
  assert.equal(paid.at(-1), 1);
  assert.ok(await page.locator('[data-ritual-result-return]').isDisabled());
  await page.locator('[data-ritual-subtype-choice]').first().click();
  await page.reload();
  await ready(page, 'Ritual_Result');
  assert.equal(await page.locator('[data-ritual-subtype-choice], [data-fire-choice]').count(), 0);
  assert.equal(await page.locator('[data-rr-narrative] .fl-media').count(), 1);
  assert.deepEqual(await balance(page), paid);
});

test('all authored events and archive entries resolve to packaged files', async t => {
  const page = await camp(t);
  const files = await page.evaluate(() => {
    const { paths, cases, art, stories, plans, chapters } = ChieftainBook;
    const rows = [...Object.values(paths), ...Object.values(cases)];
    if (rows.some(r => !r.choice || !r.lead || !r.text || !art[r.media] || !r.reward)) throw Error('Incomplete event');
    if (Object.values(cases).some(r => !plans[r.source])) throw Error('Unlinked case');
    if (Object.values(paths).some(r => r.fork && !paths[r.fork])) throw Error('Orphaned choice');
    if (Object.values(paths).some(r => r.ordinary && (!r.question || !r.ordinary.text || !r.ordinary.reward || !r.ordinary.choice))) throw Error('Incomplete dispute');
    const variants = Array.from(stories.values()).filter(s => chapters[s.source].gift);
    if (variants.length !== 63 || variants.some(s => !s.choice || !s.lead || !s.line)) throw Error('Missing terms');
    if (Object.values(cases).some(r => !r.regular?.choice || !r.regular.text || !r.regular.reward)) throw Error('Missing route');
    if (Object.keys(cases).length !== 60 || stories.size !== 75) throw Error('Missing chapter');
    if (Array.from(stories.values()).some(s => !s.text || !art.includes(s.media))) throw Error('Incomplete reading');
    return Array.from(new Set(rows.map(r => art[r.media])));
  });
  assert.equal(files.length, 47);
  for (const file of files) assert.ok(fs.statSync(path.join(root, file)).size > 0, file);
});

test('early replies select their own memories and do not give training twice on redraw', async t => {
  const page = await camp(t);
  const stats = () => page.evaluate(() => {
    const v = SugarCube.State.variables;
    return [v.strength, v.charisma, v.wisdom, v.endurance, v.leadership, v.stewardship, v.pops];
  });
  const [strength] = await stats();
  await page.evaluate(() => {
    SugarCube.State.variables.height = 221;
    SugarCube.Engine.play('Your journey begins');
  });
  await ready(page, 'Your journey begins');
  const initial = await stats();
  assert.equal(initial[0], strength + 2);
  await redraw(page, 'Your journey begins');
  assert.deepEqual(await stats(), initial);
  await page.evaluate(() => { SugarCube.Engine.play('Intro_FirstYears'); });
  await ready(page, 'Intro_FirstYears');
  assert.equal(await page.locator('.fl-media').count(), 0);
  for (const [passage, story] of [
    ['TheEarlyYears', 0], ['TheLateYears', 1], ['generations'],
    ['Migration_Pressure'], ['Migration_West'], ['Migration_West_Feeling']
  ]) {
    await page.locator('.hub-buttons button').first().click();
    await ready(page, passage);
    if (story != null) {
      const expected = await page.evaluate(index => ChieftainBook.chapters.beginnings.stories[index].media, story);
      assert.equal(await page.locator('.fl-media').getAttribute('src'), expected);
    }
    const before = await stats();
    await redraw(page, passage);
    assert.deepEqual(await stats(), before);
  }
  assert.equal(await page.evaluate(() => SugarCube.State.variables.hearthPledge), true);
  assert.equal((await balance(page))[1], 13);
});

test('the two prices of recruiting seven people are final decisions, not a bonus before the same roll', async t => {
  const page = await camp(t);
  for (const [key, food, response] of [
    ['path_neighbors', 20, 'кто из вас теперь вождь'], ['river_hosts', 0, 'слушать теперь будем их']
  ]) {
    await page.evaluate(() => {
      const { State, Engine } = SugarCube;
      Object.assign(State.variables, { energy: 3, questFlags: {}, charisma: 0,
        quests: [{ id: 'q_tutorial_migration_01', status: 'active', markerRevealed: true }] });
      State.variables.turn++;
      Engine.play('Quest_Tutorial');
    });
    await ready(page, 'Quest_Tutorial');
    const before = await balance(page);
    assert.equal(await page.locator('.fl-media').count(), 0);
    assert.equal(await page.locator('[data-fire-choice]').count(), 5);
    const settlement = () => page.evaluate(() => {
      const v = SugarCube.State.variables;
      return [v.tutorialOutcome, v.questLastCheck.ok, v.questLastCheck.agreement, v.questLastCheck.roll,
        v.pops, v.energy, v.quests[0].status, v.quests[0].markerRevealed];
    });
    const pops = await page.evaluate(() => SugarCube.State.variables.pops);
    await answer(page, key, 'Quest_Tutorial_Resolve');
    const paid = await balance(page);
    const result = ['absorb', true, true, 0, pops + 7, 2, 'complete', false];
    assert.deepEqual(await settlement(), result);
    assert.equal(paid[2], before[2] + food);
    assert.equal(await page.locator('.fl-media').count(), 1);
    assert.equal(await page.locator('[data-fire-choice]').count(), 0);
    await redraw(page, 'Quest_Tutorial_Resolve');
    await page.reload();
    await ready(page, 'Quest_Tutorial_Resolve');
    assert.deepEqual(await settlement(), result);
    assert.deepEqual(await balance(page), paid);
    await page.locator('.hub-buttons a').click();
    await ready(page, 'Quest_Tutorial_End');
    assert.ok((await page.locator('.hub-textbox').innerText()).includes(response));
  }
});

test('ordinary recruitment keeps the same native die, signs and outcome on redraw with content off', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    SugarCube.settings.nsfwEnabled = false;
    SugarCube.Engine.play('Quest_Tutorial');
  });
  await ready(page, 'Quest_Tutorial');
  assert.equal(await page.locator('[data-fire-choice]').count(), 0);
  await page.getByRole('button', { name: 'Убедить их присоединиться к племени' }).click();
  await ready(page, 'Quest_Tutorial_Resolve');
  const state = () => page.evaluate(() => {
    const v = SugarCube.State.variables;
    return [v.questLastCheck, v.pops, v.aspects.points];
  });
  const first = await state();
  assert.ok(first[0].roll >= 1 && !first[0].agreement);
  await redraw(page, 'Quest_Tutorial_Resolve');
  assert.deepEqual(await state(), first);
});

test('both expedition agreements settle the original quest in one click, beside the unmodified routes', async t => {
  const page = await camp(t);
  await page.evaluate(() => { SugarCube.setup.hearth.shapeWorld(); });
  for (const [id, passage, key, destination] of [
    ['q_kael_cave_tribe_01', 'Quest_q_kael_cave_tribe_01', 'path_machi', 'Quest_q_kael_cave_tribe_bargain'],
    ['q_test_small', 'Quest_Dynamic_SmallTribe', 'path_small', 'Quest_Dynamic_SmallTribe_Bargain']
  ]) {
    const pops = await page.evaluate(([id, passage]) => {
      const { State, setup, Engine } = SugarCube, v = State.variables;
      const q = { id, status: 'active', targetX: v.campX, targetY: v.campY, markerRevealed: true, expeditionPassage: passage };
      if (id === 'q_test_small') Object.assign(q, { dynamicQuestType: 'small_tribe', shareKnowledge: true });
      v.quests = [q];
      setup.quests.setExpeditionContext(q, v.campX, v.campY);
      Engine.play(passage);
      return v.pops;
    }, [id, passage]);
    await ready(page, passage);
    assert.equal(await page.locator('.fl-media').count(), 0);
    const original = page.locator('.hub-buttons button:visible:not([data-fire-choice])');
    assert.equal(await original.count(), key === 'path_machi' ? 2 : 3);
    assert.equal(await page.locator('[data-fire-way]').count(), await original.count());
    assert.equal(await page.evaluate(() => SugarCube.State.variables.quests[0].status), 'active');
    await answer(page, key, destination);
    await expectScene(page, key);
    assert.equal(await page.locator('.hub-buttons button').count(), 1);
    const result = () => page.evaluate(() => {
      const v = SugarCube.State.variables;
      return [v.quests[0].status, v.quests[0].markerRevealed, v.pops];
    });
    const expected = ['complete', false, pops + (key === 'path_machi' ? 2 : 0)];
    assert.deepEqual(await result(), expected);
    await redraw(page, destination);
    await page.reload();
    await ready(page, destination);
    await expectScene(page, key);
    assert.deepEqual(await result(), expected);
    await proceed(page, 'Hub_1');
  }
});

test('retry consumes the notice; its two starting points are exclusive even after a redraw', async t => {
  const page = await camp(t);
  const id = 'major_unfinished_pilgrimage_retry';
  await page.evaluate(() => {
    SugarCube.setup.unfinishedPilgrimage.enableRetryEvent();
    SugarCube.Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await openEvent(page, id);
  await ready(page, 'Event_Major_UnfinishedPilgrimage_Retry');
  assert.equal(await page.evaluate(() => SugarCube.State.variables.currentEvent), null);
  assert.equal(await page.evaluate(key => SugarCube.State.variables.eventQueue.some(e => e.id === key), id), false);
  assert.equal(await page.locator('.hub-buttons button:not([data-fire-choice])').count(), 2);
  assert.equal(await page.locator('.hub-buttons [data-fire-way]').count(), 2);
  await answer(page, id);
  await redraw(page, 'Event_Major_UnfinishedPilgrimage_Retry');
  await expectScene(page, id);
  assert.equal(await page.locator('.hub-buttons button').count(), 1);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await ready(page, 'Event_Major_UnfinishedPilgrimage');
  assert.equal(await page.locator('.fl-media').count(), 0);
  assert.equal((await balance(page)).at(-1), 1);
});

test('a named companion answers in the talk panel, with one bond change and no extra visit on reload', async t => {
  const page = await camp(t);
  const before = await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    setup.campNpcs.addKael();
    setup.people.syncCampNpcsToPeople();
    State.variables.activePersonId = 'npc_kael';
    State.variables.npcTalkMenu = { npc_kael: 'category:talk' };
    const trust = setup.people.getById('npc_kael').trust;
    Engine.play('Talk_1');
    return trust;
  });
  await ready(page, 'Talk_1');
  const trust = () => page.evaluate(() => SugarCube.setup.people.getById('npc_kael').trust);
  assert.equal(await trust(), before);
  assert.equal(await page.locator('.fl-media').count(), 0);
  await page.locator('.talk-action-grid [data-fire-choice]').click();
  assert.equal(await trust(), before + 4);
  const paid = await balance(page);
  await page.reload();
  await ready(page, 'Talk_1');
  assert.equal(await page.locator('.talk-response-content .fl-media').count(), 1);
  assert.equal(await page.locator('.talk-action-grid [data-fire-choice]').count(), 0);
  assert.deepEqual(await balance(page), paid);
  assert.equal(await trust(), before + 4);
  await page.locator('.talk-action-grid button').first().click();
  await ready(page, 'Talk_1');
  assert.equal(await page.locator('.fl-media, [data-fire-choice]').count(), 0);
});

test('the trader accepts exactly the displayed bundle for service and cannot charge it again', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    setup.hearth.shapeWorld();
    const tribe = State.variables.tribes[0];
    setup.eventEngine.queueNormalEvent({
      id: 'trade_' + tribe.id, sourceTribeId: tribe.id, passage: 'Event_Major_TribeTrade', title: 'Trade',
      type: 'normal', significance: 'minor', responsePolicy: 'optional', lifetime: 'currentTurn',
      presentation: 'interactiveInline', actionIds: ['optional_tribe_trade_meet'],
      expirationActionId: 'optional_tribe_trade_expire', allowDismiss: false
    });
    Engine.play('Event_Screen');
  });
  await ready(page, 'Event_Screen');
  await page.locator('button.event-action').click();
  assert.equal(await page.locator('.event-card [data-fire-choice]').count(), 0);
  await page.locator('[data-action-id="optional_tribe_trade_meet"]').click();
  await ready(page, 'Event_Major_TribeTrade');
  const deal = () => page.evaluate(() => {
    const d = SugarCube.State.variables.tradeDeal;
    return [d.open, d.selectedTribeId, d.playerGives, d.playerReceives];
  });
  await page.locator('.trade-v2-actions [data-fire-choice]').waitFor();
  await page.setViewportSize({ width: 390, height: 670 });
  const shell = page.locator('.trade-v2-shell');
  assert.ok(await shell.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const add = page.locator('[data-trade-action="add"][data-side="give"][data-key="resources"][data-delta="1"]');
  await add.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await shell.evaluate(el => { el.scrollTop = 75; });
  const offset = await shell.evaluate(el => el.scrollTop);
  assert.ok(offset > 0);
  const initial = await deal();
  await add.click();
  const offered = await deal();
  assert.ok(offered[0]);
  assert.equal(offered[2].resources, (initial[2].resources || 0) + 1);
  assert.equal(await shell.evaluate(el => el.scrollTop), offset);
  const before = await page.evaluate(() => {
    const { setup, State } = SugarCube, v = State.variables, d = v.tradeDeal;
    const eligible = (given, requested, flags = {}) => setup.fire.canTradeService(d, {
      ...setup.trade.evaluate(d, { preview: true }), offerValue: given, requestValue: requested, ...flags
    });
    if (eligible(64, 100) || eligible(100, 100, { swayActive: true }) || eligible(10, 0)) throw Error('invalid service');
    if (!eligible(65, 100)) throw Error('valid service refused');
    return Object.keys({ ...d.playerGives, ...d.playerReceives }).map(key =>
      [key, v[key] - (d.playerGives[key] || 0) + (d.playerReceives[key] || 0)]);
  });
  await answer(page, 'road_Event_Major_TribeTrade', 'Fire_Resolve');
  await expectScene(page, 'road_Event_Major_TribeTrade');
  const paid = await balance(page);
  await page.reload();
  await ready(page, 'Fire_Resolve');
  await expectScene(page, 'road_Event_Major_TribeTrade');
  assert.deepEqual(await balance(page), paid);
  await proceed(page, 'Event_Major_TribeTrade');
  await page.locator('[data-trade-action="finish"]').waitFor();
  assert.deepEqual(await deal(), [false, ...offered.slice(1)]);
  assert.equal(await page.locator('[data-fire-choice], [data-trade-action="decline"]').count(), 0);
  assert.deepEqual(await page.evaluate(() => {
    const d = SugarCube.State.variables.tradeDeal;
    return [d.result.status, d.settled, d.offersMade, d.lastResolutionRolls.acceptance];
  }), ['accepted', true, 1, null]);
  assert.deepEqual(await page.evaluate(list => list.map(([key]) => [key, SugarCube.State.variables[key]]), before), before);
  assert.deepEqual(await balance(page), paid);
  await page.locator('[data-trade-action="finish"]').click();
  await ready(page, 'Event_Screen');
  assert.equal((await balance(page)).at(-1), 1);
});

test('the original scene paths are literal and the loader only unlocks artwork it actually showed', async t => {
  const stock = fs.readFileSync(path.join(root, 'Оригинальный файл.html'), 'utf8');
  const game = fs.readFileSync(path.join(root, 'public.html'), 'utf8');
  const originals = new Set(stock.match(/images\/(?:events|expeditions|infiltration|ritual)\/[\w./-]+\.(?:png|jpg|gif|webp|webm|mp4)/g));
  assert.ok(originals.size >= 139);
  for (const src of originals) assert.ok(game.includes(src), src);

  // A separate, deliberately incomplete images/ tree. Use ordinary packaged
  // artwork as stand-ins. No fixture can overwrite a player's own originals.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-media-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function copy(destination, source = destination) {
    fs.mkdirSync(path.dirname(path.join(dir, destination)), { recursive: true });
    fs.copyFileSync(path.join(root, source), path.join(dir, destination));
  }
  copy('public.html');
  copy('action ass/i (43).webp');
  const look = 'images/events/bath/look.png';
  const variant = 'images/events/bath/png/look.png';
  const alternate = 'images/events/old_bones/old_bones.jpg';
  copy(look, 'hearth/river.webp');
  copy(variant, 'hearth/cave.webp');
  copy(alternate, 'hearth/stone.webp');
  const page = await camp(t, dir);
  const show = async (key, expected, preview = false) => {
    const first = await page.evaluate(([key, preview]) => {
      const figure = SugarCube.setup.fire.plate(ChieftainBook.paths[key], preview);
      document.querySelector('#passages .passage').replaceChildren(figure);
      const image = figure.querySelector('img');
      image.loading = 'eager';
      return image.getAttribute('src');
    }, [key, preview]);
    assert.ok(originals.has(first), first);
    await page.waitForFunction(src => {
      const media = document.querySelector('#passages .fl-media');
      return media?.getAttribute('src') === src && media.naturalWidth > 0;
    }, expected);
    assert.equal(await page.locator('figure.fl-plate .fl-media').count(), 1);
  };
  const earned = id => page.evaluate(id => SugarCube.setup.gallery.isImageEarned(id), id);
  await show('major_wildling_bath', look, true);
  assert.equal(await earned('wildling_bath_look'), false);
  await show('major_wildling_bath', look);
  assert.equal(await earned('wildling_bath_look'), true);
  await show('path_bones', alternate);
  await show('major_heart_to_heart', 'action ass/i (43).webp');
  assert.equal(await earned('halona_heart_stars'), false);
});

test('watching is its own step: both the intervention and withdrawal still work after a reload', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    setup.hearth.shapeWorld();
    setup.campNpcs.addWildling();
    State.variables.questFlags = {};
    State.variables.quests = [{ id: 'q_wildling_01', status: 'active', markerRevealed: true }];
    Engine.play('Quest_Wildling');
  });
  await ready(page, 'Quest_Wildling');
  const key = 'way_Quest_Wildling';
  await answer(page, key + '_watch');
  // The native button sets the flag immediately, then <<goto>> revisits the
  // same passage asynchronously. Wait for that next moment, not the flag.
  await page.waitForFunction(key => SugarCube.State.variables.fireDecision?.key === key, key + '_watch');
  await ready(page, 'Quest_Wildling');
  assert.equal(await page.evaluate(() => SugarCube.State.variables.questFlags.q_wildling_01_watched), true);
  await expectScene(page, key + '_watch');
  const observed = await balance(page);
  await page.reload();
  await ready(page, 'Quest_Wildling');
  await expectScene(page, key + '_watch');
  assert.deepEqual(await balance(page), observed);
  assert.deepEqual(await page.locator('[data-fire-way]').evaluateAll(nodes => nodes.map(n => n.dataset.fireChoice)), [key, key + '_go']);
  assert.equal(await page.evaluate(() => SugarCube.State.variables.quests[0].status), 'active');
  await answer(page, key, 'Quest_Wildling_01_Resolve');
  await expectScene(page, key);
  await redraw(page, 'Quest_Wildling_01_Resolve');
  assert.deepEqual(await page.evaluate(() => {
    const v = SugarCube.State.variables;
    return [v.quests[0].status, v.q_wildling_01_resolvedChoice, v.firelight.personal];
  }), ['complete', 'intervene', 2]);
});

test('an appointment is recorded only when the native counteroffer actually assigns the position', async t => {
  const page = await camp(t);
  await page.evaluate(() => {
    const { State, setup, Engine } = SugarCube;
    setup.hearth.shapeWorld();
    setup.campNpcs.addGeneratedNpc({ gender: 'female', age: 'adult' });
    setup.people.syncCampNpcsToPeople();
    const v = State.variables;
    const npcId = v.campNpcs.at(-1).id;
    setup.eventEngine.queueMajorEventById('major_a_place_in_camp');
    const entry = v.currentEvent = v.eventQueue.find(e => e.id === 'major_a_place_in_camp');
    entry.aPlaceInCampState = {
      data: { npcId, positionId: 'gathering_chief' }, propositionAttempted: true,
      propositionOutcome: 'counteroffer', counterofferPositionId: 'missing_position'
    };
    Engine.play('Event_Major_APlaceInCamp_Proposition');
  });
  await ready(page, 'Event_Major_APlaceInCamp_Proposition');
  const key = 'way_Event_Major_APlaceInCamp_Proposition';
  const before = await balance(page);
  await answer(page, key);
  await page.locator(`[data-fire-choice="${key}"]:enabled`).waitFor();
  assert.deepEqual(await balance(page), before);
  assert.equal(await page.locator('.fl-media').count(), 0);
  await page.evaluate(() => { SugarCube.setup.aPlaceInCamp.getState().counterofferPositionId = 'storekeeper'; });
  await answer(page, key, 'Event_Major_APlaceInCamp_Arrangement');
  await expectScene(page, key);
  const paid = await balance(page);
  assert.equal(paid.at(-1), 1);
  await page.reload();
  await ready(page, 'Event_Major_APlaceInCamp_Arrangement');
  assert.deepEqual(await balance(page), paid);
  assert.ok(await page.evaluate(() => {
    const { setup } = SugarCube, s = setup.aPlaceInCamp.getState();
    return s.assignmentApplied && setup.campPositions.getPositionHolderIds('storekeeper').includes(s.data.npcId);
  }));
});
