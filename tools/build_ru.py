#!/usr/bin/env python3
"""Собрать public.html из оригинала и русского текста, без зависимостей."""

import argparse
import hashlib
import html
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
RU = ROOT / 'ru'
ORIGINAL = ROOT / 'Оригинальный файл.html'
OUTPUT = ROOT / 'public.html'
SHA256 = '78e88f8cd46d375f4e8123fc1cf8865985a698d03f1e5bcd36da49e60e8f5e45'
PASSAGE = re.compile(r'(<tw-passagedata pid="(\d+)" name="([^"]*)"[^>]*>)(.*?)(</tw-passagedata>)', re.S)
VARIABLE = re.compile(
    r'\$[A-Za-z_]\w*|\{\{\w+\}\}|\{\w+\}|'
    r'\[(?:NPC Name|Leadership NPC|Position Holder|Second|Storekeeper|Huntmaster|'
    r'Camp Warden|Rite Keeper|Speaker|Scoutmaster|Guard|A|B)\]'
)


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Повторяется ключ: {key}')
        result[key] = value
    return result


def load(path):
    return json.loads(path.read_text('utf-8'), object_pairs_hook=unique_keys)


def sections(folder):
    return unique_keys((key, rows) for path in sorted((RU / folder).glob('*.json'))
                       for key, rows in load(path).items())


def check_text(source, text, location):
    # Один и тот же каталог содержит текст, подписи в HTML и литералы JS.
    # Не допускаем разрыва строки, кавычек-разделителей и вставки макросов.
    if not text.strip() or re.search(r'''[\x00-\x1f<>`"'\\]|\[\[|\]\]|\$\{|@@''', text):
        raise ValueError(f'{location}: нужна простая строка текста (для цитат — «ёлочки»): {text!r}')
    if sorted(VARIABLE.findall(source)) != sorted(VARIABLE.findall(text)):
        raise ValueError(f'{location}: изменились подстановки: {source!r} → {text!r}')
    return text


def replace_rows(source, rows, location):
    # Смещения в неизменном английском тексте, а не в результате прошлой замены.
    parts = []
    end = 0
    for start, original, translated in rows:
        if start < end or not original or not source.startswith(original, start):
            raise ValueError(f'{location}, позиция {start}: ожидалось {original!r}')
        check_text(original, translated, f'{location}, позиция {start}')
        parts.append(source[end:start])
        end = start + len(original)
        if source[:start].endswith('<<option "') and source.startswith('">>', end):
            # При одном аргументе SugarCube использует подпись и как значение.
            # Явно оставляем английский ключ волос, глаз и кожи в состоянии игры.
            translated += '" "' + original
        parts.append(translated)
    parts.append(source[end:])
    return ''.join(parts)


def number_patterns(forms):
    # В английском один и тот же текст встречается в трёх видах:
    # " turn" + (n === 1 ? "" : "s"), turn${...} и turn<<if ...>>s<</if>>.
    keys = sorted(forms, key=len, reverse=True)
    words = '(' + '|'.join(map(re.escape, keys)) + '|Warband)'
    count = r'([\w.(), /+]+?)'
    suffix = count + r''' === 1 \? ["']["'] : ["']s["']'''
    concat = re.compile(r'''["'] ''' + words + r'''["'] \+ \(''' + suffix + r'\)')
    template = re.compile(' ' + words + r'\$\{(\()?' + suffix + r'(?(2)\))\}')
    macro = re.compile(r'\b' + words + r'<<if ([\w.]+) is ?not 1>>s<</if>>')
    turns = re.compile(r'''(Number\(estimatedTurns\)|[\w.]+) === 1 \? ["']turn["'] : ["']turns["']''')
    return concat, template, macro, turns


def counted_label(match):
    word, number = match[1], match.groups()[-1]
    if word == 'Warband':
        word = 'warband'
    return f'setup.ruNoun("{word}", {number})'


