/* SugarCube integration. All durable data lives in State.variables, never in
 * the DOM or localStorage. A saved occurrence contains no markup or media. */
"use strict";
window.ChieftainBook.install = function (api) {
  const { setup, State, Engine, Macro, $, el, action, sheet, closeSheet, storyMedia } = api;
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
    fame: ["Слава", "На всех языках", "Товары +1 за обмен и выступления"],
    allure: ["Дурная слава", "Позор клана", "Вера +2 за запись в хронике или встречу"]
  };
  const ranks = ["О тебе шепчутся", "Тебя узнают", "Про тебя слагают байки"];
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
  function awardFor(option, illustrated) {
    const h = ledger(), reward = option.reward;
    const effects = { ...benefits[reward] };
    if (illustrated && !effects.allure) effects.allure = 1;
    if (h.trust >= 12 && effects.trust) effects.stability = (effects.stability || 0) + 1;
    if (h.fame >= 12 && effects.goods) effects.goods++;
    if (h.allure >= 12 && illustrated) effects.belief = (effects.belief || 0) + 2;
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
    // Only publish reports here. Opening one is what records its outcome.
    function publish(row, source) {
      const entry = events.queueNormalEvent({ id: row.key, title: row.title, text: row.premise });
      if (entry && available()) entry.duskId = H.pending(source);
    }
    if (V.pendingRelocation && flags.relocate_camp) publish(paths.sp_relocate, "relocate_camp");
    if (!available() || !(V.pops > 0)) return;
    const h = ledger();
    // Visits happen before the turn counter advances. Do not duplicate an
    // encounter already claimed in a save from the old meeting list.
    for (const [source, key] of Object.entries(book.visits)) {
      const visit = h.visits[key];
      if (visit == null || visit < turn() - 1 || h.scenes[key]?.turn === visit) continue;
      publish(paths[key], source);
      delete h.visits[key];
    }
    if (!H.caveReady()) return;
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
  const planByReport = {};
  for (const plan of Object.values(plans)) {
    planByReport[plan.eventId] = plan;
    if (plan.group) {
      const { id, plainName, plainTip, group, cost, eventId, stat, yields } = plan;
      season.actions.push({ id, label: plainName, group, cost });
      season.eventMap[id] = { id: eventId, stat, yields, title: plainName, text: plainTip };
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
    return available() || !plan.plainTip ? plan.tip : plan.plainTip;
  };
  F.planName = id => (!available() && plans[id]?.plainName) || plans[id]?.name || id;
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
      if (available() && plans[a.id]) body.append(el("p", "fl-hint", "Хроника лагеря → «" + paths[plans[a.id].eventId].title + "» → Подробнее"));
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
  const byPassage = {
    Event_Major_TribeRaid: paths[book.foreign.Raid_V1_Defense_Setup],
    Event_Tutorial_2: paths.tutorial_migration_arrival,
    Event_Major_Tomaso: paths.major_tomaso_vellari,
    Event_Fortress_At_The_Lake: paths.fortress_at_lake,
    Quest_q_kael_missing_scouts_00: paths.kael_missing_scouts_arrival
  };
  for (const def of events.events) if (def.type === "major" && paths[def.id] && def.passage) byPassage[def.passage] = paths[def.id];
  function passageRow(name) {
    return byPassage[name] || paths[book.foreign[name]] || book.journeyFor(name);
  }
  const notices = [
    [/^n_kael_missing_scouts/, "roam_missing"], [/^n_wildling_free_spirit/, "roam_wild"],
    [/^n_machi_tribute/, "roam_cave"], [/^n_tradition_(itchy|known|uprooted)/, "roam_road"],
    [/^n_tradition_(yearly|a_rite)/, "roam_feast"], [/^n_tradition_a_favor|^n_item_break/, "n_worn_tools"],
    [/^n_prisoner_escape/, "roam_flight"], [/^tile_feature_discovered/, "roam_new"], [/quest_failed/, "roam_road"]
  ];
  F.path = function (entry) {
    const id = queueId(entry), target = entry?.event?.passage;
    return item(id) || (target && passageRow(target))
      || paths[notices.find(([match]) => match.test(id))?.[1]] || paths.roam_news;
  };
  // A notice may refer to a live person, an older snapshot, or an incident.
  // Check the actual participants before allowing even the generic fallback.
  function underage(who) {
    if (!who) return false;
    return [who.ageGroup, who.ageCategory, who.age, who.npcAge].some(value => {
      if (value == null || value === "") return false;
      const group = setup.npcAge.normalize(value);
      return group === "child" || group === "adolescent" || Number(value) < 18;
    });
  }
  const participantField = /^(?:npc[12]?|.*Npc|person|partner|victim|killer|saboteur|attacker|defender|a|b)(Id)?$/;
  function hasMinor(data) {
    if (!data) return false;
    if (underage(data)) return true;
    for (const [field, value] of Object.entries(data)) {
      if (!value || !participantField.test(field)) continue;
      if (underage(value)) return true;
      const id = typeof value === "object" ? value.id : value;
      if (id && (underage(setup.people.getById(id)) || underage(setup.campNpcs.getById(id)))) return true;
    }
    return false;
  }
  function involvesMinor(data) {
    if (hasMinor(data)) return true;
    // The victim's snapshot survives in the archive, while the other
    // participant may only be identifiable by the ID in the cause record.
    const incident = data?.incidentId && setup.npcDeath.getIncident(data.incidentId);
    return hasMinor(incident) || hasMinor(incident?.cause);
  }
  function canIllustrate(entry) {
    if (!available() || queueId(entry) === "minor_npc_age_development") return false;
    if (!entry) return true;
    if (hasMinor(entry) || hasMinor(entry.event) || involvesMinor(entry.data) || involvesMinor(entry.event?.data)) return false;
    return !Object.entries(entry).some(([key, state]) => key.endsWith("State") && involvesMinor(state?.data));
  }
  F.present = function (entry, original) {
    const id = queueId(entry), row = F.path(entry), plan = planByReport[id];
    const illustrated = canIllustrate(entry);
    if (row.regular) return { title: row.title, text: row.premise };
    // Preserve real names, quantities and generated notices (including deaths).
    const custom = id !== row.key || id === "minor_npc_death_aftermath";
    let title = custom ? (original.title || row.title) : row.title;
    if (plan && !illustrated && id !== "sp_seek_fail") title = F.planName(plan.id);
    if (id === "sp_meet_tribe" && original.title) title += " · " + original.title.replace(/^Contact Made: /, "");
    return { title, text: custom && original.text ? original.text : row.premise, illustrated };
  };
  F.decorateCard = function (entry, card) {
    const id = queueId(entry), hearing = caseById(id);
    card.dataset.flId = id;
    if (hearing) {
      card.classList.add("fl-hearing");
      card.querySelector(".event-badge").textContent = hearing.theme;
    }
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
  F.hub = () => H.adult()
    ? '<div class="fl-hub-tools"><button type="button" class="dusk-badge fl-reputation" data-fl-rep>Репутация</button></div>' : "";

  // Receipts use the occurrence ID, not the translated headline. SugarCube
  // clones currentEvent and the queue independently when changing passages.
  function receipt(row, entry) {
    if (entry) return owner(entry).fireResult || entry.fireResult;
    const previous = vars().firelight?.scenes?.[row.key];
    return previous?.turn === turn() ? previous : null;
  }
  function record(row, { entry, passage, detail = "", plain = false } = {}) {
    const prior = receipt(row, entry);
    if (prior) return prior;
    const V = vars(), h = ledger();
    const gains = awardFor(plain ? row.regular : row, !plain);
    // Keep the historical side keys for saves. They no longer route the UI.
    const r = { turn: turn(), key: storedId(row), side: plain ? "regular" : "intimate", gains, detail };
    if (passage) r.passage = passage;
    if (!plain && entry?.duskId) {
      const source = planByReport[queueId(entry)]?.id || Object.keys(book.visits).find(k => book.visits[k] === row.key);
      const gift = H.takeGift(entry.duskId, source);
      if (gift) {
        r.duskId = entry.duskId;
        for (const [key, amount] of Object.entries(gift)) gains[key] = (gains[key] || 0) + amount;
      }
    }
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
      h.completed[row.key] = r.side;
      h.decisions++;
    }
    if (!plain) h.personal++;
    h.history.unshift(r);
    if (h.history.length > 60) h.history.length = 60;
    if (entry) {
      owner(entry).fireResult = entry.fireResult = r;
      if (same(V.currentEvent, entry)) V.currentEvent.fireResult = r;
    } else h.scenes[row.key] = r;
    return r;
  }

  // Render the same text, media and actual (capped) gains in the story and
  // the history. Neither creating a media node nor replaying it grants anything.
  function reading(row, r) {
    // A follow-up brings its own illustration, not a second player. The
    // receipt keeps this edition the same in the chronicle and the log.
    const extra = book.stories.get(r.duskId);
    return extra ? { ...row, text: row.text + "\n\n" + extra.text, media: extra.media } : row;
  }
  const effects = r => [r.detail, summary(r.gains)].filter(Boolean).join(r.detail?.endsWith(".") ? " " : " · ");
  function picture(story) {
    const media = storyMedia({ title: story.title, media: typeof story.media === "number" ? art[story.media] : story.media });
    media.classList.add("fl-media");
    return media;
  }
  F.illustration = function (story, text, gain, title = "") {
    const figure = el("figure", "fl-inline");
    figure.dataset.flScene = story.id || storedId(story);
    const copy = el("figcaption", "fl-prose");
    if (title) copy.append(el("strong", "fl-title", title));
    for (const paragraph of text.split("\n\n")) copy.append(el("p", "", paragraph));
    if (gain) copy.append(el("small", "fl-gains", gain));
    figure.append(picture(story), copy);
    return figure;
  };
  function illustration(row, r) {
    const story = reading(row, r);
    return F.illustration(story, story.text, effects(r));
  }

  // Native disclosure controls are the single source of visibility. Don't
  // download a library of movies or apply bonuses when building hidden tabs.
  const readers = new WeakMap();
  function bindReader(body, row, entry, render) {
    body.dataset.flReader = row.key;
    let nodes = [];
    readers.set(body, () => {
      if (body.closest("[hidden]") || !canIllustrate(entry)) {
        for (const node of nodes) {
          node.querySelector("video")?.pause();
          node.remove();
        }
        nodes = [];
        return false;
      }
      if (nodes.length) return false;
      if (entry && (!(vars().eventQueue || []).includes(entry) || !events.isEntryVisible(entry))) return false;
      const prior = receipt(row, entry);
      nodes = render(prior || record(row, { entry }));
      return !prior;
    });
  }
  F.refreshDetails = function (root) {
    if (State.passage !== "Event_Screen" || !root?.isConnected) return;
    const bodies = readers.has(root) ? [root] : root.querySelectorAll("[data-fl-reader]");
    let changed = false;
    for (const body of bodies) if (readers.get(body)?.()) changed = true;
    if (changed) {
      commit();
      setup.ui.updateStats();
      setup.ui.updateCivilization();
    }
  };
  F.report = function (entry, details, body) {
    const row = F.path(entry);
    bindReader(details, row, entry, r => {
      const story = reading(row, r);
      const plate = el("figure", "story-media story-media--motion fl-plate");
      plate.append(picture(story));
      const text = el("div", "event-text fl-reading", story.text);
      const delta = body.parentElement.querySelector(".event-delta");
      const gain = el("div", "fl-gains", (delta ? "Дополнительно: " : "") + effects(r));
      details.prepend(plate);
      body.after(text);
      // Keep native breakdowns (costs, losses and multipliers) intact. The
      // receipt accounts only for gains that weren't in the season ledger.
      if (delta) delta.append(gain);
      else text.after(gain);
      return [plate, text, gain];
    });
  };
  F.region = function (report, body) {
    if (State.passage !== "Event_Screen" || !available()) return;
    const development = { subjugate_tribe: "mishan_subjugation", establish_extraction_outpost: "mishan_extraction_outpost" };
    const key = report.activityKey || development[report.developmentKey];
    const row = book.regional[key] || book.regional[report.family] || book.regional.unknown;
    bindReader(body, row, null, r => {
      const scene = illustration(row, r);
      body.prepend(scene);
      return [scene];
    });
  };
  $(document).on(":passagedisplay.firelight", ev => {
    if (ev.passage.title === "Event_Screen") F.refreshDetails(ev.content);
  });

  $(document).on("click.firelight", "[data-fl-rep]", () => {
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
    body.append(scores, el("p", "fl-hint", `Дела у костра: ${unique} из ${hearings.length} · Всего решений: ${h.decisions}`));
    const log = h.history.filter(r => item(r.key) && (available() || r.side === "regular"));
    body.append(el("h3", "fl-heading", "Память племени"));
    if (!log.length) {
      body.append(el("p", "", "Здесь остаются последние 60 записей. Доверие растёт, когда ты помогаешь своим. А вот дурная слава расходится сама."));
      return;
    }
    const list = el("div", "fl-log");
    for (const r of log) {
      const row = item(r.key);
      const block = el("details"), head = el("summary", "fl-row");
      head.append(el("span", "", "Ход " + r.turn), el("strong", "", row.title));
      block.append(head);
      block.addEventListener("toggle", () => {
        block.querySelector("video")?.pause();
        block.replaceChildren(head);
        if (!block.open) return;
        if (r.side === "regular") block.append(el("p", "", row.regular.text), el("small", "fl-gains", effects(r)));
        else if (available()) block.append(illustration(row, r));
      });
      list.append(block);
    }
    body.append(list);
  });

  // New hearings and missing stock destinations have a single resolution
  // inside their own passage. A neutral save can always finish an old case.
  Macro.add("fireHearing", { handler() {
    const V = vars(), entry = V.currentEvent;
    const section = el("section", "fl-case");
    if (!entry || events.normalizeEntry(entry).closed) {
      section.append(action("К списку дел", () => { V.currentEvent = null; Engine.play("Event_Screen"); }, "fl-back"));
      this.output.append(section);
      return;
    }
    const row = F.path(entry);
    const plain = !canIllustrate(entry) || receipt(row, entry)?.side === "regular";
    const r = !plain || row.regular ? record(row, { entry, plain }) : null;
    const copy = el("div", "fl-case-text");
    copy.append(el("span", "dusk-kicker", row.theme || "У костра"), el("h2", "", row.title), el("p", "", row.premise));
    if (r) {
      copy.append(el("p", "", (plain ? row.regular : row).text));
      if (!plain || r.side === "regular") copy.append(el("small", "fl-gains", effects(r)));
    }
    const media = plain ? el("img") : picture(row);
    if (plain) { media.src = covers[row.cover]; media.alt = ""; }
    section.dataset.flScene = storedId(row);
    copy.append(action("Продолжить", () => {
      if (State.passage === "Fire_Hearing" && same(vars().currentEvent, entry)) events.finishCurrentMajor();
    }, "fl-back"));
    section.append(media, copy);
    this.output.append(section);
  } });
  // Named and generated followers have two synchronized records. Neither
  // one can override a restriction recorded in the other one.
  F.partner = function (id) {
    if (!available() || !id || vars().prisoners?.includes(id)) return null;
    const npc = setup.campNpcs.getById(id), person = setup.people.getById(id);
    for (const who of [npc, person]) {
      if (!who || underage(who) || !setup.npcAge.canUseSexualInteraction(who)) return null;
      if (who.dead || who.isDead || who.alive === false || who.isSlave || who.enslaved || setup.prisoners.isPrisoner(who)) return null;
      if (["dead", "dismissed", "missing", "slave", "departed"].includes(who.status) || who.spouseId || who.partnerId) return null;
    }
    const key = npc.gender === "female" ? "love" : "trust";
    if (Number(person[key]) < 0 || Number(npc[key]) < 0 || setup.relationships.getNpcRelationships(id, "partner").length) return null;
    return { npc, person, key };
  };
  function currentGuest() {
    const V = vars();
    return V.activePersonId ?? V.selectedPersonId ?? V.personSelectedId ?? V.personInfoId;
  }
  function completedRite(result) {
    return result?.passage === State.passage && result.turn === turn() && !result.pendingSubtypeChoice;
  }
  function giveSupport(row, entry) {
    const h = ledger();
    h.support = { turn: turn(), key: row.key, id: occurrence(entry) || queueId(entry) };
    if (entry && row.key.startsWith("major_federation_") && vars().federation) {
      const { before, after } = setup.federation.adjustCohesion(2);
      return "Сплочённость союза " + signed(after - before) + ". ";
    }
    const id = entry?.event?.sourceTribeId || entry?.event?.data?.sourceTribeId;
    if (id && row.key.startsWith("road_Event_Major_")) {
      const tribe = setup.tribes.getById(id);
      if (tribe) {
        const { before, after } = setup.tribes.applyRelationDelta(tribe, 3);
        setup.tribes.upsert(id, tribe);
        return "Отношения с племенем " + signed(after - before) + ". ";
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
    return passageRow(State.passage)?.key === boost.key ? 2 : 0;
  };

  // Reuse the position of a missing stock illustration when the original
  // passage supplied one. Leave genuine CGs and ordinary story art alone.
  function replacePlate(root, scene) {
    const placeholder = root.querySelector(".story-media.is-nsfw > img[data-hearth-missing]");
    if (!placeholder) return false;
    placeholder.parentElement.replaceWith(scene);
    return true;
  }

  // A ritual becomes eligible only after its weather choice, if any. Redrawing
  // the result doesn't pay again or modify the cost or cooldown of the rite.
  F.ritual = function (root, result) {
    if (!available() || !State.passage.startsWith("Ritual_Result") || !completedRite(result)) return;
    const row = book.rites[result.id] || paths.path_rite;
    const text = root.querySelector("[data-rr-narrative]");
    if (!text || text.querySelector("[data-fl-scene]")) return;
    const scene = illustration(row, record(row));
    if (!replacePlate(text, scene)) text.append(scene);
  };
  F.showBond = function (root, value) {
    const meter = root.querySelector(".npc-interaction-relation-value strong");
    if (meter) meter.textContent = value;
  };
  function conversation(root) {
    const guest = currentGuest(), row = book.conversations[guest];
    if (!row || vars().npcTalkMenu?.[guest] !== "category:talk") return;
    const partner = F.partner(guest), body = root.querySelector(".talk-response-content");
    if (!partner || !body) return;
    let r = receipt(row);
    if (!r) {
      const { npc, person, key } = partner;
      const before = Number(person[key] ?? npc[key] ?? 0);
      const after = setup.npcInteractions.applyBondDelta(guest, npc, person, key, 4);
      const detail = (key === "love" ? "Привязанность " : "Доверие спутника ") + signed(after - before);
      r = record(row, { detail });
      F.showBond(root, after);
    }
    // Show the scene on arrival, but never bury a new answer under it.
    const scene = illustration(row, r);
    if (vars().npcTalkOutput) body.append(scene);
    else body.prepend(scene);
  }

  // Preserve Twine's own navigation and all mandatory decisions. A passage
  // can be rerendered (settings, save, talk) without selecting a branch for
  // the player. Never render or grant a scene in the Gallery/replay DOM.
  F.story = function (root, name) {
    if (!available() || !root || name !== State.passage || /^(?:Fire_Hearing|Event_Screen|Ritual_|Gallery|Replay)/.test(name)) return;
    if (name === "Talk_1") return conversation(root);
    if (name === "Random_NPC_Interact") return H.follower(root);
    if (root.querySelector("[data-fl-scene]")) return;
    const current = vars().currentEvent;
    const mainPage = current && (name === current.event?.passage || byPassage[name]?.key === queueId(current)
      || (current.event?.passage === "Event_Major_TribeRaid" && name === "Raid_V1_Defense_Setup"));
    const continuation = current && !byPassage[name] && /^(?:Event_(?:Major_|Tutorial_|Outcast|meeting)|ItsATrap_|meeting_morning$)/.test(name);
    const entry = mainPage || continuation ? current : null;
    const row = entry ? F.path(entry) : passageRow(name);
    if (!row || row.regular || !canIllustrate(entry) || (entry && events.normalizeEntry(entry).closed)) return;
    // A registered opening can itself be named “Return” (Nara). Only
    // filter suffixes when matching a multi-page quest by its prefix.
    if (!mainPage && !byPassage[name] && !book.canStartJourney(name, setup, vars())) return;
    const prior = receipt(row, entry);
    if (prior && (prior.side === "regular" || (prior.passage && prior.passage !== name) || (!prior.passage && continuation))) return;
    const box = root.querySelector(".hub-textbox, .story-textbox, .ground-exploration-event, .ground-story, .nostalgia-opening-fade");
    const buttons = (box || root).querySelector(".hub-buttons, .story-scroll-actions-inline");
    if (!box && !buttons && !root.querySelector(".macro-button, .macro-link")) return;
    const r = prior || record(row, { entry, passage: name,
      detail: giveSupport(row, entry) + "В этой истории до конца хода: +2 к проверкам обаяния, мудрости и лидерства." });
    const scene = illustration(row, r);
    if (replacePlate(box || root, scene)) return;
    if (buttons) buttons.before(scene);
    else if (box) box.append(scene);
    else root.prepend(scene);
  };
  book.installEncounters(api);
  $(document).on(":passagerender.firelight", ev => F.story(ev.content, ev.passage.title));
  book.localize({ $, setup, State });
};
