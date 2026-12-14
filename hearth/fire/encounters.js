/* After Dusk shares the game's passages. Only the read-only archive is a
 * library; opening it must not consume a report, a gift or an interaction. */
"use strict";
window.ChieftainBook.installEncounters = function ({ setup, State, Engine, Macro, $, el, action, sheet }) {
  const { chapters, stories, visits } = this;
  const H = setup.hearth, F = setup.fire;
  const vars = () => State.variables;
  const turn = () => Number(vars().turn ?? 0);
  H.chapters = chapters;
  H.stories = Array.from(stories.values());
  function ledger() {
    return vars().hearth ??= { seen: {}, pending: [], offered: {}, next: {}, visits: {}, diplomacy: {} };
  }

  // An uncollected invitation from a previous version goes with the next
  // matching visit or plan. A rerender of the planner never advances a story.
  H.pending = source => ledger().pending.find(id => stories.get(id)?.source === source);
  // Look up the exact terms without reserving a story. The planner and the
  // settlement must agree even if a player swaps, cancels or reloads.
  H.nextStory = function (source) {
    const chapter = chapters[source];
    if (!H.enabled() || !chapter?.gift) return null;
    const h = ledger(), pending = H.pending(source);
    if (pending) return stories.get(pending);
    const choices = chapter.stories;
    for (let i = 0; i < choices.length; i++) {
      const story = choices[((h.next[source] || 0) + i) % choices.length];
      if (!h.seen[story.id]) return story;
    }
    return null;
  };
  H.offer = function (source) {
    if (!H.enabled()) return null;
    if (visits[source]) F.visit(source);
    const story = H.nextStory(source);
    if (!story) return null;
    const h = ledger(), choices = chapters[source].stories;
    if (h.pending.includes(story.id)) return story.id;
    if (h.offered[source] === turn()) return null;
    h.offered[source] = turn();
    h.next[source] = (choices.indexOf(story) + 1) % choices.length;
    h.pending.push(story.id);
    return story.id;
  };
  H.quoteGift = function (id, source) {
    if (!id || !H.enabled() || stories.get(id)?.source !== source || H.pending(source) !== id || ledger().seen[id]) return null;
    return chapters[source]?.gift;
  };
  H.takeGift = function (id, source) {
    const gift = H.quoteGift(id, source);
    if (!gift) return null;
    const h = ledger();
    h.pending.splice(h.pending.indexOf(id), 1);
    h.seen[id] = true;
    return gift;
  };

  function tale(root, story, guest, result, preview = false) {
    const text = story.text.replace(/\{man\}/g, () => guest || "Твой гость")
      .replace(/\{tribe\}/g, () => guest || "Речной клан");
    F.prose(root, { ...story, text }, result, preview);
  }
  Macro.add("hearthStory", {
    handler() {
      if (!H.enabled()) return;
      const [source, index, guest] = this.args;
      const story = chapters[source]?.stories[index];
      if (!story) return this.error("Unknown story: " + source);
      const preview = /^(?:Gallery|Replay)/.test(State.passage);
      if (!preview) ledger().seen[story.id] = true;
      tale(this.output, story, guest, null, preview);
    }
  });

  // The vanilla Gallery and Extras both link to the same read-only archive.
  H.archiveButton = () => H.enabled()
    ? '<button type="button" class="dusk-badge" data-dusk-archive>После заката</button>' : "";
  $(document).on("click.hearth", "[data-dusk-archive]", () => {
    if (!H.enabled()) return;
    const body = sheet("После заката", "Архив · 18+");
    const select = el("select");
    select.setAttribute("aria-label", "Источник записи");
    select.append(new Option("Все истории", ""));
    for (const [source, chapter] of Object.entries(chapters)) select.append(new Option(chapter.label, source));
    const tabs = el("div", "dusk-tabs"), list = el("div", "dusk-list");
    tabs.append(select);
    const showIndex = () => {
      body.querySelector("video")?.pause();
      list.replaceChildren();
      for (const story of stories.values()) {
        if (select.value && select.value !== story.source) continue;
        const card = action("", () => {
          if (!H.enabled()) return;
          const back = action("К списку", () => { showIndex(); list.children[index].focus(); });
          const index = Array.from(list.children).indexOf(card);
          const reading = el("article", "fl-prose");
          reading.append(el("h3", "fl-title", story.title));
          tale(reading, story, null, null, true);
          body.replaceChildren(reading, back);
          back.focus({ preventScroll: true });
          body.scrollTop = 0;
        }, "dusk-card");
        card.append(el("small", "dusk-kicker", chapters[story.source].label), el("strong", "", story.title));
        list.append(card);
      }
      body.replaceChildren(tabs, el("p", "dusk-caption", "Здесь можно перечитать все истории. Награды выдаются только во время игры."), list);
    };
    select.addEventListener("change", showIndex);
    showIndex();
  });

  // Personal invitations rotate by companion, but share one visit per season.
  H.companion = function (id) {
    const pair = F.partner(id);
    if (!pair || !setup.campNpcs.isGenerated(pair.npc)) return null;
    return pair.npc.gender === "male" && pair.person.gender === "male" ? pair : null;
  };
  const invites = ["Просить его купить твой рот на вечер", "Отдать ему плащ вождя и лечь под него", "Стать его шлюхой с бубенцами"];
  H.invitation = function (id) {
    const h = ledger();
    return h.lastVisit !== turn() && invites[(h.visits[id] || 0) % invites.length];
  };
  H.invite = function (id, { npc, person }) {
    const h = ledger(), count = h.visits[id] || 0;
    const story = chapters.companion.stories[count % chapters.companion.stories.length];
    const before = Number(person.trust ?? npc.trust ?? 0);
    const after = setup.npcInteractions.applyBondDelta(id, npc, person, "trust", 5);
    h.lastVisit = turn();
    h.lastGuest = { id, story: story.id, gain: after - before };
    h.visits[id] = count + 1;
    h.seen[story.id] = true;
  };
  H.reply = function (body, id, name) {
    const h = ledger(), r = h.lastGuest;
    if (h.lastVisit === turn() && r?.id === id && stories.has(r.story)) {
      tale(body, stories.get(r.story), name, "Доверие +" + r.gain);
    }
  };

  // These are distinct contracts with different economic consequences, not a
  // choice of how to view an event. They live with the other diplomatic actions.
  const terms = [
    { label: "Отсосать пастуху за выпас", reward: "Товары +5", apply() { vars().goods = Number(vars().goods || 0) + 5; } },
    { label: "Лечь под вождя ради мира", reward: "Мир на 5 ходов", apply(id) { setup.tribes.setPeaceOath(id, 5); } },
    { label: "Пройти за служанку, ублажив стражников", reward: "Проникновение +3", apply(id) { setup.raidV1.setTribeOffenseInfiltration(id, 3); } }
  ];
  H.tributeTerms = i => [{ relief: 4, relations: 4 }, { relief: 6, relations: 6 }, { relief: 3, relations: 8 }][i] || { relief: 4, relations: 4 };
  function negotiable(id) {
    return H.enabled() && !!id && !vars().defeatedTribes?.[id] && setup.map.getTribeInteractionAccess(id).canDirectInteract;
  }
  Macro.add("hearthTerms", {
    handler() {
      const [id, only] = this.args;
      if (!negotiable(id) || ledger().diplomacy[id] === turn()) return;
      const passage = State.passage, season = turn();
      terms.forEach((term, index) => {
        if (only != null && index !== only) return;
        const button = action(term.label + " · " + term.reward, () => {
          if (State.passage !== passage || season !== turn() || !negotiable(id)) return;
          const h = ledger(), tribe = setup.tribes.getById(id);
          if (!tribe || h.diplomacy[id] === turn()) return;
          const story = chapters.treaty.stories[index];
          h.diplomacy[id] = turn();
          h.seen[story.id] = true;
          term.apply(id);
          const { before, after } = setup.tribes.applyRelationDelta(tribe, 3);
          setup.tribes.upsert(id, tribe);
          (h.contracts ??= {})[id] = { index, gain: after - before };
          h.treaty = { id, turn: turn() };
          Engine.play("Hearth_Treaty");
        }, "macro-button");
        button.dataset.flTerm = index;
        button.title = "Один договор с племенем за ход. " + term.reward + ", отношения +3 до поправок.";
        this.output.append(button);
      });
    }
  });
  Macro.add("hearthTreaty", {
    handler() {
      const h = ledger(), id = h.treaty?.id, contract = h.contracts?.[id];
      const box = el("div", "hub-textbox"), buttons = el("div", "hub-buttons");
      if (H.enabled() && h.treaty?.turn === turn() && contract && terms[contract.index]) {
        const story = chapters.treaty.stories[contract.index];
        const result = terms[contract.index].reward + " · Отношения +" + contract.gain;
        tale(box, story, setup.tribes.getById(id)?.name, result);
      } else box.append(el("p", "", "Переговоры окончены."));
      buttons.append(action("Вернуться к переговорам", () => {
        delete ledger().treaty;
        Engine.play("Tribe_Info");
      }, "macro-button"));
      this.output.append(box, buttons);
    }
  });
};
