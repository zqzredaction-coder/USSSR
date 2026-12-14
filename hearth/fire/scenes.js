/* Choices live in the original action lists. A click either leads to an
 * ordinary result passage or replaces the narrative of a multi-step scene.
 * Do not play a quest's opening a second time: it can charge AP or roll dice. */
"use strict";
window.ChieftainBook.installScenes = function (api, state) {
  const { setup, State, Engine, Macro, $, el, action } = api;
  const { receipt, record, effects, summary, giveSupport, commit, same, owner, storedId } = state;
  const { paths, conversations, rites, houseRites: houses } = this;
  const F = setup.fire, H = setup.hearth, events = setup.eventEngine;
  const vars = () => State.variables;
  const turn = () => Number(vars().turn || 0);
  const current = () => vars().currentEvent;
  const active = entry => entry && same(current(), entry) && !entry.resolved &&
    !events.normalizeEntry(owner(entry)).closed && !events.normalizeEntry(entry).closed;
  const moment = key => ({ key, passage: State.passage, moment: State.turns });
  const here = mark => mark?.passage === State.passage && mark.moment === State.turns;

  // A redraw isn't another year of training or another stage of migration.
  F.firstPrologueView = function () {
    if (here(vars().firePrologue)) return false;
    vars().firePrologue = moment("prologue");
    return true;
  };

  // Reloads, the settings page and system saves may all redraw the same
  // moment. Going on another expedition, even this season, is a fresh cost.
  F.onExpeditionPage = () => here(vars().fireExpeditionCost);
  F.markExpeditionPage = () => { vars().fireExpeditionCost = moment("expedition"); };
  F.spendExpeditionPoint = function () {
    if (F.onExpeditionPage()) return;
    const v = vars();
    v.energy = Math.max(0, Number(v.energy || 0) - 1);
    F.markExpeditionPage();
  };

  function choice(label, key, choose) {
    const mark = moment(key);
    const button = action(label, () => {
      if (!button.isConnected || button.closest(".passage-out") || !here(mark) || button.disabled) return;
      choose(button);
    }, "macro-button");
    button.dataset.fireChoice = key;
    return button;
  }
  function changed() {
    commit();
    setup.ui.updateStats();
    setup.ui.updateCivilization();
  }
  function focus(root) {
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
    for (let node = root; node; node = node.parentElement) {
      if (node.scrollTop) node.scrollTop = 0;
      if (node.id === "passages") break;
    }
  }
  function award(row, entry, skill, target) {
    const detail = giveSupport(row, entry, skill, target);
    return record(row, { entry, passage: State.passage, detail });
  }

  // The case book and the handful of vanilla one-button endings all use
  // the game's normal completion routine, including federation requests.
  function resolve(row, entry, plain, destination) {
    if (!active(entry) || receipt(row, entry) || (!plain && !F.canOffer(entry))) return;
    record(row, { entry, passage: State.passage, plain });
    vars().fireOutcome = { key: storedId(row), destination };
    Engine.play("Fire_Resolve");
  }
  function hearing(output, result) {
    const entry = current(), box = el("div", "hub-textbox"), buttons = el("div", "hub-buttons");
    output.append(box, buttons);
    const sale = result && vars().fireOutcome?.sale;
    if (sale) {
      const row = paths[sale.key];
      if (F.canOffer(entry)) F.prose(box, row, effects(sale));
      else box.append(el("p", "", "Обмен состоялся."));
      buttons.append(action("К итогам обмена", () => {
        if (vars().fireOutcome?.sale !== sale) return;
        const { destination } = vars().fireOutcome;
        delete vars().fireOutcome;
        Engine.play(destination);
      }, "macro-button"));
      return;
    }
    if (!active(entry)) {
      box.append(el("p", "", "Совет уже разошёлся."));
      buttons.append(action("К списку дел", () => {
        vars().currentEvent = null;
        Engine.play("Event_Screen");
      }, "macro-button"));
      return;
    }
    const row = F.path(entry), key = storedId(row), r = receipt(row, entry);
    const outcome = result && vars().fireOutcome?.key === key ? vars().fireOutcome : null;
    box.append(el("h2", "", row.title));
    if (!r && !result && (row.regular || (row.choice && F.canOffer(entry)))) {
      box.append(el("p", "fl-paragraph", F.hearingPrompt(row, entry)));
      function answer(plain) {
        const label = plain ? row.regular.choice : row.choice;
        const button = choice(label, key + (plain ? ":regular" : ""), () => resolve(row, entry, plain));
        button.append(el("small", "choice-note", F.terms(row, plain)));
        buttons.append(button);
      }
      if (row.regular) answer(true);
      if (row.choice && F.canOffer(entry)) answer(false);
      return;
    }
    // Older slots may already have a receipt on Fire_Hearing. Re-open the
    // saved answer, never award it again or expose it with content disabled.
    if (r?.side === "regular" && row.regular) {
      box.append(el("p", "fl-paragraph", row.regular.text), F.resultLine(effects(r)));
    } else if (r && F.canOffer(entry)) {
      F.prose(box, row, effects(r));
    } else {
      box.append(el("p", "fl-paragraph", r ? "Твой ответ уже принят." : row.premise));
    }
    buttons.append(action("Продолжить", () => {
      if (!active(entry)) return;
      delete vars().fireOutcome;
      const next = outcome?.destination;
      if (["Raid_V1_Defense_Setup", "Event_Major_Nostalgia_1", "Event_Major_TribeTrade"].includes(next)) {
        Engine.play(next);
      } else events.finishCurrentMajor();
    }, "macro-button"));
  }
  Macro.add("fireHearing", { handler() { hearing(this.output, false); } });
  Macro.add("fireResult", { handler() { hearing(this.output, true); } });

  // These native result passages roll while rendering. Store the completed
  // roll (and its cost) in the same moment a reload will restore.
  $(document).on(":passageend.fireRoll", () => {
    const v = vars();
    if (here(v.fireSettlement) || (here(v.fireDecision) && v.fireDecision.arrived)) commit();
  });

  // When only the exit is unconditional, a redraw can still recover the
  // paid departure if a map update changed the original entry condition.
  F.continuing = key => here(vars().fireDecision) && vars().fireDecision.key === key;
  // A way is bound to the native control *inside* the same Twine condition.
  // Never infer the action from translated text, visible order, or a second
  // copy of the quest logic. Disabled checks and captured locals stay native.
  const group = row => paths[row.fork] || row;
  const perTurn = row => /^(?:path_|way_)/.test(row.key) || row.key === setup.unfinishedPilgrimage.retryEventId;
  function canChoose(row, entry) {
    if (!F.canOffer(entry || current())) return false;
    if (row.key === setup.unfinishedPilgrimage.retryEventId) {
      return !vars().questFlags?.unfinished_pilgrimage_resolved && !vars().unfinishedPilgrimageRetryResolved;
    }
    return perTurn(row) || (active(entry) && F.path(entry) === row);
  }
  function frame(from) {
    const buttons = from.closest(".hub-buttons, .raidv1-setupactions, .mishan-action-tip, .mishan-federation-footer");
    const box = buttons?.closest(".raidv1-prepshell, .mishan-federation-shell") || buttons?.closest(".hub-textbox, .intro-grounded, .intro-creation") ||
      from.closest(".passage")?.querySelector(".hub-textbox, .intro-grounded, .intro-creation");
    return { box, buttons };
  }
  function original(from) {
    let node = from.previousElementSibling;
    while (node?.tagName === "BR") node = node.previousElementSibling;
    return node?.matches("button:not(:disabled), a.link-internal") ? node : null;
  }
  function playScene(box, row, paid, replace) {
    // A preceding beat may already have used the same illustration.
    if (row.stock && Array.from(box.querySelectorAll("img,video")).some(node =>
      (node.dataset.renderImage || node.getAttribute("src")) === row.stock)) paid.local = true;
    const lines = document.createDocumentFragment();
    if (F.canOffer(current())) {
      F.prose(lines, paid.local ? { ...row, stock: null } : row, effects(paid));
      box.dataset.flScene = row.key;
    } else lines.append(el("p", "", "Условия приняты."));
    if (replace) box.replaceChildren(lines);
    else box.prepend(lines);
  }
  function bindEnding(from, row, paid, control) {
    const { buttons, box } = frame(from);
    if (!buttons || !box) return;
    const inside = box.contains(buttons);
    // A terminal choice (or a script without a result passage) needs one
    // beat of prose before it closes. Only the chosen continuation survives.
    if (control) {
      buttons.replaceChildren(control);
      control.textContent = "Продолжить";
      control.removeAttribute("aria-label");
      control.removeAttribute("title");
    } else from.remove();
    if (box.matches(".raidv1-prepshell, .mishan-federation-shell")) {
      const story = el("div", "hub-textbox");
      buttons.className = "hub-buttons";
      box.className = "fl-defense";
      box.replaceChildren(story);
      playScene(story, row, paid, true);
    } else playScene(box, row, paid, true);
    if (inside) box.append(buttons);
    if (box.isConnected) focus(box);
  }
  $(document).on(":passagerender.fireDecision", e => {
    const mark = vars().fireDecision;
    if (!here(mark) || !mark.arrived) return;
    const box = e.content.querySelector(".hub-textbox, .intro-grounded, .intro-creation, .mishan-federation-result-copy");
    const row = paths[mark.key];
    if (box && row && !box.dataset.flScene) playScene(box, row, mark.paid, false);
  });
  // <<goto>> may be delayed or conditional (a job assignment can fail,
  // for example). Let the original handler authorize the transition before
  // recording anything. :passageinit still owns the outgoing SugarCube
  // moment and runs before State.create makes the destination snapshot.
  let pending;
  // The native council opener performs its own eligibility checks and may
  // refuse the request. It plays the hearing synchronously on success.
  F.openHearing = function (row, entry, begin) {
    if (pending || receipt(row, entry) || !F.canOffer(entry)) return;
    const order = pending = { ...moment(row.key), entry };
    try { begin(); } finally { if (pending === order) pending = null; }
  };
  F.approachBonus = key => pending?.skill === key && here(pending) ? 3 : 0;
  $(document).on(":passageinit.fireWay", event => {
    const order = pending;
    pending = null;
    if (!order || !here(order)) return;
    const { key, skill, entry, local } = order;
    const destination = event.passage.name;
    // A camp can move, a lead may have no valid tile, or the proposed price
    // can change. Diplomacy also opens a result page for a blocked request.
    // A failed *roll* is a real outcome; a deal that never ran is not.
    if (State.passage === "Mishan_FederationOperations" && !vars().pendingMishanFederationOperationResult?.ok) return;
    if (State.passage === "Tribe_KnowledgeShare" && !vars().dynamicQuestShareResult?.ok) return;
    if (State.passage.startsWith("Tribe_Friendly_InstigateRaid")) {
      const offer = setup.instigateRaid.readOffer(setup.diplomacy.activeTribeId());
      if (!offer || (destination.endsWith("_Resolve") && !["accepted", "declined"].includes(offer.stage))) return;
    } else if (State.passage.startsWith("Tribe_") && destination.endsWith("_Resolve") && vars().diplomacyResult?.blocked) return;
    const paid = award(paths[key], entry, skill, destination);
    if (local) paid.local = true;
    vars().fireDecision = { key, paid, passage: destination, moment: State.turns + 1, arrived: true };
  });
  // Prices are native values from the current branch. Do not parse a
  // translated label or use a fallback tariff from a different quest.
  const prices = { goods: "Товары", resources: "Материалы", food: "Еда", energy: "ОД",
    cohesion: "Сплочённость", belief: "Вера", relations: "Отношения" };
  function priceTag(context, amount) {
    if (amount == null) return context;
    const costs = context === "offer" ? setup.instigateRaid.payable(amount).bundle : { [context]: amount };
    return Object.entries(costs).filter(([, cost]) => cost > 0)
      .map(([kind, cost]) => prices[kind] + " −" + cost).join(" · ");
  }
  function offer(macro, attached) {
    const [key, target, skill, context, amount] = macro.args, row = paths[key];
    if (!row?.choice) return macro.error("Unknown story choice: " + key);
    if (/^(?:Gallery|Replay)/.test(State.passage)) return;
    const base = group(row), entry = perTurn(base) ? null : current();
    const v = vars(), mark = v.fireDecision || v.fireBranch;
    const paid = receipt(base, entry);
    if (paid) {
      if (mark?.key === key && here(mark) && !mark.arrived && paid.side !== "regular") {
        const marker = el("span");
        marker.hidden = true;
        macro.output.append(marker);
        $(document).one(":passagerender.fireBranch", () => {
          bindEnding(marker, row, paid, attached ? original(marker) : null);
        });
      }
      return;
    }
    if (!canChoose(base, entry)) return;
    const btn = choice(row.choice, key, button => {
      if (pending || !canChoose(base, entry) || receipt(base, entry)) return;
      if (!attached && target) return resolve(row, entry, false, target);
      const control = attached && original(button);
      if (attached && (!control || !frame(button).box || control.closest("[hidden]"))) return;
      const local = !!(row.stock && frame(button).box?.querySelector(`[data-render-image="${row.stock}"], [src="${row.stock}"]`));
      if (attached && target) {
        const order = pending = { ...moment(key), skill, entry, local };
        button.disabled = true;
        control.click();
        // No passage means the native action was refused. Don't leave a
        // credit, a skill bonus or an armed handler for a different choice.
        setTimeout(() => {
          if (pending !== order) return;
          pending = null;
          button.disabled = false;
        }, 400);
        return;
      }
      const paid = award(row, entry, skill, target);
      if (local) paid.local = true;
      v.fireDecision = { ...moment(key), paid };
      bindEnding(button, row, paid, control);
      changed();
    });
    btn.setAttribute("aria-description", F.terms(row));
    if (attached) {
      btn.dataset.fireWay = base.key;
      // The control is a sibling only after SugarCube has assembled the wiki.
      $(document).one(":passagerender.fireWay", () => {
        const native = original(btn);
        if (!native || !frame(btn).box) { btn.remove(); return; }
        const note = native.querySelector(".choice-note")?.textContent.trim();
        const detail = priceTag(context, amount);
        const condition = [detail, note, skill && F.skillLabel(skill) + " +3"].filter(Boolean).join(" · ");
        if (condition) btn.append(el("small", "choice-note", condition));
      });
    }
    macro.output.append(btn);
  }
  Macro.add("fireChoice", { handler() { offer(this, false); } });
  Macro.add("fireWay", { handler() { offer(this, true); } });

  // Payment in service guarantees an actual exchange of this proposal. It
  // cannot make a free demand, move people or bypass stock and item limits.
  F.canTradeService = function (deal, evaluation) {
    return H.enabled() && deal?.open && !deal.settled && deal.phase !== "counteroffer" &&
      !deal.swayAnimating && !evaluation.swayActive && evaluation.requestValue > 0 &&
      evaluation.offerValue >= evaluation.requestValue * 0.65 && !deal.playerGives?.tribesmen &&
      !deal.playerReceives?.tribesmen && setup.trade.canApplyDeal(deal).ok;
  };
  function finishSale(row, entry, destination) {
    // The selected goods have already changed hands. Never add a second
    // bundle (or charge the price again) on the way to the receipt.
    const sale = record(row, { entry, passage: State.passage, gains: { allure: 2 }, detail: "Обмен состоялся" });
    vars().fireOutcome = { sale, destination };
    Engine.play("Fire_Resolve");
  }
  F.tradeOffer = function (root, deal) {
    const entry = deal.fromEvent ? current() : null;
    const row = paths.road_Event_Major_TribeTrade;
    const actions = root.querySelector(".trade-v2-actions");
    const allowed = () => !receipt(row, entry) && (entry
      ? State.passage === "Event_Major_TribeTrade" && canChoose(row, entry)
      : State.passage === "Tribe_Trade" && F.canOffer());
    if (!actions || !allowed()) return;
    const trade = setup.trade;
    const valid = () => F.canTradeService(deal, trade.evaluate(deal, { preview: true }));
    const button = choice(row.choice, row.key, () => {
      if (!allowed() || vars().tradeDeal !== deal || !valid()) return;
      const result = trade.submitOffer({ service: true });
      if (result?.status !== "accepted") { trade.render(root); return; }
      if (entry) entry.tradeV2Deal = deal;
      finishSale(row, entry, State.passage);
    });
    button.disabled = !valid();
    button.append(el("small", "choice-note", button.disabled
      ? "Предложи не менее 65% цены. Без Внушения и обмена людьми."
      : "Обмен сразу, на указанных условиях"));
    actions.prepend(button);
  };

  F.tomasoOffer = function (root, visit) {
    const actions = root.querySelector(".trade-v2-actions"), row = paths.way_tomaso_goods;
    if (!actions || !F.canOffer(current()) || receipt(row) || visit.tradeComplete || visit.outcome) return;
    const merchant = setup.tomaso;
    const valid = () => {
      const { requested, offered } = merchant.quote();
      return merchant.visit() === visit && !visit.swayActive && !visit.askPeople && !visit.askServices &&
        visit.askGoods > 0 && visit.askGoods <= visit.goodsStock && requested > 0 && offered >= requested * 0.65 &&
        visit.offerFood <= vars().food && visit.offerResources <= vars().resources;
    };
    const button = choice(row.choice, row.key, () => {
      if (!F.canOffer(current()) || receipt(row) || !valid()) return;
      if (!merchant.finalize({ service: true }).ok) return merchant.renderTrade(root);
      merchant.leaveTrade();
      finishSale(row, null, "Event_Major_Tomaso_Resolve");
    });
    button.disabled = !valid();
    button.append(el("small", "choice-note", "Только за товары · От 65% цены · Без Внушения"));
    actions.prepend(button);
  };

  // A conversation is an action in the existing Talk or Personal menu.
  // Opening that menu, changing tabs or seeing a greeting is not consent.
  function guest(id, named) {
    const v = vars();
    if (named) return v.npcTalkMenu?.[id] === "category:talk" ? F.partner(id) : null;
    return v.randomNpcInteractTab === "personal" && !v.randomNpcEnlightenMenu ? H.companion(id) : null;
  }
  function reply(body, id, named, pair) {
    const { npc, person, key } = pair;
    if (named) {
      const row = conversations[id], r = receipt(row);
      if (!r) return;
      F.prose(body, row, effects(r));
    } else H.reply(body, id, npc.name);
    const root = body.closest(".npc-interaction-frame");
    root?.classList.remove("is-greeting");
    body.closest(".npc-interaction-narrative")?.classList.remove("is-greeting");
    const value = root?.querySelector(".npc-interaction-relation-value strong");
    if (value) value.textContent = person[key] ?? npc[key];
  }
  Macro.add("fireReply", { handler() {
    const [id] = this.args, mark = vars().fireReply, named = State.passage === "Talk_1";
    if (mark?.key !== id || !here(mark)) return;
    const pair = guest(id, named);
    if (!pair) return;
    const body = el("div", "fl-reply");
    this.output.append(body);
    reply(body, id, named, pair);
  } });
  Macro.add("fireTalk", { handler() {
    const [id] = this.args, named = State.passage === "Talk_1";
    if (!named && State.passage !== "Random_NPC_Interact") return;
    const row = conversations[id];
    const available = () => guest(id, named) && (named ? row && !receipt(row) : H.invitation(id));
    if (!available()) return;
    const label = named ? row.choice : H.invitation(id);
    this.output.append(choice(label, named ? row.key : "companion", button => {
      const body = button.closest(".npc-interaction-frame")?.querySelector(".talk-response-content, .campfollow-response-text:not(.talk-stage-prose)");
      if (!body || !available()) return;
      const pair = guest(id, named);
      if (named) {
        const { npc, person, key } = pair;
        const before = Number(person[key] ?? npc[key] ?? 0);
        const after = setup.npcInteractions.applyBondDelta(id, npc, person, key, 4);
        const detail = (key === "love" ? "Привязанность +" : "Доверие спутника +") + (after - before);
        record(row, { detail });
      } else H.invite(id, pair);
      vars().fireReply = moment(id);
      button.remove();
      body.replaceChildren();
      reply(body, id, named, pair);
      changed();
      focus(body);
    }));
  } });
  F.inReply = id => here(vars().fireReply) && vars().fireReply.key === id && !!guest(id, State.passage === "Talk_1");

  // A household supplies more of the offering, but must itself be paid.
  // Both quotes start from the live ritual cost. The native requirement
  // check and the debit get the exact same basket, including all other costs.
  const RT = setup.rituals;
  const methods = [true, "houses"]; // true remains the original personal offer
  F.ritePrice = function (def, service = true) {
    const row = service === "houses" ? houses[def.id] : rites[def.id];
    if (!row || !H.enabled() || receipt(row)) return null;
    const costs = { ...RT.getEffectiveCosts(def) };
    const amount = Number(costs[row.offering] || 0);
    const saved = Math.floor(amount * (row.fee ? 0.75 : 0.5));
    if (!saved) return null;
    costs[row.offering] -= saved;
    let quote = summary({ [row.offering]: saved });
    if (row.fee) {
      costs[row.fee] = Number(costs[row.fee] || 0) + row.amount;
      quote += " · Плата хозяйкам: " + summary({ [row.fee]: -row.amount });
    }
    return { row, costs, saved: quote };
  };
  F.riteAccess = function (id) {
    const normal = RT.getAvailability(id);
    if (normal.ok || normal.state !== "Missing requirements") return normal;
    const def = RT.getDef(id);
    if (!def) return normal;
    for (const service of methods) {
      if (!F.ritePrice(def, service)) continue;
      const alternate = RT.getAvailability(def.id, { service });
      if (alternate.ok) return { ...alternate, service };
    }
    return normal;
  };
  F.riteStart = function (mount, def, back) {
    if (!def) return;
    for (const service of methods) {
      const price = F.ritePrice(def, service);
      if (!price || !RT.getAvailability(def.id, { service }).ok) continue;
      const row = price.row;
      if (row.premise) {
        const prose = mount.closest(".rr-card")?.querySelector("[data-rr-narrative]");
        if (prose && !prose.querySelector(".fl-rite-terms")) prose.append(el("p", "fl-rite-terms", row.premise));
      }
      const button = choice(row.choice, row.key, () => {
        if (F.ritePrice(def, service)) RT.begin(def.id, service);
      });
      button.append(el("small", "choice-note", "Останется в запасе: " + price.saved));
      back.before(button);
    }
  };
  F.sealRite = function (result, price) {
    const row = price.row;
    result.fireChoice = row.key;
    // Food, materials and goods have already been settled by RT.begin.
    const detail = "Сбережено: " + price.saved;
    const gains = row.fee ? { trust: 1, allure: 1 } : { allure: 2 };
    result.fireResult = record(row, { detail, gains });
  };
  F.ritual = function (root, result) {
    if (!H.enabled() || !result?.fireChoice || !State.passage.startsWith("Ritual_Result") ||
        result.passage !== State.passage || result.turn !== turn()) return;
    const row = paths[result.fireChoice] || rites[result.id] || paths.path_rite;
    const r = result.fireResult || receipt(row);
    const body = root.querySelector("[data-rr-narrative]");
    if (!body || !r || r.key !== row.key) return;
    body.replaceChildren();
    F.prose(body, result.mediaSrc && !row.fee ? { ...row, stock: result.mediaSrc, legacy: true } : row, effects(r));
  };
};
