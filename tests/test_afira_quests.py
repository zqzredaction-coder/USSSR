"""Regression checks for Afira's two personal expeditions (standard library only)."""

import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "public (1).html"
PASSAGE = re.compile(r'<tw-passagedata\b[^>]*\bname="([^"]+)"[^>]*>(.*?)</tw-passagedata>', re.S)
WIVES = "q_afira_missing_wives_01"
SALT = "q_afira_salt_oath_01"


class AfiraQuestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = STORY.read_text(encoding="utf-8")
        cls.story = {match.group(1): html.unescape(match.group(2)) for match in PASSAGE.finditer(cls.source)}
        match = re.search(r"/\* AFIRA QUESTS START \*/(.*?)/\* AFIRA QUESTS END \*/", cls.source, re.S)
        if not match:
            raise AssertionError("Afira quest module missing")
        cls.module = match.group(1)

    def node(self, script):
        if not shutil.which("node"):
            self.skipTest("Node.js is not installed")
        harness = r'''
const fs = require('fs');
const State = { variables: {} };
const registry = { definitions:{}, eligibility:{}, accept:{}, decline:{},
  registerEligibility(id, fn){ this.eligibility[id]=fn; }, registerAcceptHandler(id, fn){ this.accept[id]=fn; }, registerDeclineHandler(id, fn){ this.decline[id]=fn; }, register(def){ this.definitions[def.id]=def; },
  getPendingOffer(npc){ return Object.values(this.definitions).filter(d=>d.npcId===npc && this.eligibility[d.eligibilityId]()).sort((a,b)=>b.priority-a.priority)[0] || null; }
};
const setup = { namedNpcQuestOffers: registry, storyHooks:{}, eventEngine:{ queueNormalEvent(ev, opts){ if(opts?.applyEffects && ev.effect) ev.effect(); return {id:ev.id,event:ev}; } }, map:{ isQuestTargetBlocked(x,y){ return (State.variables.blocked || []).some(p=>p[0]===x&&p[1]===y); } }, player:{ getStatForCheck(key){ return Number(State.variables.stats?.[key] ?? 0); } }, npcInteractions:{ applyBondDelta(id,npc,person,key,delta){ const current=Number(person?.[key] ?? npc?.[key] ?? 0); const next=Math.max(-100,Math.min(100,current+Number(delta||0))); if(person) person[key]=next; if(npc) npc[key]=next; return next; } } };
new Function('setup','State',fs.readFileSync(0,'utf8'))(setup,State);
const Q=setup.afiraQuests, W='q_afira_missing_wives_01', S='q_afira_salt_oath_01';
function reset(extra={}) { State.variables=Object.assign({turn:8,energy:5,food:50,pops:10,campX:3,campY:3,mapSize:8,quests:[],questFlags:{q_tutorial_end_complete:true,q_tutorial_end_completed_turn:6},firedEvents:{},trackedQuestIds:[],untrackedQuestIds:[],campNpcs:[{id:'npc_kael_wife',name:'Аифа',love:25,trust:25}],people:[{id:'npc_kael_wife',name:'Аифа',love:25,trust:25}],stats:{wisdom:8,strength:8,charisma:8}},extra); }
function unlock(id){ State.variables.questFlags[id+'_offer_unlocked']=true; }
function accept(id){ unlock(id); return Q.accept(id); }
function wivesAtCamp(){ reset(); accept(W); Q.start(W,{forceRoll:20}); }
function wivesAtChief(method='persuade_wives'){ wivesAtCamp(); Q.choose(W,method,{forceRoll:20}); }
function saltAtMarket(){ reset(); accept(S); Q.start(S); }
function saltAtOath(){ saltAtMarket(); Q.choose(S,'oath'); }
reset();
'''
        result = subprocess.run(["node", "-e", harness + script], input=self.module, text=True, capture_output=True, cwd=ROOT, check=True)
        return json.loads(result.stdout)

    def test_offers_use_existing_npc_and_unlock_like_kael(self):
        result = self.node(r'''
const before=Q.tryTriggerOffers(); const offer=registry.getPendingOffer(Q.NPC); const again=Q.tryTriggerOffers(); const flags=JSON.parse(JSON.stringify(State.variables.questFlags)); const npc=JSON.parse(JSON.stringify(Q.getNpc())); const known=JSON.parse(JSON.stringify(State.variables.npcKnownNames));
const gated=(()=>{reset({pops:5});return Q.canUnlock(W);})();
console.log(JSON.stringify({before,offer,again,gated,defs:Object.keys(registry.definitions),flags,npc,known}));''')
        self.assertEqual(len(result["before"]), 1)
        self.assertEqual(result["before"][0]["id"], "n_afira_missing_wives_notice")
        self.assertEqual(result["offer"]["npcId"], "npc_kael_wife")
        self.assertEqual(result["offer"]["questId"], WIVES)
        self.assertEqual(result["again"], [])
        self.assertFalse(result["gated"])
        self.assertEqual(set(result["defs"]), {"afira_missing_wives_offer", "afira_salt_oath_offer"})
        self.assertTrue(result["flags"][WIVES + "_offer_unlocked"])
        self.assertEqual(result["npc"]["name"], "Афира")
        self.assertTrue(result["known"]["npc_kael_wife"])

    def test_accept_places_nearby_marker_tracks_and_rejects_duplicates(self):
        result = self.node(r'''
reset({blocked:[[4,3],[2,3],[3,2],[3,4]]}); const first=accept(W); const q=Q.getQuest(W); const duplicate=Q.accept(W); const known=Q.isKnownTarget(q.targetX,q.targetY); const ordinary=Q.isKnownTarget(0,0); const target=Q.pickTarget(S);
console.log(JSON.stringify({first,q,duplicate,known,ordinary,target,tracked:State.variables.trackedQuestIds,untracked:State.variables.untrackedQuestIds}));''')
        self.assertTrue(result["first"]["ok"])
        quest = result["q"]
        self.assertEqual(quest["status"], "active")
        self.assertTrue(quest["markerRevealed"])
        self.assertEqual(quest["expeditionPassage"], "Quest_q_afira_missing_wives_01")
        self.assertEqual(quest["questCategory"], "side")
        self.assertEqual(max(abs(quest["targetX"] - 3), abs(quest["targetY"] - 3)), 1)
        self.assertFalse(result["duplicate"]["ok"])
        self.assertTrue(result["known"])
        self.assertFalse(result["ordinary"])
        self.assertIn(WIVES, result["tracked"])
        self.assertEqual(result["untracked"], [])
        self.assertNotEqual((quest["targetX"], quest["targetY"]), (result["target"]["x"], result["target"]["y"]))

    def test_wisdom_failure_retreat_and_retry_do_not_reroll_on_render(self):
        result = self.node(r'''
reset(); accept(W); const entry=Q.start(W,{forceRoll:1}); const first=JSON.parse(JSON.stringify(Q.getRun(W))); const firstCheck=JSON.parse(JSON.stringify(first.checks.trail)); const retreat=Q.choose(W,'retreat'); const retry=Q.start(W,{forceRoll:20}); const after=Q.getRun(W); const energy=State.variables.energy; const resume=Q.start(W,{forceRoll:1}); const view=Q.getView(W);
console.log(JSON.stringify({entry,first,firstCheck,retreat,retry,after,energy,resume,finalEnergy:State.variables.energy,mapMode:State.variables.mapSetOutActive,target:State.variables.afiraQuestMapTarget,view}));''')
        self.assertEqual(result["entry"], "Quest_q_afira_missing_wives_01")
        self.assertEqual(result["first"]["scene"], "patrol")
        self.assertEqual(result["firstCheck"]["ok"], False)
        self.assertEqual(result["retreat"], "Map")
        self.assertEqual(result["retry"], "Quest_q_afira_missing_wives_01")
        self.assertEqual(result["after"]["scene"], "camp")
        self.assertTrue(result["view"]["check"]["ok"])
        self.assertTrue(any("Афира" in paragraph and "тропе" in paragraph for paragraph in result["view"]["paragraphs"]))
        self.assertEqual(result["after"]["attempts"], 2)
        self.assertEqual(result["after"]["retreats"], 1)
        self.assertEqual(result["energy"], 3)
        self.assertEqual(result["resume"], "Quest_q_afira_missing_wives_01")
        self.assertEqual(result["finalEnergy"], 3)
        self.assertTrue(result["mapMode"])
        self.assertEqual(result["target"]["questId"], WIVES)

    def test_patrol_tolls_and_failed_persuasion_keep_hero_as_fallback(self):
        result = self.node(r'''
const out={}; for(const [key,roll] of [['hero_toll',null],['afira_toll',20],['afira_toll',1]]) { reset(); accept(W); Q.start(W,{forceRoll:1}); Q.choose(W,key,roll==null?{}:{forceRoll:roll}); const scene=Q.getRun(W).scene; const view=Q.getView(W); const check=view.check; Q.choose(W,'continue'); out[key+'_'+roll]={scene,check,next:Q.getRun(W).scene,media:view.media.src}; }
console.log(JSON.stringify(out));''')
        self.assertEqual(result["hero_toll_null"]["scene"], "hero_toll")
        self.assertEqual(result["afira_toll_20"]["scene"], "afira_toll")
        self.assertTrue(result["afira_toll_20"]["check"]["ok"])
        self.assertEqual(result["afira_toll_1"]["scene"], "hero_toll_failed")
        self.assertFalse(result["afira_toll_1"]["check"]["ok"])
        for row in result.values():
            self.assertEqual(row["next"], "camp")
            self.assertTrue((ROOT / row["media"]).is_file())

    def test_wives_persuasion_force_leave_and_failures(self):
        result = self.node(r'''
const out={}; for(const [key,roll] of [['persuade_wives',20],['force_wives',20],['persuade_wives',1],['force_wives',1],['leave_wives',null]]) { wivesAtCamp(); Q.choose(W,key,roll==null?{}:{forceRoll:roll}); const q=Q.getQuest(W), run=Q.getRun(W), view=Q.getView(W); out[key+'_'+roll]={scene:run.scene,status:q.status,marker:q.markerRevealed,expedition:q.expeditionPassage,check:view.check,reward:run.reward,method:run.wivesMethod,flags:State.variables.questFlags}; }
console.log(JSON.stringify(out));''')
        for key in ("persuade_wives_20", "force_wives_20"):
            self.assertEqual(result[key]["scene"], "chief")
            self.assertTrue(result[key]["check"]["ok"])
            self.assertEqual(result[key]["status"], "active")
        self.assertEqual(result["persuade_wives_20"]["method"], "persuade")
        self.assertEqual(result["force_wives_20"]["method"], "force")
        for key in ("persuade_wives_1", "force_wives_1"):
            row = result[key]
            self.assertEqual(row["scene"], "wives_failed")
            self.assertEqual(row["status"], "failed")
            self.assertFalse(row["marker"])
            self.assertEqual(row["expedition"], "")
            self.assertFalse(row["check"]["ok"])
        left = result["leave_wives_null"]
        self.assertEqual(left["scene"], "wives_left")
        self.assertEqual(left["status"], "complete")
        self.assertLess(left["reward"]["love"], 0)
        self.assertLess(left["reward"]["trust"], 0)
        self.assertTrue(left["flags"][WIVES + "_complete"])

    def test_chief_outcomes_rewards_once_and_betrayal_is_not_success(self):
        result = self.node(r'''
const out={}; for(const [key,roll] of [['serve_camp',null],['breakthrough',20],['breakthrough',1],['leave_afira',null]]) { wivesAtChief(); Q.choose(W,key,roll==null?{}:{forceRoll:roll}); const q=Q.getQuest(W), run=Q.getRun(W), before=JSON.stringify(run.reward); Q.start(W); Q.finish(W,Q.scenes.wives[run.scene]); out[key+'_'+roll]={scene:run.scene,status:q.status,success:q.success,reward:run.reward,stable:before===JSON.stringify(run.reward),person:Q.getNpc(),tracked:State.variables.trackedQuestIds}; }
console.log(JSON.stringify(out));''')
        for key in ("serve_camp_null", "breakthrough_20"):
            row = result[key]
            self.assertEqual(row["status"], "complete")
            self.assertTrue(row["success"])
            self.assertEqual(row["reward"], {"love": 15, "trust": 20})
            self.assertEqual(row["person"]["love"], 40)
            self.assertEqual(row["person"]["trust"], 45)
        self.assertEqual(result["breakthrough_1"]["status"], "failed")
        self.assertFalse(result["breakthrough_1"]["success"])
        betrayal = result["leave_afira_null"]
        self.assertEqual(betrayal["status"], "complete")
        self.assertFalse(betrayal["success"])
        self.assertEqual(betrayal["reward"], {"love": -8, "trust": -12})
        for row in result.values():
            self.assertTrue(row["stable"])
            self.assertNotIn(WIVES, row["tracked"])

    def test_second_unlocks_after_first_resolution_even_if_first_failed(self):
        result = self.node(r'''
reset(); accept(W); Q.start(W,{forceRoll:20}); Q.choose(W,'leave_wives'); const resolvedTurn=State.variables.turn; const early=Q.canUnlock(S); State.variables.turn=resolvedTurn+2; const queued=Q.tryTriggerOffers(); const offer=registry.getPendingOffer(Q.NPC); const accepted=Q.accept(S); const q=Q.getQuest(S);
console.log(JSON.stringify({early,queued,offer,accepted,q,flags:State.variables.questFlags}));''')
        self.assertFalse(result["early"])
        self.assertEqual(len(result["queued"]), 1)
        self.assertEqual(result["queued"][0]["id"], "n_afira_salt_oath_notice")
        self.assertEqual(result["offer"]["questId"], SALT)
        self.assertTrue(result["accepted"]["ok"])
        self.assertEqual(result["q"]["name"], "Клятва соли")
        self.assertEqual(result["q"]["expeditionPassage"], "Quest_q_afira_salt_oath_01")
        self.assertTrue(result["flags"][SALT + "_offer_unlocked"])

    def test_decline_or_failure_of_first_unlocks_second_after_two_turns(self):
        result = self.node(r'''
const out={}; for(const mode of ['decline','failure']) { reset(); unlock(W); if(mode==='decline') Q.decline(W); else { accept(W); Q.start(W,{forceRoll:20}); Q.choose(W,'persuade_wives',{forceRoll:1}); } const flags=Q.flags(); const early=Q.canUnlock(S); State.variables.turn=10; const late=Q.canUnlock(S); const queued=Q.tryTriggerOffers().map(e=>e.id); out[mode]={early,late,queued,flags:JSON.parse(JSON.stringify(flags))}; }
console.log(JSON.stringify(out));''')
        for mode, row in result.items():
            self.assertFalse(row["early"], mode)
            self.assertTrue(row["late"], mode)
            self.assertEqual(row["queued"], ["n_afira_salt_oath_notice"], mode)
            self.assertTrue(row["flags"][SALT + "_offer_unlocked"], mode)
        self.assertTrue(result["decline"]["flags"][WIVES + "_refused"])
        self.assertTrue(result["failure"]["flags"][WIVES + "_failed"])

    def test_no_energy_does_not_start_or_consume_a_new_attempt(self):
        result = self.node(r'''
reset({energy:0}); accept(W); const target=Q.start(W); const run=Q.getRun(W); console.log(JSON.stringify({target,run,energy:State.variables.energy}));''')
        self.assertEqual(result["target"], "Hub_1")
        self.assertEqual(result["run"]["scene"], "")
        self.assertEqual(result["run"]["attempts"], 0)
        self.assertEqual(result["energy"], 0)

    def test_second_quest_market_checks_and_oath_paths(self):
        result = self.node(r'''
const out={}; for(const [key,roll] of [['negotiate',20],['steal',20],['negotiate',1],['steal',1]]) { saltAtMarket(); Q.choose(S,key,{forceRoll:roll}); const run=Q.getRun(S), q=Q.getQuest(S), view=Q.getView(S); out[key+'_'+roll]={scene:run.scene,status:q.status,success:q.success,check:view.check,reward:run.reward,salt:run.saltRecovered}; }
for(const [key,roll] of [['hero_only',null],['afira_join',20],['afira_join',1]]) { saltAtOath(); Q.choose(S,key,roll==null?{}:{forceRoll:roll}); const run=Q.getRun(S), q=Q.getQuest(S); out[key+'_'+roll]={scene:run.scene,status:q.status,success:q.success,reward:run.reward,salt:run.saltRecovered}; }
for(const key of ['abandon','leave']) { saltAtMarket(); Q.choose(S,'steal',{forceRoll:1}); Q.choose(S,key); const run=Q.getRun(S), q=Q.getQuest(S); out[key]={scene:run.scene,status:q.status,success:q.success,reward:run.reward,salt:run.saltRecovered}; }
console.log(JSON.stringify(out));''')
        for key in ("negotiate_20", "steal_20", "hero_only_null", "afira_join_20", "afira_join_1"):
            row = result[key]
            self.assertEqual(row["status"], "complete", key)
            self.assertTrue(row["success"], key)
            self.assertTrue(row["salt"], key)
            self.assertGreater(row["reward"]["love"], 0, key)
            self.assertGreater(row["reward"]["trust"], 0, key)
        for key in ("negotiate_1", "steal_1"):
            self.assertEqual(result[key]["scene"], "caught")
            self.assertFalse(result[key]["check"]["ok"])
        self.assertEqual(result["abandon"]["status"], "failed")
        self.assertEqual(result["leave"]["status"], "failed")
        self.assertLess(result["abandon"]["reward"]["trust"], 0)

    def test_identity_migration_keeps_one_npc_and_old_aliases(self):
        result = self.node(r'''
reset({npcRevealedName:{npc_kael_wife:'Аифа'},npcKnownNames:{npc_kael_wife:true}}); Q.normalizeIdentity(); console.log(JSON.stringify({camp:State.variables.campNpcs,people:State.variables.people,revealed:State.variables.npcRevealedName}));''')
        self.assertEqual(len(result["camp"]), 1)
        self.assertEqual(len(result["people"]), 1)
        for entry in (result["camp"][0], result["people"][0]):
            self.assertEqual(entry["id"], "npc_kael_wife")
            self.assertEqual(entry["name"], "Афира")
            self.assertIn("Аифа", entry["aliases"])
            self.assertIn("Афина", entry["aliases"])
        self.assertEqual(result["revealed"]["npc_kael_wife"], "Афира")

    def test_all_scenes_have_local_media_and_passages_use_original_macros(self):
        result = self.node(r'''console.log(JSON.stringify(Q.scenes));''')
        self.assertEqual(set(result), {"wives", "salt"})
        all_media = []
        for key, scenes in result.items():
            kinds = set()
            for scene_id, scene in scenes.items():
                with self.subTest(quest=key, scene=scene_id):
                    media = scene["media"]
                    self.assertIn(media["kind"], {"cinematic", "nsfw"})
                    kinds.add(media["kind"])
                    self.assertTrue((ROOT / media["src"]).is_file(), media["src"])
                    self.assertRegex(media["alt"], r"[А-Яа-яЁё]")
                    self.assertGreater(len(media["alt"]), 15)
                    self.assertTrue(scene["actions"])
                    self.assertGreaterEqual(len(scene["paragraphs"]), 2)
                    all_media.append(media["src"])
                    if media["src"].endswith(".svg"):
                        self.assertEqual(ET.parse(ROOT / media["src"]).getroot().tag, "{http://www.w3.org/2000/svg}svg")
            self.assertEqual(kinds, {"cinematic", "nsfw"})
        self.assertEqual(len(set(all_media)), len(all_media), "Every Afira scene should use distinct local media")
        for quest in (WIVES, SALT):
            passage = self.story["Quest_" + quest]
            self.assertIn('setup.afiraQuests.start("' + quest + '")', passage)
            self.assertIn('setup.afiraQuests.getView("' + quest + '")', passage)
            self.assertIn('<<nsfwimgnew _afiraView.media.src _afiraView.media.alt>>', passage)
            self.assertIn('<<cgimg _afiraView.media.src _afiraView.media.alt>>', passage)
            self.assertIn('<<if _afiraParagraph is 1 and _afiraView.media>>', passage)
            self.assertIn('<<button _afiraAction.markup>>', passage)
            self.assertIn('<<goto _afiraTarget>>', passage)
            self.assertIn('<div class="hub-textbox">', passage)
        self.assertIn('setup.afiraQuests?.isKnownTarget?.(Number(x), Number(y))', self.source)
        self.assertIn('setup.storyHooks.tryTriggerAfiraQuestOffers?.();', self.source)
        self.assertIn(':passagestart.afiraQuestIdentity :saverestore.afiraQuestIdentity', self.source)
        self.assertIn('setup.afiraQuests?.pickTarget?.(questId)', self.source)
        self.assertIn('q_afira_missing_wives_01: "side"', self.source)
        self.assertIn('q_afira_salt_oath_01: "side"', self.source)

    def test_instruction_is_latest_and_uses_same_narrative_scroll(self):
        instruction = (ROOT / "инструкция (2).md").read_text(encoding="utf-8")
        self.assertIn("Пропавшие женщины", instruction)
        self.assertIn("Афира", instruction)
        self.assertIn("все сцены с медиафайлами", instruction)
        self.assertNotIn("Теперь во вкладки другие племена", instruction)
        for name in ("Quest_q_afira_missing_wives_01", "Quest_q_afira_salt_oath_01"):
            match = re.search(r'<tw-passagedata\b[^>]*\bname="' + re.escape(name) + r'"[^>]*\btags="([^"]+)"', self.source)
            self.assertIsNotNone(match)
            self.assertEqual(set(match.group(1).split()), {"tribal", "hideUIscroll", "storyScroll", "woods"})
        self.assertIn('body[data-ui-passage^="Quest_q_afira_"] #passages .hub-textbox > p{ margin: 0 0 3.8em !important; }', self.source)
        self.assertIn('url("images/ui/interface/african_nomads/scroll-edge.svg")', self.source)


if __name__ == "__main__":
    unittest.main()
