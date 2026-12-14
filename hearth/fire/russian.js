/* Translate at the display boundary. SugarCube links, conditionals, save
 * data, NPC names and dropdown values are not translation targets. */
"use strict";
window.ChieftainBook.localize = function ({ setup, State }) {
  const ru = this.ru;
  const t = text => Object.hasOwn(ru, text) ? ru[text] : text;
  const key = s => s.trim().replace(/\s+/g, " ");
  const words = /\b(?:Action Points|Power limit|Influence Signs|Blood Signs|Life Signs|Hearth Signs|Power Limit|Preserved Food|Unpreserved Food|Food gain|Camp Followers|Gathering Chief|Contacts|All local tribes|Belief|Trust|Zeal|Stability|Resources|Food|Goods|Energy|Modifiers|Leadership|Charisma|Strength|Endurance|Wisdom|Stewardship|Pops|Population|Effect|Base|Food Upkeep|AP|Turns|Turn|Position|Bonus|Cost|Stat|total|turns|turn|Renown|Relations)\b/g;
  const short = {
    "Influence Signs": "Знаки влияния", "Blood Signs": "Знаки крови", "Life Signs": "Знаки жизни", "Hearth Signs": "Знаки очага",
    "Preserved Food": "Заготовки", "Unpreserved Food": "Свежая еда", "All local tribes": "Все местные племена",
    Turns: "Ходы", turns: "ход.", turn: "ход", Modifiers: "Поправки", Stat: "Навык", Bonus: "Бонус", total: "итого",
    Base: "Основа", Pops: "Жители", Energy: "ОД", Contacts: "Знакомства", Renown: "Слава"
  };
  // Some vanilla subsystems bind by the *original* button label long after
  // the passage renders. Recover this text even for nested, translated spans.
  const source = new WeakMap();
  function original(node) {
    if (!node) return "";
    if (node.nodeType === 3) {
      const last = source.get(node);
      return last && node.data === last.current ? last.original : node.data;
    }
    return Array.from(node.childNodes, original).join("");
  }
  setup.fire.originalLabel = el => original(el).trim();
  const hair = value => value === "Brown" ? "Коричневые" : t(value);
  setup.fire.appearance = function () {
    const V = State.variables;
    return "Волосы — " + hair(V.hair).toLowerCase() + ", глаза — " + t(V.eyes).toLowerCase() + ", кожа — " + t(V.skin).toLowerCase() + ".";
  };
  const season = s => s.replace(/^(Spring|Summer|Autumn|Winter)(?: \((.+)\)| · (.+))?$/, (_, name, weather, subtype) =>
    t(name) + (weather || subtype ? " · " + t(weather || subtype) : ""));
  const reportStat = name => t(cap(name)).toLowerCase();
  function reportLine(s) {
    return s
      .replace(/^The tribe's greatest rise came in (\w+), while the hardest strain fell on (\w+)\.$/, (_, a, b) => `Больше всего прибавилось: ${reportStat(a)}. Сильнее всего уменьшилось: ${reportStat(b)}.`)
      .replace(/^The tribe gathered strength above all in (\w+) this turn\.$/, (_, a) => `Наибольший прирост за ход: ${reportStat(a)}.`)
      .replace(/^The season pressed hardest against your (\w+)\.$/, (_, a) => `Наибольшая потеря за ход: ${reportStat(a)}.`)
      .replace(/^Season: (.*) \| Tile: (.*) Game$/, (_, date, level) => `Сезон: ${season(date)}. Дичь: ${t(level).toLowerCase()}.`)
      .replace(/^Upkeep and other pressures beat your incoming food by (\d+) this turn\.$/, "Еды потрачено на $1 больше, чем добыто.")
      .replace(/^Stability fell by (\d+), which can make later pressure harder to absorb\.$/, "Порядок снизился на $1. Племени будет труднее пережить потрясения.")
      .replace(/^(\w+) took the sharpest hit, but no category demands emergency action\.$/, (_, stat) => `Самые большие потери: ${reportStat(stat)}. Срочных мер не требуется.`)
      .replace(/^Total (-?\d+)$/, "Всего: $1");
  }
  // These counters are integers. Some embedded browsers lack Russian Intl data.
  function plural(n) {
    const last = Math.abs(n) % 100;
    if (last >= 11 && last <= 14) return "many";
    const digit = last % 10;
    return digit === 1 ? "one" : digit >= 2 && digit <= 4 ? "few" : "many";
  }
  const counts = {
    Decisions: { one: "Решение", few: "Решения", many: "Решений" },
    Opportunities: { one: "Возможность", few: "Возможности", many: "Возможностей" }
  };
  const describe = (s, el) => {
    if (Object.hasOwn(counts, s) && el.matches(".event-summary-label")) {
      const n = Number(el.parentNode.querySelector(".event-summary-value")?.textContent);
      if (Number.isInteger(n)) return counts[s][plural(n)];
    }
    if (s === "Game" && el.closest(".system-settings-shell,[data-system-category],.system-shell")) return "Игра";
    if (s === "Start" && el.closest(".season-ledger-total-line")) return "В начале";
    if (s === "Brown" && el.closest("#listbox-hair")) return "Коричневые";
    if (s === "Chieftain's Tent" && el.hasAttribute("data-hub-scene-view")) return "Шатёр";
    if (s === "of" && !el.closest(".vessel-creation")) return s;
    // Twine emits the em dash as a separate node in this title. Translate
    // only the status and fixed suffix, never the editable part of the name.
    if (el.matches(".reform-dialog-title") && s === "Adopted") return "принято";
    if (el.matches(".federation-title, .reform-dialog-title, .rd-result-line") && s.endsWith(" Federation") &&
        [State.variables.federation?.name, State.variables.lastFederationDisbandResult?.federationName].includes(s)) {
      return `Союз «${s.slice(0, -11)}»`;
    }
    const exact = t(s);
    if (exact !== s) return exact;
    if (el.matches(".federation-reform-inline-notice")) {
      return s.replace(/^(.+?) adopted\. Reform Progress begins again from 0\.(?: Closed path: (.+)\.)?$/,
        (_, law, blocked) => `Принято: ${t(law)}. Подготовка начинается с нуля.` + (blocked ? ` Путь закрыт: ${t(blocked)}.` : ""));
    }
    if (s.startsWith("Requires 100 Reform Progress.")) return s.replace("Requires 100 Reform Progress. Current Progress: ", "Подготовка реформы: ");
    if (s.endsWith(" reform details")) return "О реформе: " + t(s.slice(0, -15));
    if (el.closest(".trade-v2")) {
      if (el.matches(".trade-v2-badge")) return s.replace(" - Relations ", " · Отношения ");
      if (s.endsWith(" Stock")) return "Запасы: " + s.slice(0, -6);
      if (s.startsWith("Trade with ")) return "Торг: " + s.slice(11);
      if (s.includes("Available: ")) return s.replace("Available: ", "В наличии: ").replace(" - In deal: ", " · в сделке: ");
      if (s.startsWith("Their current stock changes in ")) return s.replace(/^Their current stock changes in (\d+) turns?\.$/, "Запасы обновятся через $1 ход.");
      if (s.startsWith("Sway ")) return s.replace("Sway Active", "Внушение включено").replace("Sway", "Внушение");
      if (s.startsWith("You got ")) return s.replace(/^You got (.+) in return for (.+)\.$/, "Получено: $1. Отдано: $2.")
        .replace(words, token => short[token] || t(token));
    }
    if (/^(Spring|Summer|Autumn|Winter) /.test(s)) return season(s);
    if (/^(The tribe[' ]|The season |Season: |Upkeep |Stability fell |Total |\w+ took the sharpest hit)/.test(s)) {
      const line = reportLine(s);
      if (line !== s) return line;
    }
    if (/^\d+ tiles?\b/.test(s)) return s.replace(/ tiles?/, " кл.").replace("from camp", "от лагеря")
      .replace("Standard Migration", "обычный переход").replace("Long March", "дальний переход")
      .replace("no supply cost", "без затрат").replace("Food", "еды").replace("Resources", "материалов");
    if (s.startsWith("Scouted: its bounty stays visible for ")) return `Запасы будут видны ещё ${s.match(/\d+/)?.[0]} ход.`;
    if (/^Requires \d+ Food; only \d+ is available\./.test(s)) return s.replace(/Requires (\d+) Food; only (\d+) is available\./, "Нужно $1 еды, в запасах только $2.");
    if (s.startsWith("Requires ") && s.includes(" as Primary Aspect")) return s.replace(/^Requires (.+?) as Primary Aspect at Level (\d+)\.$/, (_, aspect, level) => `Нужен основной Облик «${t(aspect)}» (уровень ${level}).`);
    if (s.startsWith("This rite can be performed again in ")) return s.replace(/^.*? (\d+) turns?\.$/, "До повторного обряда: $1 ход.");
    if (s.startsWith("Choose the coming ")) return "Выбери погоду · " + t(s.slice(18));
    if (s.startsWith("-1 Game potential on ")) return s.replace(/^-1 Game potential on (\d+) of (\d+) hunting grounds in (.+)$/, (_, n, total, region) => `Запасы дичи −1 в регионе «${t(region)}». Затронуто угодий: ${n} из ${total}.`);
    if (s.endsWith(" near its peak)")) return s.replace("(the tribe's Zeal is near its peak)", "(рвение почти достигло предела)").replace("(the camp is already near its peak)", "(порядок почти достиг предела)");
    if (s.startsWith("+10 Love/Trust and +10 Obedience:")) return s.replace(/^.*?: (\d+) Important NPCs?, (\d+) Camp Followers?, (\d+) Prisoners?$/, "Любовь или доверие +10, послушание +10. Особые спутники: $1, остальные спутники: $2, пленники: $3.");
    if (s.startsWith("Love/Trust ")) return s.replace("Love/Trust", t("Love/Trust")).replace("Obedience", "послушание").replace(/(\d+) near the limit/, "почти у предела: $1");
    if (/^(Important NPCs|Camp Followers|Prisoners) \(\d+\)$/.test(s)) return s.replace(/^[^(]+/, value => t(value.trim()) + " ");
    if (s.startsWith("Preserved Food +")) return s.replace(/^Preserved Food \+(\d+) \((\d+) processed, (\d+) lost in the work\)$/, "Заготовки +$1 (переработано: $2, потери: $3)");
    if (s.startsWith("Includes ")) return s.replace(/^Includes (\d+) AP reserved for Influence Views \(Traditions\)\.$/, "Из них $1 ОД отложено на изменение обычаев.");
    if (s.startsWith("Because of either age or overuse ")) return s.replace(/^Because of either age or overuse (.+) has broken!$/, (_, name) => `Предмет пришёл в негодность: ${t(name)}.`);
    if (s.startsWith("The Passing Years — ")) return s.replace("The Passing Years", "Годы идут");
    if (s.endsWith(" Discovered!")) return "Находка: " + t(s.slice(0, -12));
    if (s.endsWith(" — Completed")) return t(s.slice(0, -12)) + " — выполнено";
    if (/^Pop\. \d+ · /.test(s)) return s.replace("Pop.", "Жителей:");
    if (s.startsWith("— ") && Object.hasOwn(ru, s.slice(2))) return "— " + t(s.slice(2));
    if (s.startsWith("Long March extends the reachable ring by")) return `Дальний переход увеличит дальность на ${s.match(/\d+/)?.[0]}. Остальные ограничения останутся в силе.`;
    if (s.startsWith("Long March locked: keep")) return s.replace(/.*?([0-9]+) Food and ([0-9]+) Resources ready./, "Для дальнего перехода нужно $1 еды и $2 материалов.");
    if (s.startsWith("Reach extends by +")) return "Дальность: +" + s.match(/\d+/)?.[0] + ". Здесь нельзя селиться в запретных или занятых землях.";
    if (s.startsWith("Saved: ")) return "Сохранено: " + s.slice(7);
    if (s.startsWith("Side with ")) return "Поддержать: " + s.slice(10);
    if (s.startsWith("Region · ")) return "Регион · " + t(s.slice(9));
    if (s.startsWith("A slender, feminine man with ")) {
      const m = s.match(/^A slender, feminine man with (\w+) braids and (\w+) eyes\. Time left you at twenty-five\. (.+)$/);
      if (m) return `Стройный женственный мужчина. Волосы: ${hair(cap(m[1])).toLowerCase()}, глаза: ${t(cap(m[2])).toLowerCase()}. Время остановилось для тебя в двадцать пять. ${t(m[3])}`;
    }
    if (s.startsWith("Faith · ")) return s.replace("Faith", "Вера").replace(" Belief", "").replace("Power limit", "Предел сил");
    if (s.startsWith("Visit the cave ·")) return s.replace("Visit the cave", "К пещере").replace("AP", "ОД").replace("Food", "еды");
    if (s.startsWith("Activate ·")) return s.replace("Activate", "Активировать").replace("Belief", "веры").replace("turns", "ход.");
    if (/^Active for \d+ turns\. Listen for memories in your dreams\.$/.test(s)) return `Активен ещё ${s.match(/\d+/)[0]} ход. Прислушайся к воспоминаниям во сне.`;
    if (/^Active for \d+ turns?\. Blocks raids/.test(s)) return `Мир ещё на ${s.match(/\d+/)[0]} ход. Обоим племенам запрещены набеги и требования дани.`;
    if (/^\d+ turns? left$/.test(s)) return "Осталось ходов: " + parseInt(s, 10);
    if (/^Mil \+/.test(s)) return s.replace("Mil", "Войско");
    if (/^Food\/Res \+/.test(s)) return s.replace("Food/Res", "Еда и материалы");
    if (/^Leadership \d+: /.test(s)) return s.replace(/^Leadership (\d+): too little .+$/, "Лидерство $1: нет прибавки к силе войска.")
      .replace(/^Leadership (\d+): (\+[^%]+%) Military Strength while (.+) leads\.$/, "Лидерство $1: сила войска $2, пока у власти $3.");
    if (/^Stewardship \d+: /.test(s)) return s.replace(/^Stewardship (\d+): too little .+$/, "Хозяйственность $1: нет прибавки к добыче еды и материалов.")
      .replace(/^Stewardship (\d+): (\+[^%]+%) Food and Resource production while (.+) leads\. Goods are unaffected\.$/, "Хозяйственность $1: добыча еды и материалов $2, пока у власти $3. На товары не влияет.");
    if (s.startsWith("How capable this tribe is in armed conflict. Includes +")) return s.replace(/^.* Includes (\+[^%]+%) from (.+)'s Leadership\.$/, "Сила войска с бонусом за лидерство: $2 ($1).");
    if (s.startsWith("Action on cooldown - ")) return s.replace(/^Action on cooldown - (\d+) more turns?\.$/, "Можно будет повторить через $1 ход.");
    if (s.startsWith("Peace oath forbids ")) return s.replace(/^.+ for (\d+) more turns?\.$/, "Клятва мира запрещает это ещё на $1 ход.");
    if (s.startsWith("This tribe cannot be driven from its land before turn ")) return s.replace(/^.+ turn (\d+)\.$/, "До хода $1 это племя нельзя вынудить к переселению.");
    if (/^\d+ matters? remain/.test(s)) return "Нерешённых дел: " + parseInt(s, 10);
    if (/^\d+\s*\/\s*\d+ Used$/.test(s)) return s.replace("Used", "занято");
    if (/^(Delete|Overwrite) Slot \d+\?/.test(s)) return s.replace("Delete Slot", "Удалить сохранение из ячейки").replace("Overwrite Slot", "Заменить запись в ячейке");
    if (/^Site \d+ — Empty/.test(s)) return s.replace("Site", "Место").replace("Empty", "Свободно");
    if (/^\d+ to -?\d+$|^-\d+ to -?\d+$/.test(s)) return s.replace(" to ", " … ");
    if (/^\d+ cm$/.test(s)) return s.replace("cm", "см");
    if (/^Slot \d+$/.test(s)) return s.replace("Slot", "Ячейка");
    if (s.startsWith("Original artwork not installed")) return s.replace("Original artwork not installed", "Штатной иллюстрации нет в архиве");
    if (s.length < 210 && /[\d+−]/.test(s) && !/[а-яё]/i.test(s)) {
      return s.replace(words, token => short[token] || t(token)).replace(/^Long March:/, "Дальний переход:").replace(/^Requires:/, "Требуется:");
    }
    return s;
  };
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  const skip = "script,style,textarea,pre,code,svg,tw-storydata,[contenteditable],#ui-name,.sp-name,.fl-original-copy,[data-no-translate]";
  function translate(node) {
    const el = node.parentElement;
    if (!el || !/[a-z]/i.test(node.data) || el.closest(skip)) return;
    const raw = node.data;
    if (raw === source.get(node)?.current) return;
    const text = key(raw);
    if (text === State.variables?.user && !el.closest("button,option,a,[role=button]")) return;
    const out = describe(text, el);
    if (text === out) return;
    if (el.tagName === "OPTION" && !el.hasAttribute("value")) el.value = el.textContent;
    const current = raw.replace(raw.trim(), () => out);
    source.set(node, { original: raw, current });
    node.data = current;
  }
  function attributes(el) {
    for (const name of ["title", "aria-label", "placeholder", "data-tip"]) {
      if (!el.hasAttribute(name)) continue;
      const raw = el.getAttribute(name);
      if (!raw || !/[a-z]/i.test(raw)) continue;
      const value = describe(key(raw), el);
      if (value !== key(raw)) el.setAttribute(name, value);
    }
  }
  function render(root) {
    if (root.nodeType === 3) return translate(root);
    if (root.nodeType !== 1 || root.matches(skip)) return;
    attributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translate(walker.currentNode);
    root.querySelectorAll("[title],[aria-label],[placeholder],[data-tip]").forEach(attributes);
  }
  // A rerender, slider, page tab or council update may replace an arbitrary
  // subtree. Do not re-traverse the entire game (including 650+ hidden pages).
  new MutationObserver(changes => {
    for (const change of changes) {
      if (!change.target.isConnected) continue;
      if (change.type === "childList") {
        for (const child of change.addedNodes) if (child.isConnected) render(child);
      } else if (change.type === "characterData") translate(change.target);
      else attributes(change.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributeFilter: ["data-tip", "title", "placeholder", "aria-label"] });
  document.documentElement.lang = "ru";
  const shell = document.getElementById("ui-root");
  if (shell) render(shell);
};