def number_labels(lines, forms, patterns):
    for word, values in forms.items():
        if len(values) != 3:
            raise ValueError(f'Нужны формы слова для 1, 2 и 5: {word}')
        for text in values:
            check_text(word, text, 'numbers')
    concat, template, _, turns = patterns
    for i, text in enumerate(lines):
        if ' === 1 ? ' not in text:
            continue
        text = concat.sub(lambda m: '" " + ' + counted_label(m), text)
        text = template.sub(lambda m: ' ${' + counted_label(m) + '}', text)
        lines[i] = turns.sub(r'setup.ruNoun("turn", \1)', text)
    table = json.dumps(forms, ensure_ascii=False).replace('<', r'\u003c')
    lines[0] = ('setup.ruNoun = ((forms, rules) => (word, n) => { if (!forms[word]) return word; '
                'const key = rules.select(n); '
                'return forms[word][key === "one" ? 0 : key === "few" ? 1 : 2]; '
                f'}})({table}, new Intl.PluralRules("ru"));\n' + lines[0])


def display_labels(lines, labels):
    """Переводим вывод ключей, если та же строка нужна правилам игры на английском."""
    def at(numbers, original, replacement):
        for n in numbers:
            if lines[n - 1].count(original) != 1:
                raise ValueError(f'Строка {n}: не найдена привязка {original!r}')
            lines[n - 1] = lines[n - 1].replace(original, replacement)

    # Здесь и далее — номера строк неизменённого пользовательского скрипта Twine.
    at([6305], '>${id}</button>', '>${setup.ruLabel("settings", id)}</button>')
    at([21232], 'State.variables.government', 'setup.ruLabel("camp", State.variables.government)')
    at([59983], 'State.variables.CurrentAge', 'setup.ruLabel("camp", State.variables.CurrentAge)')
    at([130743], 'String(V.government)', 'setup.ruLabel("camp", String(V.government))')
    at([130745], 'value: age', 'value: setup.ruLabel("camp", age)')
    at([35096], r'/^prefers\b/i', r'/^предпочтение:/i')
    at([21756], 'setup.ui._titleCase(tile.terrain)',
       '(setup.map.getTerrainDef(tile.terrain)?.label ?? setup.ui._titleCase(tile.terrain))')
    at([108873], 'return raw.charAt', 'return setup.map.getTerrainDef(raw)?.label ?? raw.charAt')

    # Штатное оформление имени с прописной буквы должно работать и с кириллицей.
    at([60985], '[A-Za-zÀ-ÖØ-öø-ÿ]', '[A-Za-zÀ-ÖØ-öø-ÿА-Яа-яЁё]')
    for n, key in enumerate(('hair', 'eyes', 'skin'), 64053):
        at([n], f'V.{key}', f'setup.ruLabel("{key}", V.{key})')
    # Галерея не запускает макросы Twine. У неё свой вывод цвета глаз в воспоминании.
    at([54200, 55055], r'text.replace(/\$eyes\b/g, esc(replayContext.eyes || V.eyes',
       r'''text.replace('<<print setup.ruLabel("eyes", $eyes)>>', '$eyes')'''
       r'''.replace(/\$eyes\b/g, esc(setup.ruLabel("eyes", replayContext.eyes || V.eyes)''')

    at([74816], 'label = cat;', 'label = setup.ruLabel("ritual", cat);')
    at([74286], 'def.category || def.type', 'setup.ruLabel("ritual", def.category || def.type)')
    at([74239], 'state: category', 'state: setup.ruLabel("ritual", category)')
    at([74240], '(category === "Offering" ? "an " : "a ") + category', 'setup.ruLabel("ritual", category)')
    at([75034], '(result.categoryTier || result.category)',
       'setup.ruLabel("ritual", result.categoryTier || result.category)')
    at([127367], 'result?.category ||', 'setup.ruLabel("ritual", result?.category) ||')
    at([127782], 'result.category || result.categoryTier',
       'setup.ruLabel("ritual", result.category || result.categoryTier)')

    # Категория и редкость также участвуют в обмене, сортировке и проверке расходников.
    for name, numbers in [
        ('rarity', [3584, 3589, 3604, 3608, 3769, 3791, 119243]),
        ('type', [3589, 3770, 119232, 119243]), ('tag', [3693]),
        ('trade.getRecipeRarityLabel(recipeId)', [3708]),
    ]:
        at(numbers, f'esc({name})', f'esc(setup.ruLabel("item", {name}))')
    at([106399], 'String(slot)', 'setup.ruLabel("item", String(slot))')
    at([106880], 'setup.inventory.getItemRarityLabel(def)',
       'setup.ruLabel("item", setup.inventory.getItemRarityLabel(def))')
    at([107756], '+ rarityLabel +', '+ setup.ruLabel("item", rarityLabel) +')

    # Некоторые сообщения всегда приписывают turns, даже если остался один ход.
    # Число и его форматирование оставляем на месте. Склоняем только подпись.
    for numbers, value in [
        ([42296], 'duration'), ([73344], 'setup.aspectMandates.lockTurns'),
        ([74623], 'def.special.cullWeakTurns || 8'), ([74628, 74718], 'eff.turns || 1'),
        ([74708], 'turns'), ([97908], 'item.peaceTurns'), ([107719], 'n')
    ]:
        at(numbers, '+ " turns"', f'+ " " + setup.ruNoun("turn", {value})')
    for n, value in [(13296, 'settings.injuryTurns ?? 6'),
                     (13314, 'setup.raidV1.leaderAftermathSettings.injuryTurns'),
                     (13355, 'Math.max(1, Math.floor(Number(entry.turns ?? 8)))'),
                     (73346, 'setup.aspectMandates.lockTurns')]:
        at([n], '+ " turns.', f'+ " " + setup.ruNoun("turn", {value}) + ".')
    for n, value in [(73496, 'turns'), (73524, 'Math.max(0, Number(slot.turnsLeft || 0))')]:
        at([n], "+ ' turns</span>", f'''+ ' ' + setup.ruNoun("turn", {value}) + '</span>''')
    for numbers, value in [([13223], 'questResult.turns || 5'), ([78658, 78691], 'dur'),
                           ([78785, 78788], 'duration'), ([97630], 'Math.max(1, Number(item.peaceTurns ?? 0))')]:
        at(numbers, '} turns', '} ${setup.ruNoun("turn", ' + value + ')}')
    for n, value in [(101144, 'remaining'), (105327, 'peaceOathRemaining')]:
        at([n], f'" more turn" + ({value} === 1 ? "." : "s.")',
           f'" " + setup.ruNoun("more turn", {value}) + "."')
    at([129836], '(n === 1 ? " turn" : " turns")', '" " + setup.ruNoun("turn", n)')

    # Помощники оригинала добавляли к слову английское окончание s.
    at([120818], 'word + (Number(n) === 1 ? "" : "s")', 'setup.ruNoun(word, n)')
    at([124677, 126742, 127436, 127956], 'n === 1 ? one : (many || one + "s")',
       'setup.ruNoun(one, n)')
    at([14968, 14969, 84051], 'isPlayerLeader(state) ? "" : "s"',
       'isPlayerLeader(state) ? "ешь" : "ет"')
    at([14968], ' + " a " + ', ' + " " + ')
    at([21783], '${br.tileBonus === 0.01 ? "" : "s"}', '')

    for group in labels.values():
        for key, text in group.items():
            check_text(key, text, 'labels')
    # Только словарь подписей, без перехвата событий и изменений переменных игры.
    table = json.dumps(labels, ensure_ascii=False).replace('<', r'\u003c')
    lines[0] = ('setup.ruLabel = (table => (group, value) => '
                'Object.prototype.hasOwnProperty.call(table[group], value) '
                f'? table[group][value] : value)({table});\n' + lines[0])


