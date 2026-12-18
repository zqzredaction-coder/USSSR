"""Raid end-round availability and resolution regressions."""

import json
from pathlib import Path
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "public (1).html"


def between(source, start, end):
    begin = source.index(start)
    return source[begin:source.index(end, begin)]


class RaidEndRoundTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = STORY.read_text(encoding="utf-8")
        cls.functions = "\n".join([
            between(
                source,
                "setup.raidV1.resolveDirectedMomentum = function (state, attacks) {",
                "setup.raidV1.applyDirectedMomentumToHit = function",
            ),
            between(
                source,
                "setup.raidV1.endRoundWithShowcase = function (state) {",
                "setup.raidV1.usePowerWithShowcase = function",
            ),
            between(
                source,
                "setup.raidV1.handleBattleAction = function (state, command, lane) {",
                "setup.raidV1.resolveSupportAttack = function",
            ),
            between(
                source,
                "setup.raidV1.handleDialogAction = function (state, index) {",
                "setup.raidV1.maybeOpenNextDialog = function",
            ),
            between(
                source,
                "setup.raidV1.canUseCommand = function (state, command, lane) {",
                "setup.raidV1.selectLane = function",
            ),
        ])

    def node(self, script):
        if not shutil.which("node"):
            self.skipTest("Node.js is not installed")
        harness = r'''
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf8'));
const calls = [];
const setup = {
  ruNoun: (noun, count) => String(count) + ' ' + noun,
  raidV1: {
    lanes: ['left', 'center', 'right'],
    getCommandCounterWinner(friendlyOrder, enemyOrder) {
      const counters = { push: 'rally', hold: 'push', rally: 'hold' };
      if (!counters[friendlyOrder] || !counters[enemyOrder] || friendlyOrder === enemyOrder) return '';
      if (counters[friendlyOrder] === enemyOrder) return 'friendly';
      if (counters[enemyOrder] === friendlyOrder) return 'enemy';
      return '';
    },
    getLaneMomentum(state, lane) { return Number(state.laneMomentum[lane] || 0); },
    shiftLaneMomentumForCounter(state, lane, winner) {
      const current = Number(state.laneMomentum[lane] || 0);
      const next = winner === 'friendly' ? current + (current < 0 ? 2 : 1) : current - (current > 0 ? 2 : 1);
      state.laneMomentum[lane] = Math.max(-3, Math.min(3, next));
      return state.laneMomentum[lane];
    },
    resetLaneMomentum(state, lane) { state.laneMomentum[lane] = 0; },
    decayLaneMomentum(state, lane) { state.laneMomentum[lane] = 0; },
    queueCounterDialog(state, lane, winner, before, after, details) {
      calls.push({ type: 'counter', lane, winner, before, after, details });
    },
    pushLog(state, text) { state.log.push(String(text)); },
    getLaneLabel(lane) { return lane; },
    getRoleLabelForSide(state, side) { return side; },
    getRoundLeaderShowcaseAction() { return null; },
    getWithdrawBlockReason() { return ''; },
    buildEndRoundConfirmDialog() {
      return {
        title: 'Confirm end of round',
        buttons: [
          { label: 'Keep planning', action: { type: 'close' } },
          { label: 'Confirm', action: { type: 'battle_command', command: 'end_round', lane: 'selected' } }
        ]
      };
    },
    closeActiveDialog(state, callback) {
      state.activeDialog = null;
      if (typeof callback === 'function') callback();
      return true;
    },
    openDialog(state, dialog) {
      state.activeDialog = dialog;
      calls.push({ type: 'dialog', title: dialog.title });
      return true;
    },
    routeAfterBattleResolution(state) { calls.push({ type: 'route', round: state.round }); }
  }
};
const State = { variables: {} };
const Engine = { show() {}, play() {} };
const Dialog = { close() {} };
new Function('setup', 'State', 'Engine', 'Dialog', data.functions)(setup, State, Engine, Dialog);
'''
        result = subprocess.run(
            ["node", "-e", harness + script],
            input=json.dumps({"functions": self.functions}),
            text=True,
            capture_output=True,
            cwd=ROOT,
            check=True,
        )
        return json.loads(result.stdout)

    def test_end_round_is_available_with_zero_cp_only_while_round_is_open(self):
        result = self.node(r'''
const state = { outcome: '', roundOpen: true, commandPoints: 0, selectedLane: 'center', lanes: { center: {} } };
const atZero = setup.raidV1.canUseCommand(state, 'end_round', 'center');
state.roundOpen = false;
const whileClosed = setup.raidV1.canUseCommand(state, 'end_round', 'center');
state.roundOpen = true;
state.outcome = 'victory';
const afterOutcome = setup.raidV1.canUseCommand(state, 'end_round', 'center');
console.log(JSON.stringify({ atZero, whileClosed, afterOutcome }));''')
        self.assertTrue(result["atZero"])
        self.assertFalse(result["whileClosed"])
        self.assertFalse(result["afterOutcome"])

    def test_zero_cp_button_runs_counter_resolution_and_advances_round(self):
        result = self.node(r'''
const friendly = { id: 'friendly-1', label: 'Friendly line', order: 'push' };
const enemy = { id: 'enemy-1', label: 'Enemy line', order: 'hold' };
const state = {
  outcome: '', roundOpen: true, commandPoints: 0, round: 1, activeDialog: null,
  selectedLane: 'center', lanes: {
    left: { friendly: null, enemy: null },
    center: { friendly, enemy },
    right: { friendly: null, enemy: null }
  },
  laneMomentum: { left: 0, center: 0, right: 0 }, log: []
};
const attacks = [
  { side: 'friendly', lane: 'center', targetLane: 'center', bandId: friendly.id, targetBandId: enemy.id, band: friendly, targetBand: enemy },
  { side: 'enemy', lane: 'center', targetLane: 'center', bandId: enemy.id, targetBandId: friendly.id, band: enemy, targetBand: friendly }
];
setup.raidV1.endRound = function (battle) {
  calls.push({ type: 'endRound', round: battle.round });
  setup.raidV1.resolveDirectedMomentum(battle, attacks);
  battle.roundOpen = false;
  battle.round += 1;
  battle.commandPoints = 2;
  battle.roundOpen = true;
};
const enabled = setup.raidV1.canUseCommand(state, 'end_round', state.selectedLane);
const handled = setup.raidV1.handleBattleAction(state, 'end_round', state.selectedLane);
console.log(JSON.stringify({
  enabled, handled, round: state.round, commandPoints: state.commandPoints,
  roundOpen: state.roundOpen, activeDialog: !!state.activeDialog,
  momentum: state.laneMomentum, calls
}));''')
        self.assertTrue(result["enabled"])
        self.assertTrue(result["handled"])
        self.assertEqual(result["round"], 2)
        self.assertEqual(result["commandPoints"], 2)
        self.assertTrue(result["roundOpen"])
        self.assertFalse(result["activeDialog"])
        self.assertEqual(result["momentum"]["center"], -1)
        self.assertEqual(
            [call for call in result["calls"] if call["type"] == "counter"],
            [{
                "type": "counter", "lane": "center", "winner": "enemy",
                "before": 0, "after": -1, "details": "Авторы: Enemy line."
            }],
        )
        self.assertEqual(
            [call["type"] for call in result["calls"] if isinstance(call, dict)],
            ["endRound", "counter", "route"],
        )

    def test_unspent_cp_requires_confirmation_then_resolves_round(self):
        result = self.node(r'''
const state = { outcome: '', roundOpen: true, commandPoints: 1, round: 1, activeDialog: null, selectedLane: 'center', lanes: { center: {} } };
setup.raidV1.endRound = function (battle) {
  calls.push({ type: 'endRound', round: battle.round });
  battle.roundOpen = false;
  battle.round += 1;
  battle.commandPoints = 2;
  battle.roundOpen = true;
};
const enabled = setup.raidV1.canUseCommand(state, 'end_round', 'center');
const handled = setup.raidV1.handleBattleAction(state, 'end_round', 'center');
const beforeConfirm = { round: state.round, commandPoints: state.commandPoints, title: state.activeDialog.title };
const confirmed = setup.raidV1.handleDialogAction(state, 1);
console.log(JSON.stringify({ enabled, handled, beforeConfirm, confirmed, round: state.round, commandPoints: state.commandPoints, activeDialog: !!state.activeDialog, calls }));''')
        self.assertTrue(result["enabled"])
        self.assertTrue(result["handled"])
        self.assertEqual(
            result["beforeConfirm"],
            {"round": 1, "commandPoints": 1, "title": "Confirm end of round"},
        )
        self.assertTrue(result["confirmed"])
        self.assertEqual(result["round"], 2)
        self.assertEqual(result["commandPoints"], 2)
        self.assertFalse(result["activeDialog"])
        self.assertEqual(
            result["calls"],
            [
                {"type": "dialog", "title": "Confirm end of round"},
                {"type": "endRound", "round": 1},
                {"type": "route", "round": 2},
            ],
        )


if __name__ == "__main__":
    unittest.main()
