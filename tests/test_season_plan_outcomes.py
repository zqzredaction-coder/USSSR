"""Season-plan mini outcomes: catalog, stable presentation and original mechanics."""

import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "public (1).html"
PLANS = {
    "gather_resources", "craft_stockpile", "hunt_great_game", "preserve_food",
    "hold_council", "interpret_omens", "breed", "organize_tribe", "scout_wilds",
    "relocate_camp", "seek_other_tribes", "train_hunters", "fortify_camp", "conceal_camp",
}


def between(source, start, end):
    begin = source.index(start)
    return source[begin:source.index(end, begin)]


class SeasonPlanOutcomeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = STORY.read_text(encoding="utf-8")
        cls.module = between(cls.source, "/* SEASON PLAN OUTCOMES START */", "/* SEASON PLAN OUTCOMES END */")
        cls.actions = between(cls.source, "setup.seasonPlan.actions = [", "setup.seasonPlan.getAction = function")
        cls.event_map = between(cls.source, "setup.seasonPlan.eventMap = {", "/* ===============================\n SEEK OTHER TRIBES")
        cls.apply = between(cls.source, "setup.seasonPlan.applySelectedPlans = function", "setup.seasonPlan.getTileYieldMultiplier = function")

    def node(self, script, with_handler=False):
        if not shutil.which("node"):
            self.skipTest("Node.js is not installed")
        preamble = r'''
const fs = require('fs');
const State = { variables: {} };
const setup = { seasonPlan: {}, eventEngine: {}, oldBones: {}, map: {} };
const data = JSON.parse(fs.readFileSync(0, 'utf8'));
new Function('setup', 'State', data.eventMap)(setup, State);
new Function('setup', 'State', data.module)(setup, State);
'''
        if with_handler:
            preamble += r'''
const calls = [];
const V = State.variables;
new Function('setup', 'State', data.actions)(setup, State);
setup.oldBones = { tryGatherDiscovery(){ calls.push('oldGather'); }, tryScoutPointOfInterest(){ calls.push('oldScout'); } };
setup.whiteAntler = { tryScoutRediscovery(){ calls.push('whiteScout'); }, tryHuntDiscovery(){ calls.push('whiteHunt'); } };
setup.hollowHill = { install(){ calls.push('hollowInstall'); }, tryScoutDiscovery(){ calls.push('hollowScout'); } };
setup.aspects = { applySeasonPlanDelta(id){ calls.push('aspect:'+id); return State.variables.aspectResult || null; }, getSeasonPlanGainMultiplier(){ return 1; } };
setup.player = { getEffectiveStat(){ return 4; } };
setup.map = { getTurn(){ return State.variables.turn; }, applyScoutReveal(a,b){ calls.push(['reveal',a,b]); }, getCurrentTileFeaturePlanMultiplier(){ return 1; } };
setup.eventEngine = { events: [], initializeNewEntry(entry){ entry.initialized = true; }, queueMajorEvent(){ calls.push('major'); } };
setup.seasonPlan.rollStatYieldBreakdown = (stat,min,max) => ({ base:min, stat:1, total:min+1 });
setup.seasonPlan.getTileYieldMultiplier = () => 1;
setup.seasonPlan.getPopYieldMultiplier = () => 1;
setup.seasonPlan.formatStatName = key => key;
setup.seasonPlan.formatEffectBreakdownLine = () => 'formatted';
setup.seasonPlan.tryMeetOtherTribe = () => { calls.push('meet'); return State.variables.contactResult; };
setup.foodStores = { applyPreservePlan(){ calls.push('preserve'); return { processed:3, gained:2, lost:1 }; } };
setup.raidV1 = { setPlayerDefenseFortified(value){ calls.push(['fortify',value]); } };
setup.effects = { has(){ return false; } };
setup.corruptSkull = { isActive(){ return false; }, tryQueueBleedingMajor(){ calls.push('bleeding'); } };
setup.turnEconomy = { calculateGatherResources(){ return { base:8, statBonus:2, total:10 }; }, calculateHuntFood(){ return { basePct:.30, strength:4, strengthPct:.08 }; }, huntFoodBasePct:.30 };
new Function('setup', 'State', data.apply)(setup, State);
function reset(planId, extra={}) {
  calls.length=0;
  State.variables = Object.assign({turn:8, pops:10, campX:3, campY:3, food:100, resources:100, goods:0, stability:0, zeal:0, energyMaxBase:2, energyMax:2, seasonPlanFlags:{[planId]:true}, eventQueue:[], turnGains:{food:{},resources:{},goods:{},pops:{},zeal:{},stability:{}}, firedEvents:{}, firedThisTurn:{normal:false,major:false}, eventCooldowns:{}, seasonPlanOutcomeRng:12345, seasonPlanOutcomeHistory:{[planId]:{bag:[0],last:0,catalogVersion:setup.seasonPlan.outcomeCatalogVersion}}},extra);
}
Math.random = () => .99;
'''
        data = {"module": self.module, "actions": self.actions, "eventMap": self.event_map, "apply": self.apply}
        result = subprocess.run(
            ["node", "-e", preamble + script], input=json.dumps(data, ensure_ascii=False), text=True,
            capture_output=True, cwd=ROOT,
        )
        if result.returncode:
            raise AssertionError(result.stderr)
        return json.loads(result.stdout)

    def test_latest_instruction_and_all_fourteen_plans_have_five_long_distinct_outcomes(self):
        instruction = (ROOT / "инструкция (2).md").read_text(encoding="utf-8")
        self.assertIn("сделай описание всех новых ивентов схожим с приведенным ниже референсами", instruction)
        self.assertIn("показывая превосходство кочевников", instruction)
        self.assertIn("это должно быть между строк", instruction)
        self.assertIn("роль рогоносца", instruction)
        result = self.node(r'''
const output={}; for(const [id,rows] of Object.entries(setup.seasonPlan.outcomes)) output[id]=rows.map(o=>({id:o.id,title:o.title,paragraphs:setup.seasonPlan.getOutcomeParagraphs(o),epilogue:setup.seasonPlan.outcomeEpilogues[o.id],success:o.success?setup.seasonPlan.getOutcomeParagraphs(o,{status:'success',tribeName:'Проверка'}):null,failure:o.failure?setup.seasonPlan.getOutcomeParagraphs(o,{status:'fail'}):null,art:setup.seasonPlan.outcomeArt[o.media]}));
console.log(JSON.stringify(output));''')
        self.assertEqual(set(result), PLANS)
        ids, titles, paragraphs, safe, adult, media_sources = [], [], [], set(), set(), []
        for plan, rows in result.items():
            self.assertEqual(len(rows), 5, plan)
            for row in rows:
                ids.append(row["id"]); titles.append(row["title"])
                self.assertEqual(len(row["paragraphs"]), 3, row["id"])
                self.assertTrue(row["epilogue"], row["id"])
                self.assertIn("женщ", row["epilogue"].lower(), row["id"])
                self.assertNotRegex(row["epilogue"].lower(), r"\b(?:хотят|хочет|желают|желает|обожают)\b", row["id"])
                self.assertIn(row["epilogue"], row["paragraphs"][-1], row["id"])
                self.assertGreaterEqual(len(" ".join(row["paragraphs"])), 550, row["id"])
                self.assertTrue(all(len(p) >= 100 for p in row["paragraphs"]), row["id"])
                paragraphs.extend(row["paragraphs"])
                if row["success"]:
                    self.assertEqual(len(row["success"]), 3)
                    self.assertIn("Проверка", row["success"][-1])
                    self.assertIn("без контакта", row["failure"][-1])
                    self.assertNotIn("{tribe}", row["success"][-1])
                    paragraphs.append(row["success"][-1])
                art = row["art"]
                media_path = (ROOT / art["src"]).resolve()
                self.assertTrue(media_path.is_relative_to(ROOT.resolve()), art["src"])
                self.assertTrue(media_path.is_file(), art["src"])
                self.assertIn(media_path.suffix.lower(), {".svg", ".gif", ".webp", ".png", ".jpg", ".jpeg", ".mp4", ".webm", ".m4v", ".ogg"}, art["src"])
                media_sources.append(art["src"])
                self.assertRegex(art["alt"], r"[А-Яа-яЁё]")
                self.assertGreater(len(art["alt"]), 15)
                (adult if art["nsfw"] else safe).add(plan)
                if art["src"].endswith(".svg"):
                    self.assertEqual(ET.parse(media_path).getroot().tag, "{http://www.w3.org/2000/svg}svg")
        self.assertEqual(len(ids), 70)
        self.assertEqual(len(media_sources), 70)
        self.assertEqual(len(set(media_sources)), 70, "Every new outcome must have its own distinct local media file")
        self.assertEqual(len(set(ids)), 70)
        self.assertEqual(len(set(titles)), 70)
        self.assertEqual(len(paragraphs), len(set(paragraphs)), "Narrative paragraphs must not be copy-pasted across outcomes")
        self.assertEqual(adult, PLANS)
        self.assertEqual(safe, PLANS - {"breed"})
        preserve = " ".join(result["preserve_food"][0]["paragraphs"]).lower()
        training = " ".join(result["train_hunters"][0]["paragraphs"]).lower()
        self.assertIn("африканские кочевники", preserve)
        self.assertIn("трах", preserve)
        self.assertIn("насмех", training)
        self.assertIn("отсос", training)
        self.assertIn("чтобы он ушёл", training)

    def test_bags_are_random_per_plan_without_repeats_and_persist(self):
        result = self.node(r'''
const all={}; for(const id of Object.keys(setup.seasonPlan.outcomes)) {
 const indices=[]; for(let i=0;i<18;i++) indices.push(setup.seasonPlan.chooseOutcome(id,{random:()=>.37}).index);
 all[id]=indices;
}
State.variables.seasonPlanOutcomeRng=12345; const snapshot=JSON.parse(JSON.stringify(State.variables));
const a=setup.seasonPlan.chooseOutcome('preserve_food'); const nextA=State.variables.seasonPlanOutcomeRng;
State.variables=JSON.parse(JSON.stringify(snapshot)); const b=setup.seasonPlan.chooseOutcome('preserve_food');
const invalid=setup.seasonPlan.chooseOutcome('not_a_plan');
console.log(JSON.stringify({all,seedA:nextA,seedB:State.variables.seasonPlanOutcomeRng,same:a.index===b.index,invalid}));''')
        for plan, indices in result["all"].items():
            for offset in (0, 6, 12):
                self.assertEqual(set(indices[offset:offset+6]), set(range(6)), plan)
            self.assertTrue(all(a != b for a, b in zip(indices, indices[1:])), plan)
        self.assertTrue(result["same"])
        self.assertEqual(result["seedA"], result["seedB"])
        self.assertIsNone(result["invalid"])

    def test_original_reports_are_selectable_and_keep_their_exact_text_and_titles(self):
        result = self.node(r'''
const originals={}; for(const id of Object.keys(setup.seasonPlan.outcomes)) {
 const catalog=setup.seasonPlan.getOutcomeCatalog(id); const original=catalog[catalog.length-1];
 State.variables={turn:8,seasonPlanOutcomeRng:12345,seasonPlanOutcomeHistory:{[id]:{bag:[5],last:5,catalogVersion:setup.seasonPlan.outcomeCatalogVersion}}};
 const entry={event:{id:'sp_test',title:setup.seasonPlan.eventMap[id]?.title || 'Контакт Сделано: Соседи'}};
 const selected=setup.seasonPlan.attachOutcome(entry,id,{status:'success',tribeName:'Соседи'});
 originals[id]={catalog:catalog.length,original,selected,entry,eventMap:setup.seasonPlan.eventMap[id] || null};
}
State.variables={turn:8,seasonPlanOutcomeRng:12345,seasonPlanOutcomeHistory:{gather_resources:{bag:[1,2],last:0}}};
const migrated=[]; for(let i=0;i<3;i++) migrated.push(setup.seasonPlan.chooseOutcome('gather_resources',{random:()=>.99}).index);
const migratedState=State.variables.seasonPlanOutcomeHistory.gather_resources;
const failures=[]; for(const title of ['Племена не найдены','Встреча не состоялась']) {
 State.variables.seasonPlanOutcomeHistory={seek_other_tribes:{bag:[5],last:5,catalogVersion:setup.seasonPlan.outcomeCatalogVersion}};
 const entry={event:{id:'sp_seek_fail',title}}; setup.seasonPlan.attachOutcome(entry,'seek_other_tribes',{status:'fail'}); failures.push({title:entry.event.title,text:entry.event.text});
}
console.log(JSON.stringify({originals,migrated,migratedState,failures}));''')
        self.assertEqual(set(result["originals"]), PLANS)
        for plan, row in result["originals"].items():
            self.assertEqual(row["catalog"], 6, plan)
            self.assertTrue(row["original"]["original"], plan)
            self.assertTrue(row["selected"]["original"], plan)
            self.assertTrue(row["entry"]["seasonPlanOriginal"], plan)
            self.assertTrue(row["entry"]["event"]["seasonPlanOriginal"], plan)
            self.assertEqual(row["selected"]["outcomeIndex"], 5, plan)
            if plan == "seek_other_tribes":
                self.assertEqual(row["entry"]["event"]["title"], "Контакт Сделано: Соседи")
                self.assertEqual(row["entry"]["event"]["text"], "")
                self.assertFalse(row["entry"]["event"]["img"])
            else:
                self.assertEqual(row["entry"]["event"]["title"], row["eventMap"]["title"], plan)
                self.assertEqual(row["entry"]["event"]["text"], row["eventMap"].get("text", ""), plan)
                if plan == "breed":
                    self.assertIn(row["entry"]["event"]["img"], row["eventMap"]["imgPool"])
                    self.assertTrue(row["entry"]["event"]["nsfwImg"])
                    self.assertEqual(row["entry"]["_imgChosen"], row["entry"]["event"]["img"])
                    self.assertEqual(row["entry"]["event"]["imgPool"], [row["entry"]["event"]["img"]])
                else:
                    self.assertFalse(row["entry"]["event"]["img"], plan)
        self.assertEqual(set(result["migrated"]), {1, 2, 5})
        self.assertEqual(result["migratedState"]["catalogVersion"], 2)
        self.assertEqual(result["failures"], [{"title": "Племена не найдены", "text": ""}, {"title": "Встреча не состоялась", "text": ""}])

    def test_presentation_is_fixed_and_does_not_consume_gameplay_random(self):
        result = self.node(r'''
State.variables={turn:8,seasonPlanOutcomeRng:12345,seasonPlanOutcomeHistory:{preserve_food:{bag:[0],last:0,catalogVersion:setup.seasonPlan.outcomeCatalogVersion},seek_other_tribes:{bag:[0],last:0,catalogVersion:setup.seasonPlan.outcomeCatalogVersion}}}; let globalCalls=0; Math.random=()=>{globalCalls++;throw Error('gameplay RNG consumed');};
const entry={event:{id:'sp_test',title:'Базовый заголовок'}}; const p=setup.seasonPlan.attachOutcome(entry,'preserve_food'); const snapshot=JSON.stringify(entry); const again=JSON.stringify(entry); const art=setup.seasonPlan.outcomeArt[setup.seasonPlan.outcomes.preserve_food[p.outcomeIndex].media];
const seek={event:{id:'sp_meet_tribe',title:'Контакт Сделано: Соседи'}}; setup.seasonPlan.attachOutcome(seek,'seek_other_tribes',{status:'success',tribeName:'Соседи'});
console.log(JSON.stringify({p,entry,seek,art,snapshot,again,globalCalls,seed:State.variables.seasonPlanOutcomeRng}));''')
        self.assertEqual(result["globalCalls"], 0)
        self.assertEqual(result["snapshot"], result["again"])
        event = result["entry"]["event"]
        self.assertEqual(event["text"], "\n\n".join(event["paragraphs"]))
        self.assertEqual(event["imgPool"], [event["img"]])
        self.assertEqual(result["entry"]["_imgChosen"], event["img"])
        self.assertEqual(event["img"], result["art"]["src"])
        self.assertEqual(event["imgAlt"], result["art"]["alt"])
        self.assertEqual(event["nsfwImg"], result["art"]["nsfw"])
        self.assertEqual(event["nsfwImgNew"], result["art"]["nsfw"])
        self.assertIn("Соседи", result["seek"]["event"]["text"])
        self.assertTrue(result["seed"])

    def test_apply_preserves_yields_timers_hooks_and_special_branches(self):
        result = self.node(r'''
const output={}; for(const planId of setup.seasonPlan.actions.map(a=>a.id)) {
 reset(planId); if(planId==='seek_other_tribes') State.variables.contactResult={status:'success',tribeName:'Соседи',tribeId:'npc_camp_1'};
 setup.seasonPlan.applySelectedPlans(); const V=State.variables; const entry=V.eventQueue.find(e=>e.seasonPlanId===planId);
 output[planId]={entry,calls:[...calls],V:{resources:V.resources,goods:V.goods,stability:V.stability,zeal:V.zeal,food:V.food,pendingRelocation:V.pendingRelocation,pendingCampMove:V.pendingCampMove,migrationMode:V.migrationMode,popGrowthBoostTurns:V.popGrowthBoostTurns,popGrowthBoostRate:V.popGrowthBoostRate,lastBreedTurn:V.lastBreedTurn,breedEffectUntilTurn:V.breedEffectUntilTurn,trainingEffectUntilTurn:V.trainingEffectUntilTurn,trainingMilBonus:V.trainingMilBonus,organizeEffectUntilTurn:V.organizeEffectUntilTurn,energyMax:V.energyMax,concealedCampUntilTurn:V.concealedCampUntilTurn,concealedCampPower:V.concealedCampPower,turnGains:V.turnGains}};
}
reset('seek_other_tribes',{contactResult:{status:'fail',reason:'Поблизости нет племён.'}}); setup.seasonPlan.applySelectedPlans(); const noNearby=State.variables.eventQueue[0];
reset('seek_other_tribes',{contactResult:{status:'fail',reason:'Поиск не обнаружил никаких контактов в этом сезоне.'}}); setup.seasonPlan.applySelectedPlans(); const failed=State.variables.eventQueue[0];
reset('relocate_camp',{pendingCampMove:{x:1,y:2},migrationMode:'old',aspectResult:{aspect:'hearth',label:'Очаг',delta:2}}); setup.seasonPlan.applySelectedPlans(); const relocation=State.variables.eventQueue[0];
console.log(JSON.stringify({output,noNearby,failed,relocation}));''', with_handler=True)
        self.assertEqual(set(result["output"]), PLANS)
        for plan, row in result["output"].items():
            entry = row["entry"]
            self.assertTrue(entry["initialized"], plan)
            self.assertEqual(entry["seasonPlanId"], plan)
            self.assertEqual(entry["event"]["seasonPlanOutcome"], entry["seasonPlanOutcome"])
            self.assertTrue(entry["event"]["text"], plan)
            self.assertTrue(entry["event"]["img"], plan)
            self.assertEqual(entry["type"], "normal")
            self.assertIn("aspect:" + plan, row["calls"])
        self.assertEqual(result["output"]["gather_resources"]["V"]["resources"], 110)
        self.assertEqual(result["output"]["craft_stockpile"]["V"]["goods"], 5)
        self.assertEqual(result["output"]["train_hunters"]["V"]["stability"], 2)
        self.assertEqual(result["output"]["train_hunters"]["V"]["trainingEffectUntilTurn"], 12)
        self.assertEqual(result["output"]["train_hunters"]["V"]["trainingMilBonus"], .5)
        self.assertEqual(result["output"]["hold_council"]["V"]["stability"], 5)
        self.assertEqual(result["output"]["interpret_omens"]["V"]["zeal"], 4)
        self.assertEqual(result["output"]["scout_wilds"]["V"]["resources"], 104)
        self.assertIn(["reveal", 2, 3], result["output"]["scout_wilds"]["calls"])
        self.assertIn("oldScout", result["output"]["scout_wilds"]["calls"])
        self.assertIn("hollowScout", result["output"]["scout_wilds"]["calls"])
        self.assertIn("whiteHunt", result["output"]["hunt_great_game"]["calls"])
        self.assertIn("bleeding", result["output"]["hunt_great_game"]["calls"])
        self.assertEqual(result["output"]["hunt_great_game"]["entry"]["effectBreakdowns"][0]["total"], 38)
        self.assertIn("preserve", result["output"]["preserve_food"]["calls"])
        self.assertEqual(result["output"]["preserve_food"]["entry"]["effectBreakdowns"][0]["kind"], "result")
        self.assertIn(["fortify", True], result["output"]["fortify_camp"]["calls"])
        self.assertEqual(result["output"]["organize_tribe"]["V"]["organizeEffectUntilTurn"], 10)
        self.assertEqual(result["output"]["organize_tribe"]["V"]["energyMax"], 3)
        self.assertEqual(result["output"]["conceal_camp"]["V"]["concealedCampUntilTurn"], 11)
        self.assertEqual(result["output"]["conceal_camp"]["V"]["concealedCampPower"], .52)
        breed = result["output"]["breed"]["V"]
        self.assertEqual((breed["popGrowthBoostTurns"], breed["popGrowthBoostRate"], breed["lastBreedTurn"], breed["breedEffectUntilTurn"]), (2, 1.25, 8, 9))
        seek = result["output"]["seek_other_tribes"]
        self.assertEqual(seek["entry"]["id"], "sp_meet_tribe")
        self.assertIn("Соседи", seek["entry"]["event"]["text"])
        self.assertEqual(seek["calls"].count("meet"), 1)
        self.assertEqual(result["noNearby"]["id"], "sp_seek_fail")
        self.assertTrue(result["noNearby"]["event"]["title"].startswith("Племена не найдены"))
        self.assertIn("без контакта", result["noNearby"]["event"]["text"])
        self.assertTrue(result["failed"]["event"]["title"].startswith("Встреча не состоялась"))
        relocation = result["output"]["relocate_camp"]
        self.assertTrue(relocation["V"]["pendingRelocation"])
        self.assertIsNone(relocation["V"]["pendingCampMove"])
        self.assertEqual(relocation["V"]["migrationMode"], "standard")
        self.assertEqual(relocation["V"]["stability"], 0)
        self.assertEqual(relocation["entry"]["id"], "sp_relocate")
        self.assertTrue(relocation["entry"]["resolved"])
        self.assertEqual(result["relocation"]["effectBreakdowns"][0]["kind"], "aspect")

    def test_event_feed_uses_fixed_media_and_paragraphs_without_changing_other_events(self):
        self.assertIn("if (ev.seasonPlanOutcome && ev.img)", self.source)
        self.assertIn('if (ev.seasonPlanOriginal) card.dataset.seasonOriginal = "true";', self.source)
        self.assertIn("ev.imgAlt || (ev.title", self.source)
        self.assertIn("if (Array.isArray(ev.paragraphs) && ev.paragraphs.length)", self.source)
        self.assertIn("paragraph.textContent = String(text || \"\");", self.source)
        self.assertIn(".event-text--season-plan p{ margin: 0 0 .72em; }", self.source)
        self.assertIn("setup.seasonPlan.applySelectedPlans();", self.source)
        self.assertIn("if (State.variables.pendingRelocation)", self.source)
        self.assertIn('Engine.play("Migration")', self.source)


if __name__ == "__main__":
    unittest.main()
