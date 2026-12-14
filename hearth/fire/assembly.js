/* A federation vote is made inside SugarCube's dialog, without a passage
 * transition. Use its own confirmation, progress, exclusion and close logic.
 * Keep the receipt on the actual result, not on the temporary dialog DOM. */
((book) => {
  "use strict";
  const { scene, add } = book;
  // The reform ID is part of the saved answer. A later law must not change
  // the scene attached to an earlier vote in the journal.
  const reforms = {};
  function reform(id, title, story, media) {
    reforms[id] = add("council_reform_" + id, title, "", story, media, "accord", "stone");
  }
  reform("sharedProvisions", "Ключ от общего амбара",
    scene("Открыть общие запасы, отсосав у старшего кладовщика",
      "Послы согласны делиться едой. Только кладовщик запер амбар и уселся на засов. Ты просишь его пустить к припасам и чужих людей.",
      "Кладовщик", "Я-то им дам. А ты мне что дашь? Чего молчишь, вождь? Рот занят?",
      "Ты встаёшь на колени и берёшь его хуй в рот. Он отодвигает засов, не отпуская тебя. Утром из общего амбара выдают мясо каждому дому. Кладовщик при всех называет тебя своей кормилицей."), 33);
  reform("sharedEyes", "Карта под рубахой",
    scene("Добиться обмена сведениями, раздевшись перед следопытами",
      "Соседи не верят, что ты показал им все свои угодья. Старший следопыт намекает, что ты припрятал вторую карту за пазухой.",
      "Следопыт", "Рубаху скидывай, хитрая ты сука. А теперь и штаны. Я ещё не всё проверил.",
      "Ты покорно раздеваешься и крутишься перед ним голышом. «Вот и весь мой секрет». Следопыт шлёпает тебя по заду и разворачивает свою карту. Один за другим послы отмечают на ней тропы и стоянки. Теперь вестей хватает всем."), 1);
  reform("sharedWarbands", "Залог за помощь",
    scene("Связать дружины клятвой, обслужив их старших",
      "Каждый старший боится, что первым придёт на помощь и останется один. Ты предлагаешь каждому по очереди взять с тебя залог.",
      "Старший", "Слово ты даёшь всем подряд. Ну так и отсоси у всех подряд. В очередь, мужики!",
      "Ты послушно ползёшь вдоль лавки. Каждый, кому ты отсосал, вслух обещает прислать своих людей на общий зов. Последний сам ведёт тебя обратно к послам, как собачку, за пояс."), 42);
  reform("headOfFederation", "За право вести союз",
    scene("Получить старшинство, уступив послу своё ложе",
      "Ты просишь передать тебе власть над дружинами. Посол самого сильного племени отводит тебя за полог. «А мне что останется?» Ты предлагаешь ему власть над собой.",
      "Посол", "Днём ты у нас главный, а ночью на четвереньках у меня в ногах. Ну-ка, покажи, как будешь ждать хозяина.",
      "Ты проворно задираешь рубаху. Он трахает тебя на твоём же ложе, а потом при всех уступает тебе первое место в совете. Садиться больно. Ты всё равно благодаришь его дважды."), 19);
  reform("tribalIntermingling", "Место в чужом доме",
    scene("Выпросить право жить у соседей, став слугой первого дома",
      "Старейшины не хотят селить у себя чужаков. Ты просишь дать приют хотя бы тебе и соглашаешься на любую работу.",
      "Хозяин", "Твои в гостях тоже такие сговорчивые? Сними с меня сапоги. А теперь полезай мордой мне под подол.",
      "Ты разуваешь его и смиренно сосёшь, пока он зовёт других хозяев. «Такого жильца я бы оставил». Ты на коленях просишь открыть двери и остальным. Хозяева соглашаются. Теперь семьи могут переселяться из племени в племя."), 31);
  reform("oneChieftain", "Чей голос услышат боги",
    scene("Стать голосом всех племён на коленях у жреца",
      "Жрецы спорят, кто будет молиться от лица союза. Ты тянешь руку. Старший смеётся и спрашивает, умеешь ли ты хотя бы открыть рот по его слову.",
      "Жрец", "А ну покажи, шлюха. Перед всеми будешь говорить за нас, а наедине будешь сосать у меня.",
      "Ты киваешь. За алтарём он суёт тебе хуй в рот. Ты послушно сосёшь и ждёшь разрешения встать. Вернувшись к огню, жрец велит всем повторять слова за тобой. Теперь молитвы всех племён идут к твоему очагу."), 35);
  reform("greatBinding", "Клятва, которую не снять",
    scene("Скрепить вечный союз, отдав себя в услужение послам",
      "У послов на столе семь узлов. За каждый они хотят поручителя, который ответит за ссоры племён. Ты просишь разрешить тебе поручиться за всех.",
      "Посол", "Тогда, когда бы мы ни пришли, вождь встречает нас голой задницей. И даже слова поперёк не скажет.",
      "Ты сам снимаешь штаны. Послы по очереди трахают тебя и затягивают узлы. Последний ты затягиваешь зубами у ног старшего. Даже если завтра вы поссоритесь, клятву с племён уже не снимут."), 10);
  const votes = {
    disband: add("council_disband", "Последний долг союза", "",
      scene("Распустить союз, отдавшись послам в счёт обиды",
        "Ты возвращаешь послам знаки союза. Каждый требует плату за нарушенную клятву. На коленях ты просишь взять с тебя, а не с племени.",
        "Первый посол", "Подстилка ты, а не вождь. С нас клятву снимешь, с себя штаны. Согласен?",
        "Ты киваешь и сам подставляешь зад. Послы трахают тебя по очереди и бросают к твоим ногам обрывки общей клятвы. Они всё ещё злы, но на прощание соглашаются оставить тебе дорогу на торг."), 14, "peace"),
    rename: add("council_rename", "Имя у всех на устах", "",
      scene("Утвердить новое имя, пройдя перед советом голышом",
        "Свои громко повторяют новое имя союза, чужие нарочно путают слова. Ты просишь старшего глашатая добиться, чтобы все кричали в лад.",
        "Глашатай", "Раздевайся, вождь. Будешь под каждое слово задом вилять. Уж на тебя-то они все смотреть станут.",
        "Ты послушно идёшь вдоль скамей. Сбился с шага — начинаешь сначала. К концу третьего круга все выкрикивают новое имя в один голос. Одеться тебе разрешают только у выхода."), 6, "bond")
  };
  const method = (kind, id) => kind === "reform" ? reforms[id] : votes[kind];
  const gains = { reform: 3, disband: 5, rename: 2 };
  book.installAssembly = function ({ setup, Macro, State, Engine, el, action }, { receipt, record, effects, commit }) {
    const F = setup.fire, fed = setup.federation, ui = setup.federationUI;
    const vars = () => State.variables;
    const allowed = row => row && F.canOffer() && !receipt(row) && fed.hasFederation();
    function prose(result) {
      const paid = result?.fireVote, row = book.paths[paid?.key];
      if (!result?.ok || !paid || !row || !F.canOffer()) return;
      const body = el("div", "fl-vote-story fl-prose");
      F.prose(body, row, effects(paid));
      return body;
    }
    Macro.add("fireVoteResult", { handler() {
      const body = prose(this.args[0]);
      if (body) this.output.append(body);
    } });
    // The native handlers have already applied all ordinary reactions. Change
    // only the negotiated difference and keep the displayed final values in
    // sync with the tribes, including the +100 ceiling.
    F.vote = function (kind, result) {
      const row = method(kind, result?.reformId);
      if (!row || !result?.ok || result.fireVote || !F.canOffer() || receipt(row)) return;
      const amount = gains[kind];
      let detail;
      if (kind === "rename") {
        const { before, after } = fed.adjustCohesion(amount);
        detail = "Сплочённость союза +" + (after - before);
      } else {
        const changes = [];
        for (const reaction of result.reactions) {
          const tribe = setup.tribes.getById(reaction.tribeId);
          if (!tribe) continue;
          const extra = Math.min(amount, 100 - reaction.relationsAfter);
          reaction.relationsAfter += extra;
          reaction.relationDelta = reaction.relationsAfter - reaction.relationsBefore;
          setup.tribes.upsert(tribe.id, { relations: reaction.relationsAfter });
          changes.push(reaction.tribeName + " +" + extra);
        }
        detail = changes.length ? "К реакции племён: " + changes.join(", ") : "Союз распущен";
      }
      result.fireVote = record(row, { passage: State.passage, detail, gains: { allure: 2 } });
      commit();
    };
    function rename(dialog) {
      const input = dialog.querySelector("#federation-rename-input");
      if (!input) return;
      const name = fed.cleanNameBase(input.value);
      if (name === fed.getEditableNamePart(fed.ensureState().name)) {
        dialog.querySelector("#federation-rename-error").textContent = "Сначала впиши новое имя союза.";
        input.focus();
        return;
      }
      const result = vars().lastFederationRenameResult = fed.rename(name);
      if (!result.ok) {
        dialog.querySelector("#federation-rename-error").textContent = result.reason;
        input.focus();
        return;
      }
      F.vote("rename", result);
      ui.pendingNav = "Federation";
      const back = action("Вернуться к союзу", ui.close, "macro-button");
      dialog.replaceChildren(el("h2", "reform-dialog-title", result.name), prose(result), back);
      ui.refit();
      back.focus({ preventScroll: true });
    }
    Macro.add("fireVote", { handler() {
      const [kind, id] = this.args, row = method(kind, id);
      if (!allowed(row)) return;
      const passage = State.passage, moment = State.turns;
      const button = action(row.choice, () => {
        if (button.disabled || !button.isConnected || ui.busy || ui.closing || !allowed(row) ||
            State.passage !== passage || State.turns !== moment) return;
        const dialog = button.closest(".reform-dialog-body");
        const v = vars();
        if (kind === "rename") return rename(dialog);
        if (kind === "disband") return ui.confirmDisband(dialog.querySelector("[data-fed-disband]"), true);
        if (v.pendingReform !== id || fed.getReformStatus(id).status !== "available") return;
        if (dialog) return ui.confirmAdoption(dialog.querySelector("[data-fed-adopt]"), true);
        // A save from the pre-dialog tree can still open this full passage.
        if (passage !== "Federation_AdoptReform") return;
        const result = v.lastReformResult = fed.adoptReform(id);
        v.pendingReform = null;
        if (result.ok) {
          ui.runVictoryHook();
          F.vote(kind, result);
        }
        Engine.play(passage);
      }, "macro-button fl-vote");
      button.dataset.fireChoice = row.key;
      const benefit = kind === "rename"
        ? "Сплочённость +" + Math.min(gains.rename, 100 - fed.getEffectiveCohesion())
        : "К реакции племён +" + gains[kind];
      button.append(el("small", "choice-note", `${benefit} · Дурная слава +2`));
      this.output.append(button);
    } });
  };
})(window.ChieftainBook);
