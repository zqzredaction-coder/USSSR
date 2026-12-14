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
  crossing("river_weavers", "deal", { resources: 6, goods: 7, fame: 1, allure: 1 },
    "«Семь свёртков? Да ты у меня торговаться научился!» Старшая ткачиха ставит на тебя корзину. «Торговаться мы умеем. А он у нас носит». Ты молча тащишь её добро в шатёр.",
    "Плата за готовую работу", scene("Поручить торг жёнам ткачей и прислуживать их гостям",
      "Жёны ткачей хотят взять готовые пояса и сумки вместо сырой кожи. Двое речников согласны отдать весь товар за ночь с ними. Женщины согласны тоже. Ты просишь не забыть про долю вождя.",
      "Старшая ткачиха", "Про тебя-то? Мужики, у нас ещё одна блядь пришла. Разденься, вождь. Сними с гостей сапоги. А теперь отсоси у первого, пока я со вторым.",
      "Ты послушно ползёшь к речнику. Пока ты сосёшь, женщины выторговывают седьмой свёрток. Все семь тебе взваливают на спину. Седой оставляет себе еду и часть кожи. Вы расходитесь с миром."), 45);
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
      "Ты зовёшь хозяек трёх домов. Две замужние охотницы и вдова берутся накормить семерых и охотно разделят с ними постель. Взамен всё мясо заберут себе. Ты робко просишь хоть кусок в общий котёл.",
      "Седой", "Заткнись, слабак. Бабы у вас и торгуются, и сосут. А ты у них кем? Поломойкой? Ну так на колени, вымой нам ноги.",
      "Ты таскаешь воду. Пока женщины ублажают гостей ртом, ты на коленях моешь каждому ноги и вытираешь своей рубахой. А после сам просишь хозяек принять и тебя.\n\nСемеро несут шкуры и поклажу прямо к вашим шатрам. Вдова делит мясо. «Захочешь ещё с кем-нибудь сговориться, вождь, зови нас. И не забудь ведро»."), 40);
  function hollow(key, outcome, gains, title, copy, media) {
    crossing(key, outcome, gains, null, title, copy, media);
  }
  hollow("tracks_share", "take", { goods: 3, food: 8, allure: 1 }, "Чужая доля",
    scene("Вернуть кольца и лечь под сборщика за его долю",
      "Ты ссыпаешь кольца в ладонь старшей. «С собой никого не забираю. Можно мне хоть мяса на дорогу?» Она показывает на бородача. «У него спроси. И тюки мои заодно выпроси». Ты подходишь к сборщику и низко кланяешься.",
      "Сборщик", "Раз ты за них просишь, с тебя и возьму. Жопу раздвинь, блядина. Хорошо дашь, оставлю тебе ещё три свёртка.",
      "«Как скажешь, хозяин». Ты нагибаешься над тюками. Пока бородач тебя трахает, женщины уносят вещи к своему огню. Тебе он бросает восемь порций мяса и три свёртка. Ты благодаришь его за каждый. В лагерь возвращаешься один."), 13);
  hollow("tracks_oath", "join", { pops: 5, stability: 3, allure: 2 }, "Пять колец",
    scene("Уговорить пятерых вступить в клан, отсосав их защитнику",
      "Ты просишь брата старшей пропустить вас. Он нанизывает пять колец на шнурок и застёгивает его у тебя на шее. «Уйдут к тебе — будешь ими помыкать?» Ты мотаешь головой. «Они мной будут. Клянусь». Он расстёгивает штаны.",
      "Страж", "Вот и покажи им, какой у них теперь вождь. На колени, шлюха. Чтобы, пока сосёшь, все пять колец у меня по яйцам стучали.",
      "Ты смиренно сосёшь его хуй. За спиной старшая считает стук. На пятом кольце она объявляет, что со всеми своими вступает в твой клан. Брат отсылает сборщика. На обратном пути ты несёшь все пять тюков. Снять с шеи кольца тебе не разрешают."), 24);
  hollow("tracks_shelter", "join", { pops: 5, goods: 2, trust: 1, allure: 1 }, "Договор двух домов",
    scene("Позвать жён старейшин выкупить пятерых у сторожей",
      "Жёны двух старейшин делят кольца. «Три к нам, две к вам». Брат старшей спрашивает, с кого теперь брать за охрану. Обе женщины смеются. «С нас и берите». Каждая выбирает себе сторожа. Ты тоже тянешь руку за кольцом.",
      "Хозяйка", "А ты куда, слабак? Мы с мужиками за тебя ебаться будем, а ты хоть сапоги им сними. И держи, пока не позовём.",
      "Ты разуваешь их на коленях. Хозяйки принимаются сосать, а ты сидишь рядом с охапкой грязных сапог. К утру у пяти женщин два новых дома. За то, что ты никому не дал им помешать, хозяйки оставляют тебе два свёртка товара."), 43);
  hollow("tracks_voice", "sway", { pops: 5, stability: 5, allure: 2 }, "Слуга пяти хозяек",
    scene("Успокоить пятерых Внушением и отдаться в услужение старшей",
      "Внушение гасит страх. Старшая спокойно выслушивает тебя. «В твоём лагере последнее слово за вождём?» Ты киваешь. «Тогда вождь будет слушаться меня». Ты соглашаешься и почтительно кладёшь кольца ей под ноги.",
      "Старшая", "Одежду тоже сюда. На четвереньки, сука. Хочу видеть, как ты просишься ко мне в услужение.",
      "Ты выгибаешь спину и при всех умоляешь её взять тебя. Она шлёпает тебя по заднице. «Беру. Веди домой». Все пятеро идут за тобой. У ворот каждый слышит, как ты зовёшь её хозяйкой. К вечеру они уже сами делят работу в лагере."), 4);

  book.add("path_machi_houses", "Чаша за каждый приезд", "",
    scene("Доверить выкуп жёнам клана и стать слугой гостей Мачи",
      "Старшая из наших вдов достаёт из корзины пояса. «У нас в гостях и накормят, и отсосут. Отпусти обоих разведчиков. А за каждый приезд в наши шатры привози фляжку сока». Хозяин пещеры указывает на тебя. «А этот на что?» Вдова протягивает тебе ведро.",
      "Хозяин пещеры", "Ах ты ж блядь, и тут под бабами ходишь! Сначала вымой мне ноги. Потом иди под стол. Посмотрим, стоят ли ваши шлюхи моего сока.",
      "Ты моешь ему ноги, целуешь каждый палец и лезешь под стол. Пока ты сосёшь, хозяйки отдают пояса и забирают обоих разведчиков. Мужики Мачи уже делят, кто к какой жене пойдёт. Вдова велит тебе запомнить срок. Через пятнадцать ходов ты сам встретишь гостей у шатра. С ведром."), 34, "accord", "cave");
  book.add("path_small_camp", "Трое за твоим столом", "",
    scene("Принять троих в клан, став их общей шлюхой",
      "Трое взрослых охотников хотят уйти со стоянки. Их старший возражает. «Знаем мы таких вождей. Вы нас возьмёте, а есть опять будем последними». Ты просишь позволить тебе подать им первую миску. И обещаешь им ещё кое-что на ночь.",
      "Охотник", "Это ты сейчас в наши бабы попросился? Тогда задницу кверху, вождь. Мы все трое тебя попробуем, пока мясо варится.",
      "Ты раздеваешься у котла и становишься на четвереньки. Они трахают тебя по очереди. Старший велит хвалить каждого вслух, и ты стараешься. Когда мясо поспевает, все трое переносят свои вещи к твоему огню. Ты разливаешь похлёбку. Тебе достаётся то, что осталось на дне."), 10, "bond", "river");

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
    // The die alone isn't enough: some branches consume a power or change
    // the very stat being tested. Re-reading the result must not change it.
    F.settlementStat = function (key) {
      const stats = vars().fireSettlement.stats ??= {};
      return stats[key] ??= setup.player.getStatForCheck(key);
    };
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
        if (button.disabled || !button.isConnected || moment !== State.turns || button.closest(".passage-out") || !canSign(source, deal)) return;
        if (gains.belief && Number(v.belief ?? 0) + gains.belief < 0) return;
        button.disabled = true;
        if (source === river) {
          v.tutorialOutcome = deal.outcome;
          // The later expeditions remember who spoke for the seven even
          // after the hollow has replaced the current pact and its receipt.
          v.fireRiver = key;
        } else v.whispersChoice = deal.outcome;
        const paid = record(deal.row, { passage: source, gains });
        v.firePact = { key, passage: result[source], moment: moment + 1, paid };
        Engine.play(result[source]);
      }, "macro-button");
      button.dataset.fireChoice = key;
      button.append(el("span", "choice-text", deal.row.choice), el("span", "choice-note", "Без броска · " + summary(gains)));
      this.output.append(button);
    } });
    // The price of a welcome depends on who vouched for the seven at
    // the ford. Both prices are quoted before committing the expedition.
    F.openingReply = key => F.canOffer() && !!vars().firelight?.history?.some(r => r.key === key && r.side === "intimate");
    F.riverPromise = key => F.canOffer() && (vars().fireRiver || vars().firePact?.key) === key;
    const machi = {
      source: "Quest_q_kael_cave_tribe_01", result: "Quest_q_kael_cave_tribe_bargain",
      available: () => !vars().questFlags?.q_kael_cave_tribe_resolutionApplied,
      settle(tribute) {
        vars().kaelCaveTribeApproach = "peace";
        setup.tribes.resolveMachiCaveOutcome({ mode: tribute ? "compensation" : "take_men", popGain: 2,
          sapQty: tribute ? 0 : 1, tributeQty: tribute ? 1 : 0, unlockTribe: true, relations: tribute ? 10 : 18 });
      }
    };
    const camp = {
      source: "Quest_Dynamic_SmallTribe", result: "Quest_Dynamic_SmallTribe_Bargain",
      available: () => setup.dynamicQuests.isQuestAtCamp(setup.dynamicQuests.getActiveSmallTribeQuest()),
      settle() {
        setup.dynamicQuests.finishShareKnowledgeQuest(setup.dynamicQuests.getActiveSmallTribeQuest(), "complete");
      }
    };
    const expeditions = {
      path_machi: { quest: machi, note: "Оба разведчика вернутся · Сок Мачи +1 сейчас · Контакт с Мачи" },
      path_machi_houses: { quest: machi, tribute: true, note: "Оба разведчика вернутся · Сок Мачи +1 каждые 15 ходов",
        price: () => ({ goods: F.riverPromise("river_hosts") ? -2 : -4 }) },
      path_small: { quest: camp, note: "Обмен сведениями · Без боя и проверки обаяния" },
      path_small_camp: { quest: camp, note: "Принять без проверки",
        price: () => ({ pops: 3, food: F.riverPromise("path_neighbors") ? -6 : -12 }) }
    };
    Macro.add("fireTreaty", { handler() {
      const key = this.args[0], { quest, note, price, tribute } = expeditions[key], row = book.paths[key];
      const moment = State.turns, terms = price?.() || {};
      const ready = () => F.canOffer() && State.passage === quest.source && State.turns === moment && quest.available();
      if (!ready()) return;
      const affordable = () => Object.entries(terms).every(([stat, n]) => n >= 0 || Number(vars()[stat] || 0) >= -n);
      const button = action("", () => {
        if (!button.isConnected || button.disabled || !ready() || !affordable()) return;
        button.disabled = true;
        quest.settle(tribute);
        const paid = record(row, { passage: quest.source, gains: { ...terms, allure: 2 } });
        vars().fireTreaty = { key, moment: moment + 1, paid };
        Engine.play(quest.result);
      }, "macro-button");
      button.dataset.fireChoice = key;
      button.disabled = !affordable();
      button.append(el("span", "choice-text", row.choice),
        el("span", "choice-note", [note, summary(terms)].filter(Boolean).join(" · ")));
      this.output.append(button);
    } });
    Macro.add("fireTreatyResult", { handler() {
      const saved = vars().fireTreaty;
      const key = saved?.moment === State.turns ? saved.key : this.args[0];
      if (expeditions[key]?.quest.result !== State.passage) return;
      const paid = saved?.moment === State.turns ? saved.paid : vars().firelight?.scenes?.[key];
      if (F.canOffer()) {
        const lines = el("div", "fl-prose");
        F.prose(lines, book.paths[key], paid?.key === key ? effects(paid) : "");
        this.output.append(lines);
      } else this.output.append(el("p", "", "Ты исполнил свою часть договора. Новые знакомые держат слово."));
    } });
    F.pactHere = function () {
      const pact = vars().firePact;
      return !!(pact && pact.passage === State.passage && pact.moment === State.turns && terms[pact.key]);
    };
    Macro.add("firePactResult", { handler() {
      if (!F.pactHere()) return;
      const v = vars(), { key, paid } = v.firePact, deal = terms[key];
      if (F.canOffer(deal.follow ? null : v.currentEvent)) {
        const lines = el("div", "fl-prose");
        F.prose(lines, deal.row, effects(paid));
        this.output.append(lines);
      } else this.output.append(el("p", "", "Условия приняты. Обе стороны сдержали слово."), F.resultLine(effects(paid)));
    } });
    Macro.add("firePactReturn", { handler() {
      const pact = vars().firePact, deal = terms[pact?.key];
      if (setup.hearth.enabled() && deal?.follow && pact.moment + 1 === State.turns && deal.outcome === vars().tutorialOutcome) {
        this.output.append(el("p", "fl-paragraph", deal.follow));
      }
    } });
  };
})(window.ChieftainBook);
