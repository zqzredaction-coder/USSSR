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
  H.offer = function (source) {
    if (!H.enabled()) return null;
    if (visits[source]) F.visit(source);
    const chapter = chapters[source];
    if (!chapter?.gift) return null;
    const h = ledger(), pending = H.pending(source);
    if (pending) return pending;
    if (h.offered[source] === turn()) return null;
    const choices = chapter.stories;
    for (let i = 0; i < choices.length; i++) {
      const index = ((h.next[source] || 0) + i) % choices.length;
      const id = choices[index].id;
      if (h.seen[id]) continue;
      h.offered[source] = turn();
      h.next[source] = (index + 1) % choices.length;
      h.pending.push(id);
      return id;
    }
    return null;
  };
  H.takeGift = function (id, source) {
    const story = stories.get(id);
    if (!H.enabled() || !story || story.source !== source || !chapters[source]?.gift) return null;
    const h = ledger(), index = h.pending.indexOf(id);
    if (index < 0 || h.seen[id]) return null;
    h.pending.splice(index, 1);
    h.seen[id] = true;
    return chapters[source].gift;
  };

  function tale(story, guest, result) {
    const text = story.text.replace(/\{man\}/g, () => guest || "Твой гость")
      .replace(/\{tribe\}/g, () => guest || "Речной клан");
    return F.illustration(story, text, result, story.title);
  }
  Macro.add("hearthStory", {
    handler() {
      if (!H.enabled()) return;
      const [source, index, guest] = this.args;
      const story = chapters[source]?.stories[index];
      if (!story) return this.error("Unknown story: " + source);
      if (!/^(?:Gallery|Replay)/.test(State.passage)) ledger().seen[story.id] = true;
      this.output.append(tale(story, guest));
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
          body.replaceChildren(tale(story), back);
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

  // The Personal tab is already a player action. Use its response area and
  // the actual identity meter instead of opening another prompt over it.
  H.companion = function (id) {
    const pair = F.partner(id);
    if (!pair || !setup.campNpcs.isGenerated(pair.npc)) return null;
    return pair.npc.gender === "male" && pair.person.gender === "male" ? pair : null;
  };
  H.follower = function (root) {
    const V = vars();
    if (V.randomNpcInteractTab !== "personal" || V.randomNpcEnlightenMenu) return;
    const id = V.activePersonId ?? V.personInfoId ?? V.selectedPersonId ?? V.personSelectedId;
    const guest = H.companion(id), body = root.querySelector(".campfollow-response-text");
    if (!guest || !body) return;
    const h = ledger(), { npc, person } = guest;
    if (h.lastVisit !== turn()) {
      const count = h.visits[id] || 0;
      const story = chapters.companion.stories[count % chapters.companion.stories.length];
      const before = Number(person.trust ?? npc.trust ?? 0);
      const after = setup.npcInteractions.applyBondDelta(id, npc, person, "trust", 5);
      h.lastVisit = turn();
      h.lastGuest = { id, story: story.id, gain: after - before };
      h.visits[id] = count + 1;
      h.seen[story.id] = true;
      F.showBond(root, after);
    }
    if (h.lastGuest?.id !== id || !stories.has(h.lastGuest.story)) return;
    const scene = tale(stories.get(h.lastGuest.story), npc.name, "Доверие +" + h.lastGuest.gain);
    if (V.randomNpcInteractOutput?.[id]) body.append(scene);
    else body.prepend(scene);
  };

  // These are distinct contracts with different economic consequences, not a
  // choice of how to view an event. They live with the other diplomatic actions.
  const terms = [
    { label: "Сторговаться за выпас", reward: "Товары +5", apply() { vars().goods = Number(vars().goods || 0) + 5; } },
    { label: "Купить перемирие", reward: "Мир на 5 ходов", apply(id) { setup.tribes.setPeaceOath(id, 5); } },
    { label: "Подкупить стражу", reward: "Проникновение +3", apply(id) { setup.raidV1.setTribeOffenseInfiltration(id, 3); } }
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
          setup.traditions.commitStateToHistory();
          Engine.show();
          // The native tribe sheet is taller than the phone viewport. Keep
          // the reader at the new answer instead of jumping to its header.
          requestAnimationFrame(() => {
            const result = document.querySelector(`#passages .passage:not(.passage-out) [data-fl-scene="${story.id}"]`);
            if (!result) return;
            result.tabIndex = -1;
            result.focus({ preventScroll: true });
            result.scrollIntoView({ block: "center" });
          });
        }, "macro-button");
        button.dataset.flTerm = index;
        button.title = "Один договор с племенем за ход. " + term.reward + ", отношения +3 до поправок.";
        this.output.append(button);
      });
    }
  });
  Macro.add("hearthTreaty", {
    handler() {
      const id = this.args[0];
      if (!negotiable(id)) return;
      const h = ledger(), contract = h.contracts?.[id];
      if (h.diplomacy[id] !== turn() || !contract) return;
      const story = chapters.treaty.stories[contract.index];
      const result = terms[contract.index].reward + " · Отношения +" + contract.gain;
      this.output.append(tale(story, setup.tribes.getById(id)?.name, result));
    }
  });
};
