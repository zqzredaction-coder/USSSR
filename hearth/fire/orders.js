/* A commission and the ordinary method are two ways of selecting the same
 * season action, not two purchases. Leave the base price, checks, yields,
 * refunds, tutorial gates and automation in SugarCube's planner. */
"use strict";
window.ChieftainBook.installOrders = function (api, { record, summary, awardFor, addGift }) {
  const { setup, State, Engine, $, el, action, sheet, closeSheet } = api;
  const { plans, paths } = this, book = this;
  const F = setup.fire, H = setup.hearth, season = setup.seasonPlan;
  const vars = () => State.variables, turn = () => Number(vars().turn || 0);
  const planByReport = {};
  for (const plan of Object.values(plans)) {
    planByReport[plan.eventId] = plan;
    if (plan.group) {
      const { id, name, tip, group, cost, eventId, stat, yields } = plan;
      season.actions.push({ id, label: name, group, cost });
      season.eventMap[id] = { id: eventId, stat, yields, title: name, text: tip };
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
    return plan.tip;
  };
  F.planName = id => plans[id]?.name || id;
  F.hasOrder = id => !!vars().fireOrders?.[id] && season.isSelected(id) && H.enabled();
  F.togglePlan = function (id, personal) {
    if (personal && (!plans[id] || !H.enabled())) return false;
    // Clicking the selected method cancels it. Switching methods while it
    // is paid for never refunds/rebuys an AP (even at zero AP remaining).
    const swap = season.isSelected(id) && F.hasOrder(id) !== personal;
    if (!swap && !season.toggle(id)) return false;
    const orders = vars().fireOrders ??= {};
    if (personal && season.isSelected(id)) orders[id] = true;
    else delete orders[id];
    return true;
  };
  function wages(row) {
    const amounts = awardFor(row, true);
    // The crew's price is either order in camp or enthusiasm. Charge it
    // once with the rest of the settlement, never for inspecting an offer.
    const price = row.reward === "peace" ? "zeal" : "stability";
    amounts[price] = (amounts[price] || 0) - 1;
    return amounts;
  }
  F.settlePlan = function (id, entry) {
    if (!entry || entry.firePlan) return;
    const row = paths[entry.id];
    entry.firePlan = "regular";
    if (!row || !F.hasOrder(id) || !F.canOffer(entry)) return;
    entry.firePlan = "personal";
    record(row, { entry, gains: wages(row), passage: "SeasonPlan" });
  };
  F.planRow = function (row, btn, a) {
    row.dataset.seasonPlanId = btn.dataset.seasonPlanId = a.id;
    row.dataset.spTip = row.dataset.spTip.replace("Locked: ", "Недоступно: ")
      .replace("Not enough ", "не хватает: ").replace("resources", "материалы").replace("food", "еда").replace("energy", "ОД")
      .replace(" AP reserved for Influence Views", " ОД отложено на влияние")
      .replace("Camp is already fortified for your next defensive raid.", "К следующему набегу лагерь уже укреплён.");
    if (plans[a.id]?.group) row.classList.add("fl-new-plan");
    const plan = plans[a.id], personal = F.hasOrder(a.id);
    const selected = season.isSelected(a.id), story = paths[plan?.eventId];
    const contract = H.nextStory(a.id);
    const terms = contract || story;
    const price = H.enabled() && story ? addGift(wages(story), contract && book.chapters[a.id].gift) : null;
    btn.setAttribute("aria-pressed", String(selected && !personal));
    btn.setAttribute("aria-description", row.dataset.spTip);
    // Touch users cannot hover. Open a description without committing AP.
    const info = action("i", () => {
      const body = sheet(F.planName(a.id), "План на сезон · " + (season.isSelected(a.id) ? "выбрано" : "не выбрано"));
      const c = season.getCost(a.id);
      const costs = [`${c.energy} ОД`, c.food && `${c.food} еды`, c.resources && `${c.resources} материалов`].filter(Boolean);
      body.append(el("p", "dusk-gain", costs.join(" · ")), el("p", "", row.dataset.spTip));
      if (H.enabled() && story) {
        body.append(el("h3", "fl-heading", terms.title),
          el("p", "", terms.choice + ". " + terms.lead), el("p", "dusk-gain", summary(price)),
          el("p", "fl-hint", "Цена задачи общая. Выбор другого способа не тратит ОД. Нажми на выбранный ещё раз для отмены. Уговор на один ход, сверх обычной добычи. Автоповтор его не продлевает."));
      }
      body.append(action("Закрыть", closeSheet));
    }, "fl-info");
    info.setAttribute("aria-label", "Описание: " + F.planName(a.id));
    row.append(info);
    if (!H.enabled() || !story) return;
    const offer = action("", () => {
      if (!offer.isConnected || offer.closest(".passage-out") || btn.disabled || offer.disabled || State.passage !== "SeasonPlan") return;
      if (F.togglePlan(a.id, true)) Engine.play("SeasonPlan");
    }, "fl-order");
    offer.dataset.fireOrder = a.id;
    offer.setAttribute("aria-pressed", String(personal));
    offer.setAttribute("aria-description", F.planName(a.id) + ". " + summary(price));
    offer.disabled = btn.disabled;
    offer.append(el("span", "fl-order-label", terms.choice));
    const material = Object.fromEntries(Object.entries(price).filter(([key]) => !["allure", "trust", "fame"].includes(key)));
    offer.append(el("small", "", summary(material)));
    row.classList.toggle("fl-contracted", personal);
    if (personal) row.querySelector(".seasonplan-mark").textContent = "";
    row.append(offer);
  };
  // The tour has its own “Return to Camp” button, but the planner's Back
  // button and restored saves must reach the same step. Refunding either
  // required job also puts the lesson back on the unfinished job.
  $(document).on(":passagestart.firePlan", () => {
    const v = vars();
    if (!v.tutorialOnboardingActive || v.tutorialMode !== "detailed" || v.prologueStage !== "opening" ||
        !["plans_required", "plans_return", "first_end_turn"].includes(v.tutorialStage)) return;
    const ready = v.seasonPlanFlags?.gather_resources && v.seasonPlanFlags?.hunt_great_game;
    if (State.passage === "Hub_1") v.tutorialStage = ready ? "first_end_turn" : "season_plan_hub";
    if (State.passage === "SeasonPlan") v.tutorialStage = ready ? "plans_return" : "plans_required";
  });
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
      if (e.target.closest(".seasonplan-action,.seasonplan-auto-btn,.fl-order")) planScroll = grid.scrollTop;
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
  return planByReport;
};
