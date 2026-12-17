"""Regression checks for the Russian SugarCube story (standard library only)."""

import html
from pathlib import Path
import re
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "public (1).html"
BASE = "a4dc37cb47da13bbc2f19c0c84cd26a8039e87e1"
PASSAGE = re.compile(
    r'<tw-passagedata\b[^>]*\bpid="([^"]+)"[^>]*\bname="([^"]+)"[^>]*>(.*?)</tw-passagedata>',
    re.S,
)
CHOICE = re.compile(r'<<(button|link)\s+"((?:[^"\\]|\\.)*)"(?:\s+"([^"]+)")?\s*>>')


def passages(source):
    matches = list(PASSAGE.finditer(source))
    names = [match.group(2) for match in matches]
    if len(names) != len(set(names)):
        raise AssertionError("Duplicate passage names")
    return {
        match.group(2): (match.group(1), html.unescape(match.group(3)))
        for match in matches
    }


def visible_label(label):
    label = re.sub(r"<span class=['\"]choice-note['\"][^>]*>.*?</span>", "", label, flags=re.S)
    return html.unescape(re.sub(r"<[^>]+>", "", label)).strip()


def choices(body):
    return [(kind, visible_label(label), target) for kind, label, target in CHOICE.findall(body)]


def mechanics(body):
    # The first argument of a button/link is presentation. Everything else,
    # including targets, state assignments and conditions, must stay identical.
    body = re.sub(r'(<{2}(?:button|link)\s+)"(?:[^"\\]|\\.)*"', r'\1"LABEL"', body)
    return [
        macro
        for macro in re.findall(r'<{2}.*?>{2}', body, re.S)
        if not macro.startswith(("<<print ", "<<nsfwimg", "<<cgimg"))
    ]


class StoryChoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = STORY.read_text(encoding="utf-8")
        cls.story = passages(cls.source)

    def body(self, name):
        return self.story[name][1]

    def test_inventory_and_mechanics_match_the_base(self):
        try:
            base_source = subprocess.check_output(
                ["git", "show", f"{BASE}:public (1).html"], cwd=ROOT, stderr=subprocess.DEVNULL
            ).decode("utf-8")
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("base revision is not available in this checkout")
        base = passages(base_source)
        new_passages = {
            "Tribe_AfricanNomads_Visit", "Tribe_AfricanNomads_Host", "Tribe_AfricanNomads_Resolve",
            "Quest_q_afira_missing_wives_01", "Quest_q_afira_salt_oath_01",
        }
        self.assertEqual(set(base) | new_passages, set(self.story), "Only the requested tribe and Afira quest passages may be added")
        self.assertEqual(
            {name: data[0] for name, data in base.items()},
            {name: data[0] for name, data in self.story.items() if name in base},
        )
        for name, (_, old) in base.items():
            current = self.body(name)
            if name in {"StoryInit", "Hub_1", "OtherTribes"}:
                current = current.replace("<<run setup.tribes.ensureAfricanNomads()>>\n", "")
            elif name == "widget":
                current = current.replace("<<set _africanNomads = setup.tribes.isAfricanNomadsId(_tid)>>\n", "")
                current = current.replace('<<if _africanNomads>><<set _temp = "Воинственный">><<if _mood is "emboldened">><<set _mood = "Уверенный">><</if>><</if>>\n', "")
                current = current.replace(' or _africanNomads>>\n      <div class="tl-badges">', '>>\n      <div class="tl-badges">')
                current = current.replace('        <<if _africanNomads>><span class="tl-badge">Без базы</span><</if>>\n', "")
            if name == "Tribe_Info":
                for group in ("friendly", "hostile"):
                    def generic_rows(body):
                        return [line for line in body.splitlines() if 'data-ti2-group="' + group + '"' in line
                                and "tribeinfo-btnrow" in line and "<<if _africanNomads>>" not in line]
                    self.assertEqual(generic_rows(old), generic_rows(current), group)
            elif old != current:
                with self.subTest(passage=name):
                    self.assertEqual(mechanics(old), mechanics(current), name)

    def test_outcast_original_choices_and_quest(self):
        intro = self.body("Event_Outcast_Intro")
        self.assertIn('$outcastIntroChoice = "help"', intro)
        self.assertIn('$outcastIntroChoice = "leave"', intro)
        self.assertIn('<<goto "Event_meeting_outcome_help">>', intro)
        self.assertIn('<<goto "Event_meeting_outcome_leave">>', intro)
        morning = self.body("meeting_morning")
        self.assertIn('$outcastMorningChoice = "help"', morning)
        self.assertIn('$outcastMorningChoice = "refuse"', morning)
        self.assertIn('<<goto "Event_meeting_brother_accept">>', morning)
        self.assertIn('<<goto "Event_meeting_brother_refuse">>', morning)
        quest = self.body("Quest1_BrotherSave")
        for key in ("str", "cha", "wis", "spark"):
            self.assertIn(f'$q_outcast_brother_01_choice = "{key}"', quest)
        self.assertEqual(quest.count('<<goto "Quest1_BrotherSave_Resolve">>'), 4)
        self.assertIn('setup.outcastBrotherQuest.configureTimer("q_outcast_brother_01")', self.body("Event_meeting_brother_accept"))
        self.assertIn('<<nsfwimgnew "blowjobs fo black/nina_elle_jules_jordan_com_142.jpg"', self.body("Quest1_BrotherSave_Resolve"))

    def test_wildling_choices_and_rewards(self):
        quest = self.body("Quest_Wildling")
        self.assertEqual(quest.count('$q_wildling_choice = "intervene"'), 2)
        self.assertEqual(quest.count('$q_wildling_choice = "leave"'), 2)
        self.assertEqual(quest.count('$q_wildling_choice = "watch"'), 1)
        self.assertIn('$q_wildling_choice = "offer_self"', quest)
        self.assertIn('<<goto "Quest_Wildling_Watch_OfferSelf">>', quest)
        self.assertIn('<<goto "Quest_Wildling_01_Resolve">>', quest)
        resolve = self.body("Quest_Wildling_01_Resolve")
        self.assertIn('<<set $questFlags.q_wildling_01_saved = (_choice is "intervene" or _choice is "offer_self")>>', resolve)
        self.assertIn('<<set $q_wildling_savedLoveGain = 25>>', resolve)
        self.assertIn('<<set _popLoss = 2>>', resolve)
        self.assertIn('<<set $quests[_qIndex].status = "complete">>', resolve)
        self.assertIn('<<set $quests[_qIndex].markerRevealed = false>>', resolve)
        second = self.body("Quest_WildlingSecond_06")
        for key, threshold, condition in (("love", 60, "_canWildlingLove"), ("obedience", 25, "_canWildlingObedience")):
            self.assertIn(f'setup.wildlingSecondQuest.chooseIntimacy("{key}")', second)
            self.assertIn(condition, second)
            self.assertIn(str(threshold), second)
        self.assertIn('setup.wildlingSecondQuest.chooseIntimacy("neutral")', second)

    def test_tutorial_choices_and_original_effects(self):
        tutorial = self.body("Quest_Tutorial")
        for key in ("deal", "attack", "absorb", "body"):
            self.assertIn(f'$tutorialOutcome = "{key}"', tutorial)
        self.assertEqual(tutorial.count('<<goto "Quest_Tutorial_Resolve">>'), 4)
        resolve = self.body("Quest_Tutorial_Resolve")
        for fragment in (
            '<<set _dFood = 4>>', '<<set _dRes  = 10>>', '<<set _dGoods = 4>>',
            '<<set _dZeal = -1>>', '<<set _dStab = 1>>',
            'setup.aspects.addPoints("influence", 2', 'setup.aspects.addPoints("hearth", -2',
        ):
            self.assertIn(fragment, resolve)
        for name, flag in (("Event_Tutorial_1", "$tutorialRelocationChoice"), ("Event_Tutorial_2", "$tutorialApproach")):
            self.assertIn(flag, self.body(name))
        self.assertIn('<<set $charisma += 1>>', self.body("Event_Tutorial_1"))

    def test_nomad_campfire_pairs_and_result_headings(self):
        expected = {
            "01": ("offer_food", "stand_ground"),
            "02": ("share_fire", "challenge_warrior"),
            "03": ("offer_gifts", "refuse_gifts"),
            "04": ("intervene_woman", "pay_for_safety"),
            "05": ("welcome_watch", "refuse_entry"),
            "06": ("feast_women", "take_place_self"),
            "07": ("trade_terms", "demand_respect"),
            "08": ("pay_tribute", "hide_stores"),
            "09": ("share_hunt", "drive_them_off"),
            "10": ("join_scouts", "drive_them_off"),
        }
        for number, actions in expected.items():
            name = f"Event_Major_NomadCampfire_{number}"
            with self.subTest(name=name):
                body = self.body(name)
                buttons = choices(body)
                self.assertEqual(len(buttons), 2)
                for (_, label, _), action in zip(buttons, actions):
                    result = f"{name}_{action}"
                    self.assertIn(f'setup.nomadCampfireEvents.apply(_entry, "{action}")', body)
                    self.assertIn(f'<<goto "{result}">>', body)
                    self.assertIn(f"<h2>{label}</h2>", self.body(result))

    def test_dynamic_nomad_name_and_existing_local_media(self):
        root = self.body("Event_Major_FemaleLove")
        self.assertIn('<<set _warriorName = _entry ? (_entry.nomadWarriorName ?? "Кадир") : "Кадир">>', root)
        self.assertIn('<<print _warriorName>>', root)
        self.assertEqual(
            choices(root),
            [("link", "Подойти и отвлечь воина на себя", "Event_Major_FemaleLove_NomadPlayer"),
             ("link", "Отступить: пусть кочевник решает, что делать с женщинами", "Event_Major_FemaleLove_NomadWomen")],
        )
        for filename in ("blowjobs fo black/bj5.webp", "anal black/tsfuck2.webm", "action ass/inspect.webp"):
            self.assertTrue((ROOT / filename).is_file(), filename)

    def test_wildling_and_outcast_ntr_keeps_original_outcomes(self):
        for name in ("Quest_WildlingSecond_06_Love", "Quest_WildlingSecond_06_Obedience",
                     "Event_Major_WildlingBath_Patient_5", "Mishan_Infiltration_Halona_3",
                     "Quest_q_valued_item_01_Secret", "Event_Major_HeartToHeart_Tumble"):
            with self.subTest(passage=name):
                body = self.body(name)
                self.assertRegex(body.lower(), r"кочев|воин")
                self.assertNotRegex(body.lower(), r"твой член|ты трахаешь|ты входишь в неё|ты входишь в нее")
        self.assertIn('<<button "Продолжить" "Quest_WildlingSecond_07">>', self.body("Quest_WildlingSecond_06_Love"))
        self.assertIn('<<button "Продолжить" "Quest_WildlingSecond_07">>', self.body("Quest_WildlingSecond_06_Obedience"))
        self.assertIn('heart_to_heart_done', self.body("Event_Major_HeartToHeart_TumbleEnd"))
        self.assertIn('q_valued_item_01_choice', self.body("Quest_q_valued_item_01"))

    def test_secondary_events_keep_checks_and_rewards(self):
        moon_first = self.body("Event_Major_MoonRite_FirstCheck")
        moon_final = self.body("Event_Major_MoonRite_FinalCheck")
        self.assertIn('<<set _dc = 8>>', moon_first)
        self.assertIn('<<set $zeal = Number($zeal ?? 0) - 3>>', moon_first)
        self.assertIn('<<set _dc = 13>>', moon_final)
        self.assertIn('<<set _zealGain = _success ? 13 : 5>>', moon_final)
        self.assertIn('<<goto "Event_Major_MoonRite_FinalCheck">>', moon_first)
        self.assertIn('<<set $pops += 5>>', self.body("Event_SmallTracks_Resolution"))
        self.assertIn('<<set $stability += 3>>', self.body("Event_SmallTracks_Resolution"))
        broken = self.body("Quest_BrokenChain_Conclusion")
        self.assertIn('<<set _result = setup.brokenChain.applyConclusion()>>', broken)
        self.assertIn('>+4</span>', broken)
        self.assertIn('>-5</span>', broken)
        for name in ("Event_Major_MoonRite_FirstCheck", "Event_Major_MoonRite_FinalCheck",
                     "Event_Major_WarOffering_Result", "Event_SmallTracks_Resolution",
                     "Event_Major_WhoSleepsBesideYou_Resolve", "Quest_BrokenChain_Conclusion"):
            with self.subTest(passage=name):
                self.assertRegex(self.body(name).lower(), r"кочев|воин")

    def test_ground_exploration_ntr_preserves_existing_actions(self):
        vela = self.body("Ground_Exploration_Vela")
        for action in ("oral", "vaginal", "anal"):
            self.assertIn(f'setup.groundExploration.chooseVelaAct("{action}")', vela)
        self.assertIn('setup.groundExploration.completeVelaEncounter()', vela)
        self.assertIn('setup.groundExploration.completeVesaIntimacy()', self.body("Ground_Exploration_Vesa_Intimacy"))
        self.assertIn('Engine.play("Ground_Exploration_VarokCompound_Search")', self.body("Ground_Exploration_VarokCompound_Quarters"))
        for name in ("Ground_Exploration_Vela", "Ground_Exploration_Vesa_Intimacy",
                     "Ground_Exploration_VarokCompound_Quarters"):
            with self.subTest(passage=name):
                self.assertRegex(self.body(name).lower(), r"кочев|воин")
                self.assertNotRegex(self.body(name).lower(), r"твой член|ты трахаешь|ты входишь в неё|ты входишь в нее")

    def test_revised_gallery_paths_exist_and_do_not_collide(self):
        expected = {
            "wildling_love_2": "anal black/InferiorSourSulphurbutterfly.mp4",
            "wildling_obedience_1": "action ass/ViceCoordinator4-1.mp4",
            "events_female_love_solo": "blowjobs/Jackoral_Fem.mp4",
            "events_moon_rite_first": "blowjobs/blowjob4.gif",
            "events_moon_rite_squirt": "cum/MrMorin_lunchblowbangfinish.jpg",
            "diplomacy_hidden_take": "blowjobs/Alicia_clubblowjob1.mp4",
            "diplomacy_hidden_sway": "group  bj/Alicia_worksex7.mp4",
            "diplomacy_tomaso_services_1": "group  bj/MrMorin_lunchblowbang2.mp4",
            "vela_oral": "blowjobs/Alicia_clubblowjob2.mp4",
        }
        for image_id, filename in expected.items():
            with self.subTest(image=image_id):
                self.assertTrue((ROOT / filename).is_file(), filename)
                self.assertRegex(self.source, rf'id: "{re.escape(image_id)}"[^\n]*src: "{re.escape(filename)}"')
                usages = [name for name, (_, body) in self.story.items() if filename in body]
                self.assertTrue(usages, filename)
                self.assertLessEqual(len(usages), 2, (filename, usages))


if __name__ == "__main__":
    unittest.main()
