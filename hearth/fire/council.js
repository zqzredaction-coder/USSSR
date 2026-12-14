/* SugarCube integration. All durable data lives in State.variables, never in
 * the DOM or localStorage. A saved occurrence contains no markup or media. */
"use strict";
window.ChieftainBook.install = function (api) {
  const { setup, State, Engine, Macro, $, el, action, sheet, closeSheet, storyMedia } = api;
  const book = this;
  const { cases, paths, art, covers } = book;
  const F = setup.fire = {};
  const H = setup.hearth, events = setup.eventEngine, season = setup.seasonPlan;
  const vars = () => State.variables;
  const turn = () => Number(vars().turn || 0);
  const available = H.enabled;
  const commit = () => setup.traditions.commitStateToHistory();
  const stats = { pops: "Жители", food: "Еда", resources: "Материалы", goods: "Товары", stability: "Порядок", zeal: "Рвение", belief: "Вера" };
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
  const ordinary = row => row.regular || row.ordinary;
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
    // Visits pose a question. A relocation already has its orders from the map.
    function publish(row, source) {
      const entry = events.queueNormalEvent({ id: row.key, title: row.title, text: row.premise });
      if (entry && available()) entry.duskId = H.pending(source);
      return entry;
    }
    if (V.pendingRelocation && flags.relocate_camp) {
      F.settlePlan("relocate_camp", publish(paths.sp_relocate, "relocate_camp"));
    }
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
    // Prefer a dispute caused by the actual work over a generic draw. Once
    // those cases run out, exhaust the group and then the rest of the book.
    const direct = pool.filter(r => flags[r.source]);
    const related = pool.filter(r => groups.has(r.group));
    const draw = direct.length ? direct : related.length ? related : pool;
    const row = draw[Math.floor(State.random() * draw.length)];
    const entry = row && events.queueMajorEventById(storedId(row));
    if (!entry) return;
    if (flags[row.source]) entry.fireSource = row.source;
    h.lastHearing = turn();
    h.cycle.push(row.key);
  };
  const planByReport = book.installOrders(api, { record, summary, awardFor, addGift });
  const visitByReport = Object.fromEntries(Object.entries(book.visits).map(([source, key]) => [key, source]));
  const sourceOf = entry => planByReport[queueId(entry)]?.id || visitByReport[queueId(entry)];
  function addGift(gains, gift) {
    for (const [key, amount] of Object.entries(gift || {})) gains[key] = (gains[key] || 0) + amount;
    return gains;
  }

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
  const participantField = /^(?:npc[12]?|concubine[AB]?|.*Npc|.*Person|person|partner|spouse|relative|victim|killer|saboteur|attacker|defender|challenger|lover|guest|a|b)(?:Ids?)?$/;
  function hasMinor(data) {
    if (!data || typeof data !== "object") return false;
    if (underage(data)) return true;
    for (const [field, value] of Object.entries(data)) {
      if (!value || !participantField.test(field)) continue;
      for (const who of Array.isArray(value) ? value : [value]) {
        if (underage(who)) return true;
        const id = who?.id ?? who?.npcId ?? who?.personId ?? who;
        if (typeof id !== "string" && typeof id !== "number") continue;
        if (underage(setup.people.getById(id)) || underage(setup.campNpcs.getById(id))) return true;
      }
    }
    return false;
  }
  function involvesMinor(data) {
    if (hasMinor(data)) return true;
    const incident = data?.incidentId && setup.npcDeath.getIncident(data.incidentId);
    return hasMinor(incident) || hasMinor(incident?.cause) || hasMinor(incident?.aftermath?.narrative?.funeral);
  }
  function restrictedParticipants(state) {
    // Resolved events may move the cached participants from .data to .result.data.
    return state && (involvesMinor(state) || involvesMinor(state.data) ||
      involvesMinor(state.result) || involvesMinor(state.result?.data));
  }
  function canIllustrate(entry) {
    if (!available() || queueId(entry) === "minor_npc_age_development") return false;
    if (!entry) return true;
    return ![entry, entry.event].some(source => source && (
      restrictedParticipants(source) || Object.entries(source).some(([key, state]) =>
        key.endsWith("State") && restrictedParticipants(state))
    ));
  }
  F.canOffer = canIllustrate;
  F.hearingPrompt = (row, entry) => entry.fireSource && row.source === entry.fireSource
    ? "К тебе по делу «" + F.planName(row.source) + "». " + row.premise
    : row.premise;
  F.present = function (entry, original) {
    const id = queueId(entry), row = F.path(entry), plan = planByReport[id];
    const illustrated = canIllustrate(entry);
    if (row.regular) return { title: row.title, text: F.hearingPrompt(row, entry) };
    // Preserve real names, quantities and generated notices (including deaths).
    const custom = id !== row.key || id === "minor_npc_death_aftermath";
    let title = custom ? (original.title || row.title) : row.title;
    if (plan && (!illustrated || entry.firePlan === "regular") && id !== "sp_seek_fail") title = F.planName(plan.id);
    if (plan && illustrated && entry.firePlan === "personal") {
      const edition = book.stories.get(entry.fireResult?.duskId);
      title = (edition && id !== "sp_seek_fail" ? edition.title : title) + " · " + F.planName(plan.id);
    }
    if (id === "sp_meet_tribe" && original.title) title += " · " + original.title.replace(/^Contact Made: /, "");
    return { title, text: custom && original.text ? original.text : row.premise, illustrated };
  };
  F.decorateCard = function (entry, card) {
    const id = queueId(entry), hearing = caseById(id);
    card.dataset.flId = id;
    if (entry.entryId) card.dataset.entryId = entry.entryId;
    if (entry.firePlan === "personal" && entry.fireResult && canIllustrate(entry)) {
      card.querySelector(".event-card-preview")?.append(el("div", "fl-price", "Уговор: " + summary(entry.fireResult.gains)));
    }
    if (hearing) {
      card.classList.add("fl-hearing");
      card.querySelector(".event-badge").textContent = hearing.theme;
    }
  };
  // Fallback only. The native media loader tries the supplied path and any
  // PNG/JPG variant first, including when just part of images/ is installed.
  F.localArt = function (src) {
    if (!String(src).startsWith("images/")) return src;
    if (src.includes("/whisperquest/caveenterance")) return covers.cave;
    if (src.includes("/whisperquest/stoneartifact")) return covers.stone;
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
  F.backgroundArt = function (src) {
    const url = path => `url("${String(path).replace(/["\\\r\n]/g, "")}")`;
    const local = F.localArt(src);
    return src === local ? url(src) : `${url(src)}, ${url(local)}`;
  };
  F.reportArt = (entry, stock) => (entry.event?.nsfwImg ? null : stock) || covers[F.path(entry).cover];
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
    const previous = vars().firelight?.scenes?.[row.fork || row.key];
    return previous?.turn === turn() ? previous : null;
  }
  function record(row, { entry, passage, detail = "", plain = false, gains: settlement } = {}) {
    const prior = receipt(row, entry);
    if (prior) return prior;
    const V = vars(), h = ledger();
    const gains = settlement ? { ...settlement } : awardFor(plain ? ordinary(row) : row, !plain);
    // Keep the historical side keys for saves and the read-only journal.
    const r = { turn: turn(), key: storedId(row), side: plain ? "regular" : "intimate", gains, detail };
    if (passage) r.passage = passage;
    if (!plain && entry?.duskId) {
      const gift = H.takeGift(entry.duskId, sourceOf(entry));
      if (gift) {
        r.duskId = entry.duskId;
        addGift(gains, gift);
      }
    }
    for (const [key, delta] of Object.entries(gains)) {
      if (axes[key]) h[key] += delta;
      else {
        const before = Number(V[key] || 0);
        const amount = delta < 0 ? Math.max(-Math.max(0, before), delta)
          : key === "stability" || key === "zeal" ? Math.min(Math.max(0, 50 - before), delta) : delta;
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
    } else h.scenes[row.fork || row.key] = r;
    return r;
  }

  // Render the same text, media and actual (capped) gains in the story and
  // the history. Neither creating a media node nor replaying it grants anything.
  function reading(row, r) {
    // Use precisely the service agreed upon, including its own illustration.
    // Preserve the base ledger key, even when the chapter advances later.
    const contract = book.stories.get(r.duskId);
    if (contract) {
      const { title, choice, lead, speaker, line, text, media } = contract;
      return { ...row, title, choice, lead, speaker, line, text, media };
    }
    return r.local ? { ...row, stock: null } : row;
  }
  const effects = r => [r.detail, summary(r.gains)].filter(Boolean).join(r.detail?.endsWith(".") ? " " : " · ");
  // Use the game's own figure, dialogue and result markup. Optional originals
  // may be absent; replace just the failed asset, not the passage or its links.
  const alternatives = new WeakMap();
  F.substitute = function (node) {
    const fallback = alternatives.get(node);
    if (!fallback) return false;
    alternatives.delete(node);
    node.replaceWith(fallback());
    return true;
  };
  F.plate = function (story, preview = false) {
    const local = () => {
      const media = storyMedia({ title: story.title, media: typeof story.media === "number" ? art[story.media] : story.media });
      media.classList.add("fl-media", "story-media__img");
      return media;
    };
    let figure;
    if (story.stock) {
      figure = setup.media.createImageFigure(story.stock, story.title, {
        nsfw: true, revised: !story.legacy, galleryPreview: preview
      });
    }
    if (figure) {
      const media = figure.querySelector("img,video");
      media.classList.add("fl-media");
      alternatives.set(media, local);
    } else {
      figure = setup.media.wrapImage(local(), { kind: "motion", nsfw: true });
    }
    figure.classList.add("fl-plate");
    return figure;
  };
  // Native quest endings handle the actual transaction in their Twine
  // buttons. This macro only places the illustration between the lines.
  Macro.add("firePlate", { handler() {
    if (!available()) return;
    const [stock, media, title] = this.args;
    if (!art[media] || !stock || !title) return this.error("Incomplete story illustration");
    this.output.append(F.plate({ stock, media, title }));
  } });
  F.resultLine = function (gain) {
    const list = el("div", "result-list fl-award");
    const line = el("div", "result-line good");
    line.append(el("span", "label", "Итог"), el("span", "value", gain));
    list.append(line);
    return list;
  };
  F.prose = function (root, story, gain, preview = false) {
    if (root.dataset) root.dataset.flScene = story.id || storedId(story);
    if (story.lead) root.append(el("p", "fl-paragraph", story.lead));
    if (story.line) {
      const dialogue = el("div", "dialogue-inset");
      dialogue.append(el("span", "dialogue-speaker", story.speaker), el("span", "dialogue-line", story.line));
      root.append(dialogue);
    }
    if (story.media != null) root.append(F.plate(story, preview));
    for (const text of story.text.split("\n\n")) root.append(el("p", "fl-paragraph", text));
    if (gain) root.append(F.resultLine(gain));
  };
  function illustration(row, r, preview = false) {
    const copy = el("div", "fl-prose");
    F.prose(copy, reading(row, r), effects(r), preview);
    return copy;
  }

  // Normal notices describe events that already happened. The chief can
  // settle the resulting dispute only once. Do not infer a choice from a
  // disclosure, a passage redraw, a dismissal or a visit to the archive.
  function openReading(row, entry, regional, replay) {
    const v = vars();
    v.fireReading = {
      key: row.key, turn: turn(), index: (v.eventQueue || []).indexOf(entry), entryId: entry?.entryId,
      region: !!regional, reportId: regional?.id, replay
    };
    Engine.play("Fire_Chronicle");
  }
  function responseButton(label, key, subject, select) {
    const place = State.passage, moment = State.turns;
    const button = action(label, () => {
      if (button.disabled || !button.isConnected || button.closest("[hidden], .passage-out") ||
          State.passage !== place || moment !== State.turns || !canIllustrate(subject)) return;
      select();
    }, "event-inline-action");
    button.dataset.fireChoice = key;
    return button;
  }
  F.terms = (row, plain, entry) => {
    const gift = !plain && entry && H.quoteGift(entry.duskId, sourceOf(entry));
    return summary(addGift(awardFor(plain ? ordinary(row) : row, !plain), gift));
  };
  function offerReading(body, row, entry, regional) {
    const subject = entry || regional;
    if (!row?.choice || State.passage !== "Event_Screen" || !canIllustrate(subject)) return;
    const paid = receipt(row, entry);
    const answer = plain => {
      const method = plain ? ordinary(row) : reading(row, paid || { duskId: entry?.duskId });
      const key = row.key + (plain ? ":regular" : "");
      const label = paid ? "Вспомнить: «" + (method.title || row.title) + "»" : method.choice;
      const button = responseButton(label, key, subject, () => {
        if (entry && (!(vars().eventQueue || []).includes(entry) || !events.isEntryVisible(entry))) return;
        if (!paid && receipt(row, entry)) return;
        if (!paid) record(row, { entry, plain });
        openReading(row, entry, regional, !!paid);
      });
      if (!paid) button.append(el("small", "choice-note", F.terms(row, plain, entry)));
      body.append(button);
    };
    if (paid) {
      const delta = body.querySelector(".event-delta");
      (delta || body).append(el("div", "fl-gains", "Итог решения: " + effects(paid)));
      answer(paid.side === "regular");
    } else {
      if (row.question) body.append(el("p", "fl-question", row.question));
      if (row.ordinary) answer(true);
      answer(false);
    }
  }

  // No after-the-fact payment for a closed incident. These alternatives
  // invoke the same handlers as the ordinary burial and council board.
  function aftermath(body, entry, row) {
    const group = body.querySelector(".event-inline-action-controls");
    if (!group || events.normalizeEntry(entry).closed) return;
    for (const [actionId, reply] of [["npc_death_family_handles", row], ["npc_death_handle_personally", paths.death_council]]) {
      if (!events.getActionAvailability(entry, actionId).ok) continue;
      const button = responseButton(reply.choice, reply.key, entry, () => {
        if (receipt(row, entry) || events.normalizeEntry(entry).closed) return;
        const result = events.executeAction(entry.entryId, actionId);
        if (!result.ok) return;
        const major = result.outcome?.majorEntryId && events.findEntryById(result.outcome.majorEntryId);
        if (major && result.outcome.navigatePassage) {
          vars().currentEvent = major;
          F.openHearing(reply, entry, () => Engine.play(result.outcome.navigatePassage));
        } else {
          record(reply, { entry });
          openReading(reply, entry, null, false);
        }
      });
      button.append(el("small", "choice-note", F.terms(reply)));
      group.append(button);
    }
  }
  function hearingOffer(root, entry, request) {
    const row = paths[setup.federation.COUNCIL_REQUEST_NOTICE_ID];
    const owner = entry || request;
    if (!request || request.state === "ongoing" || receipt(row, owner) ||
        !canIllustrate(request) || !canIllustrate(owner)) return;
    const button = responseButton(row.choice, row.key, owner, () => {
      const current = setup.federation.getCouncilRequest(request.id);
      if (!current || current.state === "ongoing" || !canIllustrate(current)) return;
      F.openHearing(row, owner, () => setup.federation.beginCouncilRequest(request.id));
    });
    button.dataset.fireRequest = request.id;
    button.append(el("small", "choice-note", F.terms(row)));
    root.append(button);
  }
  // The same petition can be opened from a notice or from Federation.
  // Both entrances must find the same receipt, not a second paid audience.
  Macro.add("firePetition", { handler() {
    const id = this.args[0];
    const entry = vars().eventQueue?.find(e => e.federationRequestIds?.includes(id));
    hearingOffer(this.output, entry, setup.federation.getCouncilRequest(id));
  } });
  function petitions(body, entry) {
    const federation = setup.federation;
    for (const id of entry.federationRequestIds || []) {
      const request = federation.getCouncilRequest(id);
      if (!request || request.state === "ongoing" || !canIllustrate(request)) continue;
      const view = federation.getCouncilRequestView(request);
      body.append(el("p", "fl-question", view.title + " · " + view.participants),
        action("Выслушать просьбу", () => federation.beginCouncilRequest(id), "event-inline-action"));
      hearingOffer(body, entry, request);
    }
  }
  function reportStory(entry, row, saved) {
    const story = reading(row, saved);
    // Use the original pool draw, not a new random pick upon replay.
    const stock = entry?._imgChosen || entry?.event?.img;
    return { ...story,
      stock: stock || story.stock, legacy: stock ? !entry.event.nsfwImgNew : story.legacy };
  }
  F.showPlan = function (entry, body) {
    // The feed builds even hidden cards. Only load the media on expansion.
    const previous = body.querySelector(".fl-order-story");
    previous?.querySelector("video")?.pause();
    previous?.remove();
    if (entry.firePlan !== "personal" || !entry.expanded || !canIllustrate(entry)) return;
    const row = F.path(entry), r = receipt(row, entry);
    if (!r || r.key !== row.key) return;
    const copy = el("div", "fl-order-story fl-prose");
    F.prose(copy, reportStory(entry, row, r), effects(r));
    body.append(copy);
  };
  F.report = function (entry, body) {
    // A regular plan cannot be sold a second time in the report. Pre-order
    // saves with an unclaimed invitation still have their original action.
    if (entry.firePlan) { F.showPlan(entry, body); return; }
    // The returning caravan and visiting traders are optional notices with
    // their own playable encounters. Do not bypass the native Meet action.
    const destination = entry.event?.passage;
    if (destination === "Event_Major_TribeTrade" || destination === "Event_Major_Tomaso") return;
    const row = F.path(entry), paid = receipt(row, entry);
    if (row.key === setup.federation.COUNCIL_REQUEST_NOTICE_ID) {
      petitions(body, entry);
      if (!paid) return;
    }
    if (!paid && row.key === setup.npcDeath.aftermathEventId) return aftermath(body, entry, row);
    offerReading(body, paths[paid?.key] || row, entry);
  };
  F.region = function (report, body) {
    const development = { subjugate_tribe: "mishan_subjugation", establish_extraction_outpost: "mishan_extraction_outpost" };
    const key = report.activityKey || development[report.developmentKey];
    const row = book.regional[key] || book.regional[report.family] || book.regional.unknown;
    offerReading(body, row, null, report);
  };
  Macro.add("fireReport", { handler() {
    const v = vars(), mark = v.fireReading, row = paths[mark?.key];
    const entry = mark?.entryId ? events.findEntryById(mark.entryId) : v.eventQueue?.[mark?.index];
    const saved = row && mark.turn === turn() && (mark.region || (entry && (F.path(entry) === row || entry.fireResult?.key === row.key)))
      ? receipt(row, entry) : null;
    const box = el("div", "hub-textbox"), buttons = el("div", "hub-buttons");
    if (saved && canIllustrate(entry)) {
      box.append(el("h2", "", book.stories.get(saved.duskId)?.title || row.title));
      if (saved.side === "regular") {
        box.append(el("p", "fl-paragraph", ordinary(row).text), F.resultLine(effects(saved)));
      } else F.prose(box, reportStory(entry, row, saved), effects(saved), mark.replay);
    } else box.append(el("p", "", "Совет окончен. Пора вернуться к делам племени."));
    buttons.append(action(mark?.region ? "К вестям из региона" : "К хронике лагеря", () => {
      if (State.passage !== "Fire_Chronicle") return;
      delete vars().fireReading;
      vars().reportScreenTab = mark?.region ? "rumors" : "events";
      if (mark?.reportId) (setup.councilFireUI.foreignDisclosure ??= Object.create(null))[mark.reportId] = true;
      Engine.play("Event_Screen");
      // A long feed should resume at the same notice, not at its first card.
      requestAnimationFrame(() => {
        const root = document.querySelector('#passages > [data-passage="Event_Screen"]:not(.passage-out)');
        const cards = root?.querySelectorAll(mark?.region ? "[data-report-id]" : ".event-card");
        const card = Array.from(cards || []).find(node => mark?.region
          ? node.dataset.reportId === String(mark.reportId)
          : node.dataset.entryId === mark?.entryId);
        const toggle = card?.querySelector(".event-disclosure-toggle, .foreign-disclosure-toggle");
        toggle?.focus({ preventScroll: true });
        toggle?.scrollIntoView({ block: "nearest" });
      });
    }, "macro-button"));
    this.output.append(box, buttons);
  } });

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
      head.append(el("span", "", "Ход " + r.turn), el("strong", "", book.stories.get(r.duskId)?.title || row.title));
      block.append(head);
      block.addEventListener("toggle", () => {
        block.querySelector("video")?.pause();
        block.replaceChildren(head);
        if (!block.open) return;
        if (r.side === "regular") block.append(el("p", "", ordinary(row).text), el("small", "fl-gains", effects(r)));
        else if (available()) block.append(illustration(row, r, true));
      });
      list.append(block);
    }
    body.append(list);
  });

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
  // An advantage belongs to this particular approach, not to the entire
  // expedition or a later encounter reusing the same template.
  F.skillLabel = skill => ({ charisma: "Обаяние", leadership: "Лидерство", wisdom: "Мудрость",
    strength: "Сила", endurance: "Выносливость", stewardship: "Хозяйственность" })[skill];
  function giveSupport(row, entry, skill, destination) {
    const h = ledger(), details = [];
    const key = row.fork || row.key;
    if (skill) {
      h.support = { turn: turn(), skill, passage: State.passage, moment: State.turns, destination };
      details.push(F.skillLabel(skill) + " +3 на эту проверку");
    }
    if (entry && key.startsWith("major_federation_") && vars().federation) {
      const { before, after } = setup.federation.adjustCohesion(2);
      details.push("Сплочённость союза " + signed(after - before));
    }
    const id = entry?.event?.sourceTribeId || entry?.event?.data?.sourceTribeId;
    if (id && key.startsWith("road_Event_Major_") && !row.fork && !key.includes("Mishan") && key !== "road_Event_Major_TribeTrade") {
      const tribe = setup.tribes.getById(id);
      if (tribe) {
        const { before, after } = setup.tribes.applyRelationDelta(tribe, 3);
        setup.tribes.upsert(id, tribe);
        details.push("Отношения с племенем " + signed(after - before));
      }
    }
    return details.join(" · ");
  }
  F.checkBonus = function (key) {
    if (!available()) return 0;
    const activeBonus = F.approachBonus(key);
    if (activeBonus) return activeBonus;
    const boost = vars().firelight?.support;
    if (!boost || boost.turn !== turn()) return 0;
    if (boost.skill) {
      if (boost.skill !== key) return 0;
      const activate = boost.moment === State.turns && boost.passage === State.passage;
      const resolve = boost.moment + 1 === State.turns && boost.destination === State.passage;
      return activate || resolve ? 3 : 0;
    }
    // Preserve a pending roll from a pre-contract slot.
    if (!["charisma", "wisdom", "leadership"].includes(key)) return 0;
    const active = vars().currentEvent;
    if (boost.id) return active && (occurrence(active) || queueId(active)) === boost.id ? 2 : 0;
    return passageRow(State.passage)?.key === boost.key ? 2 : 0;
  };

  book.installEncounters(api);
  book.installBargains(api, { record, effects, summary });
  book.installAssembly(api, { receipt, record, effects, commit });
  book.installScenes(api, { receipt, record, effects, summary, giveSupport, commit, same, owner, storedId });
  book.localize({ $, setup, State });
};
