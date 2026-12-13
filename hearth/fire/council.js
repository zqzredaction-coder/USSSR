/* SugarCube integration. All durable data lives in State.variables, never in
 * the DOM or localStorage. A saved occurrence contains no markup or media. */
"use strict";
window.ChieftainBook.install = function ({ setup, State, Story, Engine, Macro, $, el, action, sheet, closeSheet, storyMedia }) {
  const book = this;
  const { plans, cases, paths, art, covers } = book;
  const F = setup.fire = {};
  const H = setup.hearth, events = setup.eventEngine, season = setup.seasonPlan;
  const vars = () => State.variables;
  const turn = () => Number(vars().turn || 0);
  const available = H.enabled;
  const commit = () => setup.traditions.commitStateToHistory();
  const stats = { food: "Еда", resources: "Материалы", goods: "Товары", stability: "Порядок", zeal: "Рвение", belief: "Вера" };
  const axes = {
    trust: ["Доверие", "Опора племени", "Порядок +1 за мирные исходы"],
    fame: ["Слава", "Звезда долины", "Товары +1 за обмен и выступления"],
    allure: ["Желанность", "Похититель сердец", "Вера +2 за личные встречи"]
  };
  const ranks = ["О тебе шепчутся", "Тебя узнают", "Тобой восхищаются"];
  const thresholds = [3, 7, 12];
  const benefits = {
    stores: { food: 10, trust: 1 }, craft: { resources: 8, trust: 1 }, trade: { goods: 2, fame: 1 },
    feast: { food: 14, fame: 1 }, faith: { belief: 5, fame: 1 }, peace: { stability: 2, trust: 1 },
    bond: { zeal: 2, trust: 1 }, heat: { zeal: 2, allure: 2 }, show: { goods: 1, fame: 1, allure: 1 },
    fame: { belief: 3, fame: 2 }, accord: { zeal: 3, stability: 4, trust: 2 }, repay: { resources: 14, trust: 1 }
  };
  function ledger() {
    return vars().firelight ??= {
      trust: 0, fame: 0, allure: 0, history: [], completed: {}, cycle: [],
      visits: {}, scenes: {}, decisions: 0, personal: 0
    };
  }
  function awardFor(option, privateChoice) {
    const h = ledger(), reward = option.reward;
    const effects = { ...benefits[reward] };
    if (privateChoice && !effects.allure) effects.allure = 1;
    if (h.trust >= 12 && effects.trust) effects.stability = (effects.stability || 0) + 1;
    if (h.fame >= 12 && effects.goods) effects.goods++;
    if (h.allure >= 12 && privateChoice) effects.belief = (effects.belief || 0) + 2;
    return effects;
  }
  const signed = n => (n > 0 ? "+" : "") + n;
  function summary(effects) {
    return Object.entries(effects).map(([key, n]) => (stats[key] || axes[key][0]) + " " + signed(n)).join("  ·  ");
  }
  const caseById = id => id?.startsWith("fire_") ? cases[id.slice(5)] : null;
  const item = key => paths[key] || caseById(key);
  const queueId = entry => String(entry?.id || entry?.event?.id || "");
  const storedId = row => row.regular ? "fire_" + row.key : row.key;
  const occurrence = entry => entry?.entryId || entry?.councilRequestId;
  const inQueue = entry => entry?.entryId ? events.findEntryById(entry.entryId) : null;
  const owner = entry => inQueue(entry) || entry;
  const same = (a, b) => a === b || (!!occurrence(a) && occurrence(a) === occurrence(b));

  // New cases are part of the real major registry. They have a separate draw,
  // not extra weight in the old random pools or the tutorial's scripted turns.
  const hearings = Object.values(cases);
  for (const row of hearings) {
    events.events.push({ id: storedId(row), type: "major", title: row.title, text: row.premise,
      passage: "Fire_Hearing", repeatable: true, rollPool: false, applyOnQueue: false,
      responsePolicy: "required", significance: "major", lifetime: "persistent", conditions: () => false });
  }
  F.finishSeason = function () {
    const V = vars(), flags = V.seasonPlanFlags || {};
    // Migration uses its own screen and normally publishes no Chronicle entry.
    if (V.pendingRelocation && flags.relocate_camp) {
      const row = paths.sp_relocate;
      events.queueNormalEvent({ id: row.key, title: row.title, text: row.premise });
    }
    if (!available() || !H.caveReady() || !(V.pops > 0)) return;
    const h = ledger();
    if (h.lastHearing === turn() || V.eventQueue.some(e => caseById(queueId(e)) && events.blocksTurn(e))) return;
    if (h.cycle.length >= hearings.length) h.cycle = [];
    const groups = new Set(season.actions.filter(a => flags[a.id]).map(a => a.group));
    const pool = hearings.filter(r => !h.cycle.includes(r.key));
    const matching = pool.filter(r => groups.has(r.group));
    const draw = matching.length && Math.random() < 0.65 ? matching : pool;
    const row = draw[Math.floor(Math.random() * draw.length)];
    if (row && events.queueMajorEventById(storedId(row))) {
      h.lastHearing = turn();
      h.cycle.push(row.key);
    }
  };
  const discreetNames = {
    silk_house: "Приём гостей", honey_table: "Медовые ужины", oil_press: "Душистые масла",
    red_tent: "Вечер знакомств", hip_dance: "Вечер танцев", pillow_peace: "Примирение в бане",
    road_inn: "Ночлег для купцов", flower_trail: "Тропа к реке", singing_boat: "Речная ярмарка",
    warrior_rest: "Отдых воинов", wrestling_ring: "Игры борцов", whisper_watch: "Слухи с дорог"
  };
  const planByReport = {};
  for (const plan of Object.values(plans)) {
    planByReport[plan.eventId] = plan;
    if (plan.group) {
      const { id, name, group, cost, eventId, stat, yields } = plan;
      season.actions.push({ id, label: name, group, cost });
      season.eventMap[id] = { id: eventId, stat, yields, title: discreetNames[id], text: plan.tip };
    }
  }
  planByReport.sp_seek_fail = plans.seek_other_tribes;
  const originalTip = season.getTooltip;
  season.getTooltip = function (id) {
    const plan = plans[id];
    if (!plan) return originalTip.apply(this, arguments);
    // Keep the live estimates in the vanilla tooltips. They depend on the
    // current camp, followers and traditions, not just the plan definition.
    if (id === "hunt_great_game") {
      const { basePct, strengthPct } = setup.turnEconomy.calculateHuntFood(vars().pops);
      return `Еда сверх обычной добычи: +${Math.round(basePct * 100)} % и ещё +${Math.round(strengthPct * 100)} % за силу вождя. Местная дичь убывает быстрее.`;
    }
    if (id === "gather_resources") {
      const { passive, total } = setup.turnEconomy.calculateGatherResources(vars().pops);
      return `${plan.tip} Обычный сбор: +${passive}. По плану ещё +${total} до поправок.`;
    }
    if (id === "preserve_food") {
      const p = setup.foodStores.getPreservePlan();
      const estimate = p.processed ? `Из ${p.processed} ед. свежей еды получится ${p.gained}, потеря — ${p.lost}.` : "Сейчас нечего заготавливать.";
      return `Заготовки не портятся. При сушке и копчении сохранится ${Math.round(100 * p.efficiency)} %. ${estimate}`;
    }
    if (id === "breed" && setup.effects.has("unboundRevelry")) return plan.tip.replace("два хода", "четыре хода благодаря обряду");
    if (id === "organize_tribe" && Number(vars().organizeEffectUntilTurn ?? -1) >= turn()) return plan.tip + " Уже действует.";
    if (!available() && id === "silk_house") return "Обучить хозяев приёму гостей. 3–6 товаров, помогает обаяние.";
    return plan.tip;
  };
  F.planName = id => (!available() && discreetNames[id]) || plans[id]?.name || id;
  F.planRow = function (row, btn, a) {
    row.dataset.seasonPlanId = btn.dataset.seasonPlanId = a.id;
    row.dataset.spTip = row.dataset.spTip.replace("Locked: ", "Недоступно: ")
      .replace("Not enough ", "не хватает: ").replace("resources", "материалы").replace("food", "еда").replace("energy", "ОД")
      .replace(" AP reserved for Influence Views", " ОД отложено на влияние")
      .replace("Camp is already fortified for your next defensive raid.", "К следующему набегу лагерь уже укреплён.");
    if (plans[a.id]?.group) row.classList.add("fl-new-plan");
    btn.setAttribute("aria-pressed", String(season.isSelected(a.id)));
    btn.setAttribute("aria-description", row.dataset.spTip);
    // Touch users cannot hover. Open a description without committing AP.
    const info = action("i", () => {
      const body = sheet(F.planName(a.id), "План на сезон · " + (season.isSelected(a.id) ? "выбрано" : "не выбрано"));
      const c = season.getCost(a.id);
      const costs = [`${c.energy} ОД`, c.food && `${c.food} еды`, c.resources && `${c.resources} материалов`].filter(Boolean);
      body.append(el("p", "dusk-gain", costs.join(" · ")), el("p", "", row.dataset.spTip));
      if (available() && plans[a.id]) body.append(el("p", "fl-hint", "В хронике: «" + paths[plans[a.id].eventId].title + "». Личный исход выбирается отдельно после хода."));
      body.append(action("Закрыть", closeSheet));
    }, "fl-info");
    info.setAttribute("aria-label", "Описание: " + F.planName(a.id));
    row.append(info);
  };
  // SugarCube rebuilds the whole planner after every purchase or refund.
  // Carry only the scroll offset across that redraw, not a stale DOM node.
  let planScroll;
  F.planNav = function (root, grid, groups) {
    const nav = el("nav", "fl-plan-nav");
    nav.setAttribute("aria-label", "Разделы плана");
    groups.forEach(({ id, title }, index) => {
      const box = grid.children[index];
      const jump = action(book.ru[title], () => {
        grid.scrollTop += box.getBoundingClientRect().top - grid.getBoundingClientRect().top;
        box.focus({ preventScroll: true });
      }, "fl-jump");
      box.tabIndex = -1;
      jump.dataset.flGroup = id;
      jump.classList.toggle("has-order", !!box.querySelector(".on"));
      nav.append(jump);
    });
    root.prepend(nav);
    root.addEventListener("click", e => {
      if (e.target.closest(".seasonplan-action,.seasonplan-auto-btn")) planScroll = grid.scrollTop;
    }, true);
  };
  $(document).on(":passagedisplay.firelight", ev => {
    const position = planScroll;
    planScroll = null;
    if (ev.passage.title !== "SeasonPlan") return;
    const grid = document.querySelector(".seasonplan-grid");
    if (!grid) return;
    if (vars().prologueStage === "relocation_required") {
      const move = grid.querySelector('[data-season-plan-id="relocate_camp"]');
      if (!move) return;
      grid.scrollTop += move.getBoundingClientRect().top - grid.getBoundingClientRect().top - 65;
    } else grid.scrollTop = position || 0;
  });
  F.planEffect = function (id, entry) {
    const reveal = { road_inn: [1, 1], flower_trail: [1, 2], whisper_watch: [1, 3] }[id];
    if (!reveal) return;
    setup.map.applyScoutReveal(...reveal);
    (entry.effectBreakdowns ??= []).push({ kind: "result", text: "Обзор вокруг лагеря: " + reveal[1] + (reveal[1] === 1 ? " ход." : " хода.") });
  };

  // Runtime events (trade, tribute, scouting, quest timers) carry suffixes and
  // payloads; use their passage or a type prefix, not their rendered title.
  const notices = [
    [/^n_kael_missing_scouts/, "roam_missing"], [/^n_wildling_free_spirit/, "roam_wild"],
    [/^n_machi_tribute/, "roam_cave"], [/^n_tradition_(itchy|known|uprooted)/, "roam_road"],
    [/^n_tradition_(yearly|a_rite)/, "roam_feast"], [/^n_tradition_a_favor|^n_item_break/, "n_worn_tools"],
    [/^n_prisoner_escape/, "roam_flight"], [/^tile_feature_discovered/, "roam_new"], [/quest_failed/, "roam_road"]
  ];
  F.path = function (entry) {
    const id = queueId(entry), target = entry?.event?.passage;
    return item(id) || paths[book.foreign[target]] || paths[notices.find(([match]) => match.test(id))?.[1]] || paths.roam_news;
  };
  F.present = function (entry, original) {
    const id = queueId(entry), row = F.path(entry), plan = planByReport[id];
    if (row.regular) return { title: row.title, text: row.premise };
    if (plan && !available()) return { title: F.planName(plan.id), text: season.getTooltip(plan.id) };
    // Never throw away a named death, a failed mission or exact numbers on a custom notice.
    const custom = id !== row.key || id === "minor_npc_death_aftermath";
    let title = custom ? (original.title || row.title) : row.title;
    if (id === "sp_meet_tribe") title += " · " + original.title.replace(/^Contact Made: /, "");
    return { title, text: custom && original.text ? original.text : row.premise };
  };
  // The portable edition has no stock images/ tree. Use the local plates for
  // missing art, never a private file or an unlock in the vanilla gallery.
  F.localArt = function (src) {
    if (!String(src).startsWith("images/") || book.stockArt) return src;
    if (src.startsWith("images/items/")) {
      if (src.includes("/relics/")) return covers.stone;
      return /wood|bark|branch/.test(src) ? "hearth/wood.svg" : "hearth/wares.svg";
    }
    if (src.startsWith("images/portraits/tribes/")) return covers.river;
    if (src.startsWith("images/portraits/")) return "hearth/profile.svg";
    if (/spirit|ritual|shrine|omen|echoes|relic|dream|nostalgia/.test(src)) return covers.stone;
    if (/outpost|cave|hearth|hidden|mine|sedentary|order|unions/.test(src)) return covers.cave;
    if (/nomad|raid|travel|migrate|lake|trade|wild|river|expeditions|forest/.test(src)) return covers.river;
    return covers.tent;
  };
  F.reportArt = function (entry, stock) {
    return !stock || (!book.stockArt && String(stock).startsWith("images/")) ? covers[F.path(entry).cover] : stock;
  };
  F.visit = function (source) {
    const key = book.visits[source];
    if (key && available()) ledger().visits[key] = turn();
  };
  const places = { SeasonPlan: "Планы", Interact: "Общение", OtherTribes: "Соседи", Crafting: "Ремесло", Camp_Works: "Стройки", Expedition: "Поход", Ritual: "Ритуал" };
  function recentVisits() {
    const h = ledger();
    return Object.values(book.visits).filter(key => h.visits[key] === turn() && h.scenes[key]?.turn !== turn()).length;
  }
  F.hub = function () {
    if (!H.adult()) return "";
    return '<div class="fl-hub-tools"><button type="button" class="dusk-badge fl-reputation" data-fl-rep>Репутация</button>' +
      (available() ? '<button type="button" class="dusk-badge" data-fl-visits>Встречи <b data-fl-count>' + recentVisits() + '</b></button>' : "") + H.badge() + '</div>';
  };
  $(document).on("click.firelight", "[data-fl-rep]", () => reputation());
  $(document).on("click.firelight", "[data-fl-visits]", () => visitSheet());
  function visitSheet() {
    if (!available()) return;
    const body = sheet("Встречи в лагере", "Ход " + turn() + " · 18+");
    body.append(el("p", "fl-hint", "Загляни в нужный раздел лагеря, чтобы договориться о встрече. Для похода отправь экспедицию. Каждая встреча доступна один раз за ход."));
    const list = el("div", "fl-log");
    for (const [room, key] of Object.entries(book.visits)) {
      const row = paths[key], h = ledger();
      const visited = h.visits[key] === turn(), done = h.scenes[key]?.turn === turn();
      const b = action("", () => openRoute({ row, room }), "fl-row");
      b.disabled = !visited;
      b.append(el("span", "", places[room]), el("strong", "", row.title), el("small", "", done ? "Повтор" : visited ? "Войти →" : "Ждёт"));
      list.append(b);
    }
    body.append(list);
  }

  function reputation() {
    if (!H.adult()) return;
    const h = ledger();
    const body = sheet("Репутация", "У костра · ход " + turn());
    const scores = el("div", "fl-scores");
    for (const [key, [label, rank, benefit]] of Object.entries(axes)) {
      const n = h[key], goal = thresholds.find(t => n < t);
      const tile = el("section", "fl-score");
      const meter = el("progress");
      meter.max = 12;
      meter.value = Math.min(12, n);
      meter.setAttribute("aria-label", label);
      tile.append(el("span", "dusk-kicker", label + " · " + n), meter,
        el("strong", "", goal ? ranks[thresholds.indexOf(goal)] : rank),
        el("small", "", (goal ? "С 12: " : "Действует: ") + benefit));
      scores.append(tile);
    }
    const unique = Object.keys(h.completed).length;
    body.append(scores, el("p", "fl-hint", `Новые дела: ${unique} из ${hearings.length} · Всего решений: ${h.decisions} · Личных исходов: ${h.personal}`));
    if (available()) {
      const seen = Object.keys(vars().hearth?.seen || {}).length;
      body.append(el("p", "fl-hint", `После заката: ${seen} из ${H.stories.length} историй прожито. Повторный просмотр не меняет ни наград, ни репутации.`));
    }
    const log = h.history.filter(r => item(r.key) && (available() || r.side === "regular"));
    body.append(el("h3", "fl-heading", "Память племени"));
    if (!log.length) {
      body.append(el("p", "", "Здесь появятся последствия твоих решений. После первой экспедиции каждый ход приносит новое дело. Доверие растёт от примирения, слава — от щедрости, желанность — от личных встреч."));
      return;
    }
    const list = el("div", "fl-log");
    for (const r of log) {
      const row = item(r.key);
      const b = action("", () => readResult(r, reputation), "fl-row");
      b.append(el("span", "", "Ход " + r.turn), el("strong", "", row.title), el("small", "", r.side === "regular" ? "Совет →" : "18+ →"));
      list.append(b);
    }
    body.append(list);
  }
  function readResult(record, back) {
    const row = item(record.key), side = record.side, option = row?.[side];
    if (!option || (side === "intimate" && !available())) return;
    const body = sheet(row.title, (back ? "Воспоминание" : "Последствия") + " · ход " + record.turn);
    const story = el("article", "dusk-tale fl-tale");
    const copy = el("div", "dusk-prose");
    copy.append(el("span", "dusk-kicker", side === "regular" ? "Решение совета" : "Личный исход · 18+"), el("h3", "", option.label), el("p", "", option.text));
    if (record.detail) copy.append(el("p", "fl-hint", record.detail));
    const media = storyMedia({ title: row.title, media: side === "regular" ? covers[row.cover] : art[row.media] });
    story.append(copy, media);
    const footer = el("div", "dusk-bar");
    footer.append(el("span", "dusk-gain", (back ? "Тогда: " : "") + summary(record.gains)), action(back ? "В репутацию" : "Продолжить", back || closeSheet));
    body.append(story, footer);
  }
  function logDecision(row, side, detail) {
    const V = vars(), h = ledger(), personal = side === "intimate";
    const gains = awardFor(row[side], personal);
    for (const [key, delta] of Object.entries(gains)) {
      if (axes[key]) h[key] += delta;
      else {
        const before = Number(V[key] || 0);
        const amount = key === "stability" || key === "zeal" ? Math.min(Math.max(0, 50 - before), delta) : delta;
        V[key] = before + amount;
        gains[key] = amount;
      }
    }
    if (row.regular) {
      h.completed[row.key] = side;
      h.decisions++;
    }
    if (personal) h.personal++;
    const r = { turn: turn(), key: storedId(row), side, gains, detail };
    h.history.unshift(r);
    if (h.history.length > 60) h.history.length = 60;
    return r;
  }

  // Entry bookkeeping must survive both cloned State moments and re-opened
  // modal UI. Old resolved *reports* intentionally remain readable/actionable.
  function receipt(ctx) {
    const { entry, row } = ctx;
    if (entry) return owner(entry).fireResult || entry.fireResult;
    const previous = ledger().scenes[row.key];
    return previous?.turn === turn() ? previous : null;
  }
  function conversationPartner(id) {
    const V = vars();
    if (!available() || !book.conversations[id] || V.prisoners?.includes(id)) return null;
    const npc = setup.campNpcs.getById(id), person = setup.people.getById(id);
    for (const who of [npc, person]) {
      if (!who || !setup.npcAge.canUseSexualInteraction(who) || Number(who.age) < 18) return null;
      if (who.dead || who.isDead || who.alive === false || who.isSlave || who.enslaved || setup.prisoners.isPrisoner(who)) return null;
      if (["dead", "dismissed", "missing", "slave", "departed"].includes(who.status) || who.spouseId || who.partnerId) return null;
    }
    const key = npc.gender === "female" ? "love" : "trust";
    if (Number(person[key] ?? npc[key] ?? 0) < 0 || setup.relationships.getNpcRelationships(id, "partner").length) return null;
    return { npc, person, key };
  }
  function currentGuest() {
    const V = vars();
    return V.activePersonId ?? V.selectedPersonId ?? V.personSelectedId ?? V.personInfoId;
  }
  function completedRite(result) {
    return result?.passage === State.passage && result.turn === turn() && !result.pendingSubtypeChoice;
  }
  function valid(ctx) {
    if (!H.adult()) return false;
    if (ctx.rite) return vars().ritualResult?.id === ctx.rite && completedRite(vars().ritualResult);
    if (ctx.guest) return State.passage === "Talk_1" && currentGuest() === ctx.guest && !!conversationPartner(ctx.guest);
    if (ctx.region) return State.passage === "Event_Screen" && ctx.season === turn();
    if (ctx.room) return ledger().visits[ctx.row.key] === turn();
    if (!ctx.entry) return ctx.passage === State.passage;
    const entry = owner(ctx.entry);
    if (ctx.major && events.normalizeEntry(entry).closed) return false;
    if (ctx.fromFeed) return State.passage === "Event_Screen" && (vars().eventQueue || []).includes(entry) && events.isEntryVisible(entry);
    return same(vars().currentEvent, ctx.entry) && ctx.passage === State.passage;
  }
  function giveSupport(row, entry) {
    const h = ledger();
    h.support = { turn: turn(), key: row.key, id: occurrence(entry) || queueId(entry) };
    if (entry && row.key.startsWith("major_federation_") && vars().federation) {
      setup.federation.adjustCohesion(2);
      return "Сплочённость союза +2. ";
    }
    const id = entry?.event?.sourceTribeId || entry?.event?.data?.sourceTribeId;
    if (id && row.key.startsWith("road_Event_Major_")) {
      const tribe = setup.tribes.getById(id);
      if (tribe) {
        setup.tribes.applyRelationDelta(tribe, 3);
        setup.tribes.upsert(id, tribe);
        return "Отношения с племенем +3. ";
      }
    }
    return "";
  }
  F.checkBonus = function (key) {
    if (!available() || !["charisma", "wisdom", "leadership"].includes(key)) return 0;
    const boost = vars().firelight?.support;
    if (!boost || boost.turn !== turn()) return 0;
    const active = vars().currentEvent;
    if (boost.id) return active && (occurrence(active) || queueId(active)) === boost.id ? 2 : 0;
    return book.journeyFor(State.passage)?.key === boost.key ? 2 : 0;
  };

  // Only free-standing outcomes use finishCurrentMajor. Mandatory supplies,
  // appointments and NPC links have guarded native initializers; keep them.
  function settle(entry, row, fromFeed) {
    const V = vars();
    const id = row.key;
    if (id === "major_food_surplus" && fromFeed) return "Пир отменён. Треть запасов осталась в амбарах.";
    if (id === "major_camp_dispute") {
      const data = entry.event?.data;
      for (const npc of [data?.defenderId, data?.attackerId]) if (npc) setup.campDispute.addRelationship(npc, 0, 4);
      return data?.defenderId ? "Доверие обоих +4. Должность сохранена, соперничества нет." : "Должности остались без изменений.";
    }
    if (id === "major_a_deed_rewarded") {
      setup.aDeedRewarded.ensureState(entry);
      const supply = setup.aDeedRewarded.applySupplyGain(entry);
      const npcId = entry.event?.data?.npcId;
      if (npcId) setup.aDeedRewarded.addBond(npcId, "trust", 8);
      return (supply ? `${stats[supply.key]} +${supply.amount}. ` : "") + (npcId ? "Доверие спутника +8." : "");
    }
    if (id === "major_seconds_favor") setup.secondsFavor.beginEvent();
    if (id === "major_costly_blunder") setup.costlyBlunder.beginEvent();
    if (id === "major_new_pairing" && fromFeed) {
      if (setup.newPairing.beginEvent()) setup.newPairing.resolve();
    }
    if (id === "major_breaking_point") {
      const pair = setup.breakingPoint.beginEvent();
      if (pair) for (const npc of [pair.npc1Id, pair.npc2Id]) setup.campDispute.addRelationship(npc, 0, 3);
      return "Драка остановлена. Никто не погиб.";
    }
    if (id === "major_tradition_unbidden_spoils") {
      const tribe = setup.tribes.getById(entry.event?.data?.targetTribeId);
      if (tribe) { setup.tribes.applyRelationDelta(tribe, 3); return "Отношения с соседями +3."; }
    }
    return "";
  }
  const isVerdict = ctx => ctx.major && (ctx.row.regular || ctx.row.settle || ctx.fallback) && !ctx.entry?.councilRequestId;
  function choose(ctx, side) {
    const { row, entry } = ctx;
    if (!valid(ctx) || receipt(ctx) || !row[side] || (side === "intimate" && !available())) return;
    const V = vars(), verdict = isVerdict(ctx);
    let detail = "";
    if (verdict) {
      V.currentEvent = entry;
      detail = settle(entry, row, ctx.fromFeed);
    } else if (ctx.guest) {
      const { npc, person, key } = conversationPartner(ctx.guest);
      const before = Number(person[key] ?? npc[key] ?? 0);
      const after = setup.npcInteractions.applyBondDelta(ctx.guest, npc, person, key, 4);
      detail = (key === "love" ? "Привязанность " : "Доверие спутника ") + signed(after - before);
    } else if (!ctx.rite && (ctx.major || ctx.passage)) {
      detail = giveSupport(row, entry) + "Обаяние, мудрость и лидерство: +2 к проверкам этой истории до конца хода.";
    }
    const record = logDecision(row, side, detail);
    if (entry) {
      owner(entry).fireResult = entry.fireResult = record;
      if (same(V.currentEvent, entry)) V.currentEvent.fireResult = record;
    } else ledger().scenes[row.key] = record;
    if (verdict) {
      if (row.key === "major_seconds_favor") setup.secondsFavor.finishCurrentMajor();
      else events.finishCurrentMajor();
    } else if (ctx.fromFeed && ctx.major) {
      // Native navigation runs its own prologue, migration and transition hooks.
      ctx.face();
    } else if (ctx.follow) {
      ctx.follow();
    } else {
      commit();
      setup.ui.updateStats();
      setup.ui.updateCivilization();
      document.querySelectorAll("[data-fl-count]").forEach(n => { n.textContent = recentVisits(); });
      if (ctx.guest) Engine.show(); // Refresh the native bond meter in Talk_1.
      else ctx.update?.();
    }
    readResult(record);
  }
  function optionButton(ctx, side) {
    const option = ctx.row[side], isPrivate = side === "intimate";
    const b = action("", () => choose(ctx, side), "dusk-card fl-option");
    b.dataset.flSide = side;
    b.append(el("strong", "", option.label), el("small", "dusk-gain", summary(awardFor(option, isPrivate))));
    return b;
  }
  function openRoute(ctx) {
    if (!available() || !valid(ctx)) return;
    const prior = receipt(ctx);
    if (prior) return readResult(prior);
    const row = ctx.row, verdict = isVerdict(ctx);
    const body = sheet(row.title, "Личный путь · 18+");
    const panel = el("div", "fl-intro");
    const image = el("img");
    image.src = covers[row.cover];
    image.alt = "";
    const copy = el("div");
    copy.append(el("p", "", row.premise));
    const message = verdict ? "Это самостоятельное решение. Дело закроется без обычного выбора."
      : ctx.guest ? "Одна встреча с этим героем за ход. Отношения улучшатся на 4, вплоть до максимума."
      : ctx.rite ? "Обряд совершён. Эта встреча не меняет его цену, результат или срок повторения."
      : ctx.region ? "Встреча после совета. Одна на каждую тему за ход, даже если похожие вести пришли от разных племён. Сами события в регионе не изменятся."
      : ctx.major || ctx.passage ? "Личный ход даёт +2 к проверкам обаяния, мудрости и лидерства в этой истории. " + (ctx.followLabel || "Сюжет и его обязательные решения сохранятся.")
      : ctx.room ? "Приглашение на этот ход. Доступно без затрат очков действия." : "Дополнительный исход. Основной результат уже учтён и не изменится.";
    copy.append(el("p", "fl-hint", message));
    panel.append(image, copy);
    body.append(panel, optionButton(ctx, "intimate"));
    const bar = el("div", "dusk-bar");
    bar.append(el("small", "fl-hint", "Только по взаимному согласию взрослых."));
    if (ctx.face) bar.append(action("Обычный путь", ctx.face));
    bar.append(action("Назад", ctx.room ? visitSheet : closeSheet));
    body.append(bar);
  }
  function routeButton(ctx, compact = false) {
    const b = action("", () => openRoute(ctx), "fl-route");
    b.dataset.flRoute = ctx.row.key;
    ctx.update = () => {
      const done = !!receipt(ctx);
      b.classList.toggle("fl-read", done);
      b.textContent = done ? "✓ Исход" : compact ? (ctx.major ? "Личный путь" : "Исход 18+")
        : "18+ · " + ctx.row.intimate.label;
      b.title = done ? "Перечитать без повторной награды" : ctx.row.intimate.label;
      b.setAttribute("aria-label", b.textContent + ": " + ctx.row.title);
    };
    ctx.update();
    return b;
  }
  // Rumours use their own renderers and never become turn blockers. Multiple
  // tribes may contribute the same topic, so refresh all of its buttons.
  F.region = function (report, mount) {
    if (State.passage !== "Event_Screen" || !available()) return;
    const key = report.activityKey || report.family;
    const row = book.regional[key] || book.regional[report.family] || book.regional.unknown;
    const ctx = { row, region: true, season: turn() };
    const button = routeButton(ctx, true);
    const update = ctx.update;
    button.classList.add("fl-news");
    ctx.update = () => {
      update();
      for (const other of document.querySelectorAll(".fl-news")) {
        if (other === button || other.dataset.flRoute !== row.key) continue;
        other.classList.add("fl-read");
        other.textContent = button.textContent;
        other.title = button.title;
        other.setAttribute("aria-label", button.getAttribute("aria-label"));
      }
    };
    mount.append(button);
  };
  F.decorateCard = function (entry, card, actions, btn, major) {
    const row = F.path(entry);
    card.dataset.flId = queueId(entry);
    if (row.regular) {
      card.classList.add("fl-hearing");
      card.querySelector(".event-badge").textContent = row.theme;
      return;
    }
    // Age milestones are purely informational. Never put a private scene
    // on a child's or adolescent's life event, including old save data.
    if (queueId(entry) === "minor_npc_age_development") return;
    if (!available() || (major && events.normalizeEntry(entry).closed)) return;
    const ctx = { row, entry, fromFeed: true, major, face: major ? () => btn.click() : null };
    actions.append(routeButton(ctx, true));
  };

  // A missing stock target must never trap a required occurrence. Existing
  // targets always use their native passage, not this fallback.
  Macro.add("fireHearing", { handler() {
    const entry = vars().currentEvent;
    const row = F.path(entry);
    const section = el("section", "fl-case");
    const ctx = { row, entry, major: true, passage: State.passage, fallback: true };
    const img = el("img");
    img.src = covers[row.cover];
    img.alt = "";
    const text = el("div", "fl-case-text");
    text.append(el("span", "dusk-kicker", row.theme || "У костра"), el("h2", "", row.title), el("p", "", row.premise));
    if (entry && !events.normalizeEntry(entry).closed) {
      if (row.regular) text.append(optionButton(ctx, "regular"));
      else text.append(action("Выслушать и отпустить", () => events.finishCurrentMajor()));
      if (available()) text.append(optionButton(ctx, "intimate"));
    }
    text.append(action("К списку дел", () => { vars().currentEvent = null; Engine.play("Event_Screen"); }, "fl-back"));
    section.append(img, text);
    this.output.append(section);
  } });

  // The ritual panel can redraw in place after the weather choice. Attach to
  // the completed panel, never to a preview in the ritual list or gallery.
  F.ritual = function (root, result) {
    if (!available() || !State.passage.startsWith("Ritual_Result") || !completedRite(result)) return;
    const row = book.rites[result.id] || paths.path_rite;
    const text = root.querySelector("[data-rr-narrative]");
    if (text) text.prepend(routeButton({ row, rite: result.id, passage: State.passage }));
  };
  function conversation(root) {
    const V = vars(), guest = currentGuest();
    if (!conversationPartner(guest) || V.npcTalkMenu?.[guest] !== "category:talk") return;
    const text = root.querySelector(".talk-response-content");
    if (text) text.prepend(routeButton({ row: book.conversations[guest], guest }));
  }

  // Story hooks are scoped to actual passages, never Gallery/Replay. A later
  // page of the same story reuses the stamped occurrence, not a new reward.
  const byPassage = {
    Event_Tutorial_2: paths.tutorial_migration_arrival,
    Event_Major_Tomaso: paths.major_tomaso_vellari,
    Event_Fortress_At_The_Lake: paths.fortress_at_lake,
    Quest_q_kael_missing_scouts_00: paths.kael_missing_scouts_arrival
  };
  for (const def of events.events) if (def.type === "major" && paths[def.id] && def.passage) byPassage[def.passage] = paths[def.id];
  F.story = function (root, name) {
    if (!H.adult() || !root || name === "Fire_Hearing" || name === "Event_Screen" || name.startsWith("Ritual_")) return;
    if (name === "Talk_1") return conversation(root);
    const current = vars().currentEvent;
    const mainPage = current && (name === current.event?.passage || byPassage[name]?.key === queueId(current));
    const continuation = current && /^(?:Event_|ItsATrap_|meeting_morning$)/.test(name) && !byPassage[name];
    const entry = mainPage || continuation ? current : null;
    let row = entry ? F.path(entry) : byPassage[name] || paths[book.foreign[name]] || book.journeyFor(name);
    if (!row || row.regular || (entry && events.normalizeEntry(entry).closed)) return;
    // Do not bypass an already committed plot branch on a result page.
    if (continuation && (row.settle || receipt({ entry, row }))) return;
    if (continuation && !/^(?:Event_(?:Major_|Tutorial_|Outcast|meeting)|meeting_morning$)/.test(name)) return;
    const box = root.querySelector(".hub-textbox, .story-textbox, .ground-exploration-event, .ground-story");
    if (!box && !root.querySelector(".hub-buttons, .macro-button, .macro-link")) return;
    const ctx = { entry, row, passage: name, major: !!entry };
    if (!entry) book.connectJourney(ctx, { setup, State, Engine });
    const frame = el("aside", "fl-story");
    const img = el("img");
    img.alt = "";
    img.src = covers[row.cover];
    const copy = el("div");
    copy.append(el("strong", "", row.title), el("p", "", row.premise));
    if (available() && ctx.allowed !== false) copy.append(routeButton(ctx));
    frame.append(img, copy);
    (box || root).prepend(frame);
  };
  $(document).on(":passagerender.firelight", ev => F.story(ev.content, ev.passage.title));
  book.localize({ $, setup, State });
};
