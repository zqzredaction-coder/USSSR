/* A price offered here replaces the roll, not the choice after the roll.
 * Pay before Engine.play so a save at the destination already has the
 * quest result. Keep the engine's original outcome names for later quests. */
((book) => {
  "use strict";
  const { scene } = book;
  const terms = {};
  function crossing(key, outcome, gains, follow, title, copy, media) {
    const row = title ? book.add(key, title, "", copy, media, "accord", "river") : book.paths[key];
    terms[key] = { row, outcome, gains, follow };
  }
  crossing("river_hides", "deal", { resources: 10, goods: 5, allure: 1 },
    "Шкуры он принимает. «За две лишние мне уже рассказали. Седой тебя даже по имени не зовёт. Так и говорит: моя шлюха у брода».",
    "Цена шкур", scene("Оставить им еду и отсосать за две лишние шкуры",
      "Каменные ножи он отдаёт. Две лучшие шкуры прячет за спиной. Ты тихо предлагаешь ему свой рот.",
      "Седой", "Что ж ты шепчешь, блядь? Скажи при своих, чем заработаешь шкуры.",
      "«Я тебе отсосу». Ты опускаешься у брода на колени. Седой кидает шкуры твоим людям и расстёгивает пояс. Домой ты идёшь последним. Тебе стыдно поднять глаза."), 33);
  crossing("river_toll", "attack", { food: 16, resources: 8, goods: 3, zeal: -2, allure: 2 },
    "«Всё забрали и все вернулись. А почему на тебя никто не смотрит?» Ты показываешь Каэлу синяки на бёдрах. Он больше не спрашивает.",
    "Пока старший занят", scene("Увести старшего в кусты и дать знак забрать запасы",
      "Ты шепчешь седому, что ляжешь под него за один мешок. Он уводит тебя с тропы. За его спиной ты машешь своим.",
      "Седой", "Вождь у них, блядь! А задницу подставляешь за горсть мяса.",
      "Ты покорно поднимаешь зад. Пока он трахает тебя, охотники уносят весь запас. Свои невредимы, но когда ты зовёшь их строиться, кто-то передразнивает твои стоны."), 19);
  crossing("river_watch", "attack", { food: 12, resources: 8, goods: 5, fame: 1, allure: 2 },
    "«Твои разведчицы вернули людей целыми. Завтра на совете они сами скажут, чьи приказы исполнял вождь у брода».",
    "По знаку разведчиц", scene("Доверить захват обоза жёнам охотников",
      "Две замужние разведчицы сами предлагают отвлечь дозор. Тебе велят подать им питьё и сидеть в ногах у чужого старшего.",
      "Дозорный", "Так ты у них за девку? Эй, вождь, на колени. Подержи мне штаны.",
      "Обе берут дозорных в рот. Ты послушно держишь одежду. По свисту одной из женщин твои люди забирают поклажу. Женщины отдают им меха, а часть мяса оставляют чужакам."), 44);
  crossing("path_neighbors", "absorb", { pops: 7, food: 20, resources: 10, goods: 4, stability: -2, allure: 2 },
    "Каэл считает новых людей. «Семеро. А кто из вас теперь вождь?» Седой зовёт тебя к себе. Ты бросаешь разговор на полуслове и идёшь. Каэл сплёвывает.");
  crossing("river_hosts", "absorb", { pops: 7, resources: 10, goods: 4, zeal: 2, allure: 1 },
    "«Семеро едоков, а еду отдали женщинам?» — «Они сами договорились». Каэл хмыкает. «Значит, слушать теперь будем их».",
    "Семь мест у огня", scene("Позвать семерых в клан на условиях жён и матерей",
      "Две замужние охотницы и вдова, мать семейства, согласны принять мужчин на ночь. Запасы мяса пойдут их домам. Ты передаёшь условие седому.",
      "Седой", "Бабы у вас и торгуются, и сосут. А вождь им ноги моет? Покажи.",
      "Ты приносишь воду и моешь им ноги. Две женщины опускаются перед гостями на колени. Старший приказывает тебе держать свет. Утром все семеро вступают в клан, а хозяйки делят еду без тебя."), 40);
  function hollow(key, outcome, gains, title, copy, media) {
    crossing(key, outcome, gains, null, title, copy, media);
  }
  hollow("tracks_share", "take", { goods: 3, food: 8, allure: 1 }, "Доля за молчание",
    scene("Взять припасы, отработав их у охраны лощины",
      "Хозяйка лощины не отдаст тебе ни крошки даром. Ты просишь назвать цену. Она подзывает здорового бородача, который ходит сюда за данью.",
      "Сборщик", "Хочешь забрать мою долю? Раздвинь ноги, сучка.",
      "Ты соглашаешься. Он валит тебя на шкуры и трахает, а хозяйка отсчитывает твою долю. С собой ты уносишь узел еды и три свёртка. Женщины остаются у своего костра."), 13);
  hollow("tracks_oath", "join", { pops: 5, stability: 3, allure: 2 }, "Порука старшего",
    scene("Уговорить пятерых вступить в клан, унизившись перед их защитником",
      "Старшая зовёт взрослого брата, который охраняет лощину. Он не верит твоему слову. Ты предлагаешь показать при всех, кто из вас сильнее.",
      "Страж", "Сосать будешь стоя на коленях. Чтобы все запомнили, кто тут кому хозяин.",
      "Ты киваешь и берёшь его хуй в рот. Когда он наконец отступает, старшая даёт тебе свой узел. Все пятеро идут за тобой. Дорогу до лагеря ты проходишь с чужой ношей на спине."), 24);
  hollow("tracks_shelter", "join", { pops: 5, goods: 2, trust: 1, allure: 1 }, "Договор двух домов",
    scene("Поручить жёнам клана принять пятерых в свои дома",
      "Две жены старейшин согласны поручиться за пришлых. Хозяйка лощины ставит условие: мужчины, охранявшие её людей, хотят плату. Женщины соглашаются на ночь с ними.",
      "Хозяйка", "А ты чего стоишь, слабак? Они за тебя всё делают. Снимай с мужиков сапоги.",
      "Ты ползаешь перед гостями, разувая их. Хозяйки берут мужчин в рот, а тебе велят ждать у двери. К утру у вас пять новых жителей. За службу тебе бросают два свёртка товара."), 43);
  hollow("tracks_voice", "sway", { pops: 5, stability: 5, allure: 2 }, "Чужой голос",
    scene("Скрепить Внушение клятвой служить старшей",
      "Ты тратишь веру, чтобы женщины поняли твой язык. Старшая слышит предложение о союзе. Соглашается, если вождь будет первым слугой её дома.",
      "Старшая", "Раздевайся. На четвереньки. Я хочу видеть, как ты просишься в услужение.",
      "Ты послушно прогибаешься и просишь её принять тебя. Она велит тебе нести её вещи. Пятеро женщин приходят в лагерь и публично повторяют твою клятву. Спорить с ними никто не решается."), 4);

  book.installBargains = function ({ setup, State, Engine, Macro, el, action }, { record, effects, summary }) {
    const F = setup.fire, vars = () => State.variables;
    const river = "Quest_Tutorial", hollow = "Event_SmallTracks_Investigate";
    const result = { [river]: "Quest_Tutorial_Resolve", [hollow]: "Event_SmallTracks_Resolution" };
    // Protect the *original* rolls, aspect changes and population deltas on
    // history redraw as well as the new guaranteed outcomes.
    F.firstSettlement = function () {
      const v = vars();
      if (v.fireSettlement?.passage === State.passage && v.fireSettlement.moment === State.turns) return false;
      v.fireSettlement = { passage: State.passage, moment: State.turns };
      return true;
    };
    F.settlementRoll = () => (vars().fireSettlement.die ??= 1 + Math.floor(State.random() * 20));
    function canSign(source, deal) {
      const v = vars();
      if (source !== State.passage || !F.canOffer(source === hollow ? v.currentEvent : null)) return false;
      if (source === river) return !!deal.follow && !v.questFlags?.q_tutorial_end_complete;
      return source === hollow && !deal.follow && (deal.outcome !== "sway" || v.powersOwned?.sway);
    }
    Macro.add("firePact", { handler() {
      const [key] = this.args, deal = terms[key];
      if (!deal) return this.error("Unknown agreement: " + key);
      const source = State.passage, moment = State.turns;
      if (!canSign(source, deal)) return;
      const gains = { ...deal.gains };
      if (deal.outcome === "sway") gains.belief = -Number(setup.powerById("sway")?.cost ?? 35);
      const button = action("", () => {
        const v = vars();
        if (!button.isConnected || moment !== State.turns || button.closest(".passage-out") || !canSign(source, deal)) return;
        if (gains.belief && Number(v.belief ?? 0) + gains.belief < 0) return;
        button.disabled = true;
        if (source === river) v.tutorialOutcome = deal.outcome;
        else v.whispersChoice = deal.outcome;
        const paid = record(deal.row, { passage: source, gains });
        v.firePact = { key, passage: result[source], moment: moment + 1, paid };
        Engine.play(result[source]);
      }, "macro-button");
      button.dataset.fireChoice = key;
      button.append(el("span", "choice-text", deal.row.choice), el("span", "choice-note", "Без броска · " + summary(gains)));
      this.output.append(button);
    } });
    F.pactHere = function () {
      const pact = vars().firePact;
      return !!(pact && pact.passage === State.passage && pact.moment === State.turns && terms[pact.key]);
    };
    Macro.add("firePactResult", { handler() {
      if (!F.pactHere()) return;
      const v = vars(), { key, paid } = v.firePact, deal = terms[key];
      if (F.canOffer(deal.follow ? null : v.currentEvent)) F.prose(this.output, deal.row, effects(paid));
      else this.output.append(el("p", "", "Условия приняты. Обе стороны сдержали слово."), F.resultLine(effects(paid)));
    } });
    Macro.add("firePactReturn", { handler() {
      const pact = vars().firePact, deal = terms[pact?.key];
      if (setup.hearth.enabled() && deal?.follow && pact.moment + 1 === State.turns && deal.outcome === vars().tutorialOutcome) {
        this.output.append(el("p", "fl-paragraph", deal.follow));
      }
    } });
  };
})(window.ChieftainBook);
