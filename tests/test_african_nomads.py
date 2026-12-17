"""Regression tests for the always-available African nomads (standard library only)."""

import html
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "public (1).html"
PASSAGE = re.compile(r'<tw-passagedata\b[^>]*\bname="([^"]+)"[^>]*>(.*?)</tw-passagedata>', re.S)
CHOICES = {
    "visit_self": "visit",
    "visit_wife": "visit",
    "visit_group": "visit",
    "host_tent": "host",
    "host_women": "host",
    "host_feast": "host",
}


def passages(source):
    return {match.group(1): html.unescape(match.group(2)) for match in PASSAGE.finditer(source)}


def module(source, start, end):
    return source[source.index(start):source.index(end, source.index(start))]


class AfricanNomadsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = STORY.read_text(encoding="utf-8")
        cls.story = passages(cls.source)
        cls.registry = module(cls.source, "setup.tribes.AFRICAN_NOMADS_ID", "setup.tribes.STORY_ONLY_FORTRESS_ID")
        cls.outcomes = module(cls.source, "setup.africanNomads =", "/* ======================================================\n   MISHAN CIVILIZATION")

    def node(self, script, data):
        if not shutil.which("node"):
            self.skipTest("Node.js is not installed")
        result = subprocess.run(
            ["node", "-e", script], input=data, text=True, capture_output=True, cwd=ROOT, check=True,
        )
        return json.loads(result.stdout)

    def test_registry_is_always_known_idempotent_and_nonspatial(self):
        script = r'''
const fs = require('fs');
const setup = { tribes: {} };
const ordinary = { id: 'npc_camp_1', name: 'Обычное племя', contacted: false, stats: { population: 12 } };
const State = { variables: { tribes: [ordinary], metTribes: [], metTribeIds: {}, otherTribeData: {}, mapIcons: [], turn: 7 } };
new Function('setup', 'State', fs.readFileSync(0, 'utf8'))(setup, State);
const tribe = setup.tribes.ensureAfricanNomads();
const second = setup.tribes.ensureAfricanNomads();
console.log(JSON.stringify({ tribe, same: second === tribe, ordinary, length: State.variables.tribes.length,
  met: State.variables.metTribes, ids: State.variables.metTribeIds, legacy: State.variables.otherTribeData,
  icons: State.variables.mapIcons, recognized: setup.tribes.isAfricanNomadsId('african_nomads'), other: setup.tribes.isAfricanNomadsId('npc_camp_1') }));'''
        result = self.node(script, self.registry)
        tribe = result["tribe"]
        self.assertTrue(result["same"])
        self.assertTrue(result["recognized"])
        self.assertFalse(result["other"])
        self.assertEqual(result["length"], 2)
        self.assertEqual(result["ordinary"], {"id": "npc_camp_1", "name": "Обычное племя", "contacted": False, "stats": {"population": 12}})
        self.assertEqual(result["met"], ["Африканские кочевники"])
        self.assertEqual(result["ids"], {"african_nomads": True})
        self.assertEqual(result["legacy"]["african_nomads"]["name"], tribe["name"])
        self.assertEqual(result["icons"], [])
        self.assertEqual(tribe["name"], "Африканские кочевники")
        for flag in ("discovered", "contacted", "noBase", "noWorldAI", "noSeasonAI", "noContactPlan"):
            self.assertTrue(tribe[flag], flag)
        self.assertFalse(tribe["staticCamp"])
        for coordinate in ("campX", "campY", "homeX", "homeY"):
            self.assertIsNone(tribe[coordinate], coordinate)
        self.assertEqual(tribe["img"], "images/portraits/tribes/african_nomads.png")
        portrait = (ROOT / tribe["img"]).read_bytes()
        self.assertEqual(portrait[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(struct.unpack(">II", portrait[16:24]), (1024, 1536))
        self.assertEqual(tribe["stats"]["population"], 60)
        self.assertEqual(tribe["stats"]["resources"], 40)
        self.assertEqual(tribe["stats"]["food"], 45)
        self.assertEqual(tribe["stats"]["goods"], 12)

    def test_all_24_scenes_are_distinct_and_grouped(self):
        script = r'''
const fs = require('fs'); const setup = {}; const State = { variables: {} };
new Function('setup', 'State', fs.readFileSync(0, 'utf8'))(setup, State);
console.log(JSON.stringify(setup.africanNomads.choices));'''
        choices = self.node(script, self.outcomes)
        self.assertEqual(set(choices), set(CHOICES))
        ids, titles, paragraphs = [], [], []
        for key, menu in CHOICES.items():
            choice = choices[key]
            self.assertEqual(choice["menu"], menu)
            self.assertEqual(len(choice["outcomes"]), 4, key)
            for outcome in choice["outcomes"]:
                ids.append(outcome["id"])
                titles.append(outcome["title"])
                self.assertEqual(len(outcome["paragraphs"]), 3, outcome["id"])
                paragraphs.extend(outcome["paragraphs"])
                self.assertGreater(len(" ".join(outcome["paragraphs"])), 400, outcome["id"])
                text = " ".join(outcome["paragraphs"]).lower()
                if key == "visit_wife":
                    self.assertIn("аиф", text)
                    self.assertIn("каэл", text)
                if key == "visit_group":
                    self.assertIn("аиф", text)
                    self.assertIn("женщин", text)
                    self.assertRegex(text, r"\b(?:ты|тебя|тебе|тобой)\b")
                if key == "host_women":
                    self.assertIn("охот", text)
                    self.assertIn("муж", text)
                    self.assertIn("палат", text)
                if key == "host_tent":
                    self.assertIn("шат", text)
                if key == "host_feast":
                    self.assertIn("пир", text)
                    self.assertIn("аиф", text)
        self.assertEqual(len(ids), 24)
        self.assertEqual(len(set(ids)), 24)
        self.assertEqual(len(set(titles)), 24)
        self.assertEqual(len(set(paragraphs)), 72)

    def test_random_bags_do_not_repeat_until_all_four_and_store_result(self):
        script = r'''
const fs = require('fs'); const setup = {}; const State = { variables: {} };
new Function('setup', 'State', fs.readFileSync(0, 'utf8'))(setup, State);
let seed = 42; Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const output = {};
for (const key of Object.keys(setup.africanNomads.choices)) {
  const indices = []; let stable = true;
  for (let i = 0; i < 12; i++) {
    const selected = setup.africanNomads.choose(key); indices.push(selected.index);
    const before = JSON.stringify(State.variables.africanNomadsResult);
    const again = setup.africanNomads.getResult();
    stable = stable && before === JSON.stringify(State.variables.africanNomadsResult) && again.outcome.id === selected.outcome.id;
  }
  output[key] = { indices, stable, menu: setup.africanNomads.menuPassage(key) };
}
console.log(JSON.stringify({ output, invalid: setup.africanNomads.choose('missing'), keys: Object.keys(State.variables.africanNomadsHistory) }));'''
        result = self.node(script, self.outcomes)
        self.assertIsNone(result["invalid"])
        self.assertEqual(set(result["keys"]), set(CHOICES))
        for key, menu in CHOICES.items():
            group = result["output"][key]
            self.assertTrue(group["stable"], key)
            self.assertEqual(group["menu"], f"Tribe_AfricanNomads_{menu.title()}")
            indices = group["indices"]
            for offset in (0, 4, 8):
                self.assertEqual(set(indices[offset:offset + 4]), {0, 1, 2, 3}, key)
            self.assertTrue(all(a != b for a, b in zip(indices, indices[1:])), key)

    def test_menus_expose_exactly_the_requested_choices(self):
        for menu in ("visit", "host"):
            passage = self.story[f"Tribe_AfricanNomads_{menu.title()}"]
            self.assertEqual(passage.count('<<goto "Tribe_AfricanNomads_Resolve">>'), 3)
            self.assertEqual(passage.count('<<button '), 4)
            self.assertEqual(passage.count("<span class='choice-text'>"), 4)
            self.assertIn('<div class="hub-textbox">', passage)
            self.assertIn('<div class="hub-buttons">', passage)
            self.assertIn('<<button "<span class=\'choice-text\'>Назад</span>" "Tribe_Info">><</button>>', passage)
            for key, choice_menu in CHOICES.items():
                self.assertEqual(f'setup.africanNomads.choose("{key}")' in passage, choice_menu == menu)
        resolve = self.story["Tribe_AfricanNomads_Resolve"]
        self.assertIn("setup.africanNomads.getResult()", resolve)
        self.assertNotIn("setup.africanNomads.choose", resolve)
        self.assertIn('<<goto _africanResult.menu>>', resolve)
        self.assertEqual(resolve.count("<span class='choice-text'>"), 2)
        self.assertIn('<<button "<span class=\'choice-text\'>Назад к выборам</span>">>', resolve)
        self.assertIn('<<button "<span class=\'choice-text\'>Вернуться в племя</span>" "Tribe_Info">><</button>>', resolve)

    def test_narrative_style_matches_original_and_is_scoped_to_the_three_passages(self):
        def tags(name):
            match = re.search(r'<tw-passagedata\b[^>]*\bname="' + re.escape(name) + r'"[^>]*\btags="([^"]+)"', self.source)
            self.assertIsNotNone(match, name)
            return set(match.group(1).split())

        original = tags("Event_Major_ItsATrap")
        diplomacy = tags("Tribe_Friendly_Visit")
        for name in ("Tribe_AfricanNomads_Visit", "Tribe_AfricanNomads_Host", "Tribe_AfricanNomads_Resolve"):
            with self.subTest(name=name):
                self.assertEqual(tags(name), diplomacy)
                self.assertTrue({"tribal", "hideUIscroll", "storyScroll"} <= original & tags(name))
                self.assertNotIn("HideUIbordered", tags(name))
                passage = self.story[name]
                self.assertIn("''<div class=\"hub-textbox\">", passage)
                self.assertIn("</div>''\n<div class=\"hub-buttons\">", passage)
        self.assertEqual(tags("Tribe_Info"), {"tribal", "HideUIbordered", "trade"})
        init = self.story["StoryInit"]
        self.assertIn("!africanNomadsNarrativePassage && !infiltrationNarrativePassage", init)
        self.assertIn("!diplomacyNarrativePassage && !africanNomadsNarrativePassage)", init)
        regex = re.search(r"const africanNomadsNarrativePassage = (/[^/\n]+/)\.test", init)
        self.assertIsNotNone(regex)
        script = r'''
const fs = require('fs'); const pattern = new Function('return ' + fs.readFileSync(0, 'utf8'))();
const names = ['Tribe_AfricanNomads_Visit', 'Tribe_AfricanNomads_Host', 'Tribe_AfricanNomads_Resolve', 'Tribe_AfricanNomads_Other', 'Tribe_Info', 'Tribe_Friendly_Visit'];
console.log(JSON.stringify(names.map(name => pattern.test(name))));'''
        self.assertEqual(self.node(script, regex.group(1)), [True, True, True, False, False, False])
        for asset in ("parchment.svg", "scroll-edge.svg"):
            path = f"images/ui/interface/african_nomads/{asset}"
            self.assertIn(path, self.source)
            self.assertEqual(ET.parse(ROOT / path).getroot().tag, "{http://www.w3.org/2000/svg}svg")
        self.assertIn('body[data-ui-passage^="Tribe_AfricanNomads_"] #passages .hub-textbox > p{\n  margin: 0 0 3.8em !important;', self.source)
        self.assertIn('background-origin: border-box !important;', self.source)

    def test_outcome_media_is_local_contextual_and_uses_original_presentation(self):
        script = r'''
const fs = require('fs'); const setup = {}; const State = { variables: {} };
new Function('setup', 'State', fs.readFileSync(0, 'utf8'))(setup, State);
console.log(JSON.stringify(setup.africanNomads.choices));'''
        choices = self.node(script, self.outcomes)
        primaries, descriptions, all_files = [], [], []
        for key in CHOICES:
            outcomes = choices[key]["outcomes"]
            files = []
            for outcome in outcomes:
                filename = outcome["media"]
                self.assertRegex(filename, r"\.(?:webm|mp4|webp|gif)$", outcome["id"])
                self.assertTrue((ROOT / filename).is_file(), filename)
                self.assertGreater(len(outcome["mediaAlt"]), 15, outcome["id"])
                self.assertRegex(outcome["mediaAlt"], r"[А-Яа-яЁё]", outcome["id"])
                files.append(filename)
                all_files.append(filename)
                descriptions.append(outcome["mediaAlt"])
            self.assertEqual(len(set(files)), 4, key)
            primaries.append(files[0])
        self.assertEqual(len(set(all_files)), 24)
        self.assertEqual(len(set(primaries)), 6)
        self.assertEqual(len(set(descriptions)), 24)
        resolve = self.story["Tribe_AfricanNomads_Resolve"]
        self.assertEqual(resolve.count('<<nsfwimgnew _africanOutcome.media _africanOutcome.mediaAlt>>'), 1)
        self.assertNotIn('<<nsfwimg ', resolve)
        self.assertIn('<p><<print _africanOutcome.paragraphs[_africanParagraph]>></p>\n<<if _africanParagraph is 1 and _africanOutcome.media>><<nsfwimgnew _africanOutcome.media _africanOutcome.mediaAlt>><</if>>\n<</for>>', resolve)
        self.assertIn('<div class="hub-textbox">', resolve)
        self.assertIn('<div class="hub-buttons">', resolve)

    def test_special_card_does_not_replace_ordinary_actions(self):
        info = self.story["Tribe_Info"]
        self.assertIn('<<if _africanNomads>><div class="tribeinfo-btnrow', info)
        self.assertIn('<<button "Посетить" "Tribe_AfricanNomads_Visit">><</button>>', info)
        self.assertIn('<<button "Принять в гости" "Tribe_AfricanNomads_Host">><</button>>', info)
        self.assertIn('<<else>>\n<div @class="\'tribeinfo-btnrow ti2-btnrow\' + ($tribeInfoTab is \'friendly\'', info)
        for target in ("Tribe_Friendly_Visit", "Tribe_Friendly_BindTribe", "Tribe_Friendly_PeaceOath", "Tribe_Trade", "Tribe_Hostile_ForceMigration", "Tribe_Hostile_Tribute", "Tribe_Hostile_Infiltrate", "Raid_V1_Setup"):
            self.assertIn(f'<<goto "{target}">>', info)
        self.assertIn("Обмен знаниями", info)
        self.assertIn('<<run setup.tribes.ensureAfricanNomads()>>', self.story["StoryInit"])
        self.assertIn('<<run setup.tribes.ensureAfricanNomads()>>', self.story["Hub_1"])
        self.assertIn('<<run setup.tribes.ensureAfricanNomads()>>', self.story["OtherTribes"])
        self.assertIn('<<if _africanNomads>><span class="tl-badge">Без базы</span><</if>>', self.story["widget"])

    def test_map_access_only_bypasses_range_for_the_special_tribe(self):
        start = self.source.index("setup.map.getTribeInteractionAccess = function")
        end = self.source.index("setup.map.makeDirectAccessBlockedHtml", start)
        access = self.source[start:end]
        script = r'''
const fs = require('fs');
const special = { id: 'african_nomads', aiPackage: 'story_only' };
const ordinary = { id: 'npc_camp_1', aiPackage: '' };
const setup = { tribes: { isAfricanNomadsId: id => id === 'african_nomads', getById: id => id === special.id ? special : ordinary }, map: { getTribeInteractionRange: () => 2, getNpcTribePosition: () => null, isNpcTribeWhereaboutsKnown: () => false, isNpcTribeInInteractionRange: () => false } };
new Function('setup', fs.readFileSync(0, 'utf8'))(setup);
console.log(JSON.stringify({ special: setup.map.getTribeInteractionAccess(special.id), ordinary: setup.map.getTribeInteractionAccess(ordinary.id) }));'''
        result = self.node(script, access)
        self.assertTrue(result["special"]["available"])
        self.assertTrue(result["special"]["canDirectInteract"])
        self.assertTrue(result["special"]["noBase"])
        self.assertIsNone(result["special"]["x"])
        self.assertIsNone(result["special"]["y"])
        self.assertFalse(result["ordinary"]["available"])
        self.assertEqual(result["ordinary"]["blockCode"], "location_unknown")


if __name__ == "__main__":
    unittest.main()