def passage_labels(pid, text, labels):
    if pid in ('173', '427', '636'):
        text = re.sub(r'<<print ([\w.]+)>> turns', r'<<print \1>> <<print setup.ruNoun("turn", \1)>>', text)
    if pid in ('628', '630', '634'):
        text = re.sub(r'([\w.]+) \+ " turns"', r'\1 + " " + setup.ruNoun("turn", \1)', text)
    if pid == '635':
        text = re.sub(r'''["'] more turn["'] \+ \((\w+) is ?not 1 \? ["']s\.["'] : ["']\.["']\)''',
                      r'" " + setup.ruNoun("more turn", \1) + "."', text)
    if pid == '649':
        for key in ('hair', 'eyes', 'skin'):
            options = text.split(f'<<listbox "${key}" autoselect>>', 1)[1].split('<</listbox>>', 1)[0]
            labels[key] = {en: ru for ru, en in re.findall(r'<<option "([^"]+)" "([^"]+)">>', options)}
            if not labels[key]:
                raise ValueError(f'Не найдены варианты внешности: {key}')
    if pid in ('95', '173', '186', '310', '373'):
        for key in ('hair', 'eyes'):
            # Только в описании, не в условиях выбора внешности.
            text = text.replace(f'<<print ${key}>>', f'${key}')
            text = text.replace(f'${key}', f'<<print setup.ruLabel("{key}", ${key})>>')
    if pid == '656':
        for name in ('_type', '_typeLabel', '_rarity', '_rarityLabel', '_slotLabel'):
            text = text.replace(f'<<print {name}>>', f'<<print setup.ruLabel("item", {name})>>')
        text = text.replace('+ _typeLabel +', '+ setup.ruLabel("item", _typeLabel) +')
        text = text.replace('setup.escapeHtml(_rarity) : _rarity',
                            'setup.escapeHtml(setup.ruLabel("item", _rarity)) : setup.ruLabel("item", _rarity)')
    return text


