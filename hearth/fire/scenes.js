/* Choices live in the original action lists. A click either leads to an
 * ordinary result passage or replaces the narrative of a multi-step scene.
 * Do not play a quest's opening a second time: it can charge AP or roll dice. */
"use strict";
window.ChieftainBook.installScenes = function (api, state) {
  const { setup, State, Engine, Macro, $, el, action } = api;
  const { receipt, record, effects, summary, giveSupport, commit, same, owner, storedId } = state;
  const { paths, conversations, rites } = this;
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
  function award(row, entry) {
    const detail = giveSupport(row, entry);
    return record(row, { entry, passage: State.passage, detail });
  }

  // The case book and the handful of vanilla one-button endings all use
  // the game's normal completion routine, including federation requests.
  function resolve(row, entry, plain, destination) {
    if (!active(entry) || receipt(row, entry) || (!plain && !F.canOffer(entry))) return;
    if (destination === "Event_Major_TribeTrade") award(row, entry);
    else record(row, { entry, passage: State.passage, plain });
    vars().fireOutcome = { key: storedId(row), destination };
    Engine.play("Fire_Resolve");
  }
  function hearing(output, result) {
    const entry = current(), box = el("div", "hub-textbox"), buttons = el("div", "hub-buttons");
    output.append(box, buttons);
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
      box.append(el("p", "fl-paragraph", row.premise));
      if (row.regular) buttons.append(choice(row.regular.choice, key + ":regular", () => resolve(row, entry, true)));
      if (row.choice && F.canOffer(entry)) buttons.append(choice(row.choice, key, () => resolve(row, entry, false)));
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

  // A few original passages already showed this plate (the cave mouth,
  // the stag, etc.). In those cases illustrate the reply with the companion
  // file instead of repeating the same picture in two consecutive beats.
  function changeNarrative(box, row, r) {
    if (row.stock && Array.from(box.querySelectorAll("img,video")).some(node =>
      (node.dataset.renderImage || node.getAttribute("src")) === row.stock)) r.local = true;
    box.replaceChildren();
    F.prose(box, r.local ? { ...row, stock: null } : row, effects(r));
  }

  // Keep the actual, already-bound Twine actions. These hold captured locals,
  // costs, disabled states and the original destinations. Nothing is cloned.
  function showBranch(button, row, r) {
    const buttons = button.closest(".hub-buttons");
    const passage = button.closest(".passage");
    const box = buttons?.closest(".hub-textbox") || passage?.querySelector(".hub-textbox");
    if (!buttons || !box) return;
    const inside = box.contains(buttons);
    button.remove();
    changeNarrative(box, row, r);
    // Follow-up terms may use Twine locals captured in the same passage.
    // Reveal them only once the speaker has actually named those terms.
    for (const next of buttons.querySelectorAll("[data-fire-followup]")) {
      next.replaceWith(...next.childNodes);
    }
    if (inside) box.append(buttons);
    if (box.isConnected) focus(box);
  }
  // The pilgrimage deliberately consumes its queue entry *before* asking
  // where to resume the dream. Only that retry and independent journeys are
  // keyed by season instead of a still-active major occurrence.
  function canChoose(row, entry) {
    if (!F.canOffer(entry)) return false;
    if (row.key === setup.unfinishedPilgrimage.retryEventId) {
      return !vars().questFlags?.unfinished_pilgrimage_resolved && !vars().unfinishedPilgrimageRetryResolved;
    }
    if (row.key.startsWith("path_")) return true;
    return active(entry) && F.path(entry) === row;
  }
  Macro.add("fireChoice", { handler() {
    const [key, destination] = this.args, row = paths[key];
    if (!row?.choice) return this.error("Unknown story choice: " + key);
    if (/^(?:Gallery|Replay)/.test(State.passage)) return;
    const perTurn = key.startsWith("path_") || key === setup.unfinishedPilgrimage.retryEventId;
    const entry = perTurn ? null : current();
    if (!canChoose(row, entry)) return;
    const prior = receipt(row, entry);
    if (prior) {
      const branch = vars().fireBranch;
      if (prior.side !== "regular" && branch?.key === key && here(branch)) {
        // The enclosing textbox does not exist until Wikifier has finished.
        const marker = el("span");
        marker.hidden = true;
        this.output.append(marker);
        $(document).one(":passagerender.fireBranch", () => showBranch(marker, row, prior));
      }
      return;
    }
    this.output.append(choice(row.choice, key, button => {
      if (!canChoose(row, entry) || receipt(row, entry)) return;
      if (destination) return resolve(row, entry, false, destination);
      const r = award(row, entry);
      vars().fireBranch = moment(key);
      showBranch(button, row, r);
      changed();
    }));
  } });

  // The Trade V2 board replaces the entire Twine passage on display and on
  // every edit. Return to the same proposal, not an automatically accepted deal.
  F.tradeOffer = function (root, deal) {
    const entry = current(), row = paths.road_Event_Major_TribeTrade;
    const actions = root.querySelector(".trade-v2-actions");
    if (State.passage !== "Event_Major_TribeTrade" || !actions ||
        !canChoose(row, entry) || receipt(row, entry)) return;
    actions.prepend(choice(row.choice, row.key, () => {
      if (!deal.open || deal.settled || !canChoose(row, entry)) return;
      entry.tradeV2Deal = deal;
      resolve(row, entry, false, "Event_Major_TribeTrade");
    }));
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

  // The priest accepts service in place of half of a specific offering.
  // Use the *same* price in the list, the confirmation and the debit. Neither
  // the human cost nor a cooldown, aspect, terrain or category gate changes.
  const RT = setup.rituals;
  F.ritePrice = function (def) {
    const row = rites[def.id];
    if (!row || !H.enabled() || receipt(row)) return null;
    const costs = { ...RT.getEffectiveCosts(def) };
    const saved = Math.floor(Number(costs[row.offering] || 0) / 2);
    if (!saved) return null;
    costs[row.offering] -= saved;
    return { row, costs, saved: summary({ [row.offering]: saved }) };
  };
  F.riteAccess = function (id) {
    const normal = RT.getAvailability(id);
    if (normal.ok || normal.state !== "Missing requirements") return normal;
    const def = RT.getDef(id);
    if (!def || !F.ritePrice(def)) return normal;
    const alternate = RT.getAvailability(id, { service: true });
    return alternate.ok ? { ...alternate, service: true } : normal;
  };
  F.riteStart = function (mount, def, back) {
    const price = def && F.ritePrice(def);
    if (!price || !RT.getAvailability(def.id, { service: true }).ok) return;
    const button = choice(price.row.choice, price.row.key, () => {
      if (F.ritePrice(def)) RT.begin(def.id, true);
    });
    button.append(el("small", "choice-note", "Останется в запасе: " + price.saved));
    back.before(button);
  };
  F.sealRite = function (result, price) {
    const row = price.row;
    result.fireChoice = row.key;
    // The amount was never debited. Do not give it back as a second bonus.
    result.fireResult = record(row, { detail: "Сбережено: " + price.saved, gains: { allure: 2 } });
  };
  F.ritual = function (root, result) {
    if (!H.enabled() || !result?.fireChoice || !State.passage.startsWith("Ritual_Result") ||
        result.passage !== State.passage || result.turn !== turn()) return;
    const row = rites[result.id] || paths.path_rite;
    const r = result.fireResult || receipt(row);
    const body = root.querySelector("[data-rr-narrative]");
    if (!body || !r || r.key !== row.key) return;
    body.replaceChildren();
    F.prose(body, result.mediaSrc ? { ...row, stock: result.mediaSrc, legacy: true } : row, effects(r));
  };
};