def localize(source):
    passages = sections('passages')
    scripts = sections('interface')
    system = load(RU / 'system.json')
    labels = load(RU / 'labels.json')
    forms = load(RU / 'numbers.json')
    patterns = number_patterns(forms)

    def passage(match):
        opening, pid, name, data, closing = match.groups()
        key = f'{int(pid):03} {html.unescape(name)}'
        if key not in passages:
            return match[0]
        result = replace_rows(html.unescape(data), passages.pop(key), key)
        result = passage_labels(pid, result, labels)
        result = patterns[2].sub(lambda m: '<<print ' + counted_label(m) + '>>', result)
        # Такое экранирование использует исходный экспорт Tweego.
        return opening + html.escape(result).replace('&#x27;', '&#39;') + closing

    header, rest = source.split('<tw-storydata ', 1)
    story, engine = rest.split('</tw-storydata>', 1)
    header = header.replace('<html data-init="no-js">', '<html data-init="no-js" lang="ru">')
    for en, ru in system['loader'].items():
        if header.count(f'>{en}<') != 1:
            raise ValueError(f'Не найдена надпись при загрузке: {en}')
        header = header.replace(f'>{en}<', '>' + check_text(en, ru, 'loader') + '<')

    style, rest = story.split('</style>', 1)
    for en, ru in system['css'].items():
        if f'content: "{en}"' not in style:
            raise ValueError(f'Не найдена подпись CSS: {en}')
        style = style.replace(f'content: "{en}"', 'content: "' + check_text(en, ru, 'css') + '"')

    start = rest.index('>', rest.index('<script role="script"')) + 1
    stop = rest.index('</script>', start)
    lines = rest[start:stop].split('\n')
    for number, rows in scripts.items():
        i = int(number) - 1
        lines[i] = replace_rows(lines[i], rows, f'Интерфейс, строка {number}')
    data, count = PASSAGE.subn(passage, rest[stop:])
    if count != 656 or passages:
        raise ValueError(f'Не совпали сцены с оригиналом: {count}, остались {list(passages)}')

    number_labels(lines, forms, patterns)
    display_labels(lines, labels)

    # Только значения штатного словаря SugarCube, не функции движка.
    before, tail = engine.split('l10nStrings={', 1)
    strings, after = tail.split('},Config=', 1)
    for en, ru in system['sugarcube'].items():
        quote = "'" if '"' in en else '"'
        token = quote + en + quote
        if strings.count(token) != 1:
            raise ValueError(f'Не найдена строка SugarCube: {en}')
        strings = strings.replace(token, quote + check_text(en, ru, 'SugarCube') + quote)
    return ''.join([header, '<tw-storydata ', style, '</style>', rest[:start], '\n'.join(lines),
                    data, '</tw-storydata>', before, 'l10nStrings={', strings, '},Config=', after])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='сравнить сборку с public.html без записи')
    args = parser.parse_args()
    original = ORIGINAL.read_bytes()
    if hashlib.sha256(original).hexdigest() != SHA256:
        raise SystemExit('Изменён оригинал. Не применяю смещения к другой версии игры.')
    result = localize(original.decode('utf-8')).encode('utf-8')
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != result:
            raise SystemExit('public.html не соответствует переводу. Запусти сборку без --check.')
        print('public.html соответствует исходнику и переводу.')
    else:
        OUTPUT.write_bytes(result)
        print('Собран public.html — 656 исходных фрагментов.')


if __name__ == '__main__':
    main()
