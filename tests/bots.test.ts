import { describe, expect, it } from 'vitest';
import { createGame, dispatch } from '../src/shared';
import type { GameState } from '../src/shared';
import { chooseBotAction, noteBotEvents } from '../src/server/bots/brain';
import { runLadder, simulateGame } from '../src/server/bots/sim';
import {
  DEFAULT_TIER, TAKEOVER_TIER, TIER_IDS, normalizeTier, personalityOf, spendThreshold, tierFromDifficulty, tierLabel, tierProfile
} from '../src/server/bots/tiers';
import { createLobbyPlayer } from '../src/server/rooms';
import { gameRegistry } from '../src/server/runtime';

describe('bot tiers (data)', () => {
  it('has Main, Secondary and Overload, with Main as the default', () => {
    expect(TIER_IDS).toEqual(['main', 'secondary', 'overload']);
    expect(DEFAULT_TIER).toBe('main');
    expect(tierLabel('overload')).toBe('Overload');
  });

  it('scales up: less noise and blunders, more planning, faster thinking', () => {
    const [m, s, o] = TIER_IDS.map(tierProfile);
    expect(m.placementNoise).toBeGreaterThan(s.placementNoise);
    expect(s.placementNoise).toBeGreaterThan(o.placementNoise);
    expect(m.blunderChance).toBeGreaterThan(s.blunderChance);
    expect(s.blunderChance).toBeGreaterThanOrEqual(o.blunderChance);
    expect(m.lookahead).toBeLessThan(s.lookahead);
    expect(s.lookahead).toBeLessThan(o.lookahead);
    expect(m.thinkDelay).toBeGreaterThan(s.thinkDelay);
    expect(s.thinkDelay).toBeGreaterThan(o.thinkDelay);
    // Only Overload reads hidden information or coordinates.
    expect(m.info).toBe('public');
    expect(o.info).toBe('full');
    expect(m.coordination || s.coordination).toBe(false);
    expect(o.coordination).toBe(true);
  });

  it('parses tier names and treats unknown difficulties as the takeover tier', () => {
    expect(normalizeTier('Overload')).toBe('overload');
    expect(normalizeTier(' main ')).toBe('main');
    expect(normalizeTier('ADVANCED HARD')).toBeNull();
    expect(normalizeTier(undefined)).toBeNull();
    expect(tierFromDifficulty('ADVANCED HARD')).toBe(TAKEOVER_TIER);
    expect(tierFromDifficulty(null)).toBe(TAKEOVER_TIER);
    expect(tierFromDifficulty('Main')).toBe('main');
  });

  it('keeps the spend threshold below the discard limit and scales with it', () => {
    for (const id of TIER_IDS) {
      for (const limit of [3, 7, 20, 50]) {
        const t = spendThreshold(tierProfile(id), limit);
        expect(t).toBeGreaterThanOrEqual(2);
        expect(t).toBeLessThanOrEqual(limit);
      }
    }
    // Main hoards up to the limit, Overload spends well before it.
    expect(spendThreshold(tierProfile('main'), 7)).toBe(7);
    expect(spendThreshold(tierProfile('overload'), 7)).toBeLessThan(spendThreshold(tierProfile('secondary'), 7));
    expect(spendThreshold(tierProfile('overload'), 50)).toBeGreaterThan(spendThreshold(tierProfile('overload'), 20));
  });

  it('gives a bot the same personality every time', () => {
    expect(personalityOf('bot_1')).toBe(personalityOf('bot_1'));
  });

  it('puts the chosen tier on a new lobby bot, and nothing on a human', () => {
    expect(createLobbyPlayer('b1', 'Bot', 1, true, 'overload').difficulty).toBe('Overload');
    expect(createLobbyPlayer('b2', 'Bot', 1, true).difficulty).toBe('Main');
    expect(createLobbyPlayer('h1', 'Human', 0, false).difficulty).toBeNull();
  });
});

describe('bot tiers (play)', () => {
  for (const preset of ['standard', 'goldRush', 'fogIsland', 'archipelago']) {
    it(`${preset}: a mixed table of all three tiers plays to a winner with no rejected actions`, () => {
      for (const seed of [1, 2]) {
        const r = simulateGame({ seed, players: 4, preset, tiers: ['main', 'secondary', 'overload', 'main'] });
        expect(r.error, `seed ${seed}: ${r.error}`).toBeNull();
        expect(r.finished).toBe(true);
        expect(r.winnerTier).not.toBeNull();
      }
    }, 180_000);
  }

  it('every tier alone finishes a 3-player game', () => {
    for (const tier of TIER_IDS) {
      const r = simulateGame({ seed: 5, players: 3, tiers: [tier] });
      expect(r.error, `${tier}: ${r.error}`).toBeNull();
      expect(r.finished).toBe(true);
    }
  }, 180_000);

  it('is deterministic for the same seed and tiers', () => {
    const opts = { seed: 11, players: 3, tiers: ['main', 'secondary', 'overload'] };
    const a = simulateGame(opts);
    const b = simulateGame(opts);
    expect(a.turns).toBe(b.turns);
    expect(a.steps).toBe(b.steps);
    expect(a.winner).toBe(b.winner);
  }, 180_000);

  it('handles odd rules: low win target, big discard limit, tiny bank', () => {
    for (const rules of [
      { vpToWin: 5 },
      { discardLimit: 30, vpToWin: 12 },
      { bankPerResource: 6 }
    ]) {
      const r = simulateGame({ seed: 4, players: 4, rules, tiers: ['main', 'secondary', 'overload'] });
      expect(r.error, `${JSON.stringify(rules)}: ${r.error}`).toBeNull();
      expect(r.finished).toBe(true);
    }
  }, 180_000);

  it('stays fast on a big board', () => {
    const r = simulateGame({
      seed: 8, players: 4, rules: { boardRadius: 8, maxPlayers: 4, vpToWin: 8 }, tiers: ['main', 'secondary', 'overload']
    });
    expect(r.error).toBeNull();
    expect(r.finished).toBe(true);
    // Loose ceiling: the point is to catch a decision that scans the whole board every time.
    expect(r.decisionMs.max).toBeLessThan(5000);
  }, 300_000);

  it('runLadder reports a win for some tier in every finished game', () => {
    const res = runLadder({ seeds: [1, 2, 3, 4, 5, 6], players: 3 });
    expect(res.errors).toEqual([]);
    expect(res.finished).toBe(res.games);
    const wins = res.winsByTier.main + res.winsByTier.secondary + res.winsByTier.overload;
    expect(wins).toBe(res.finished);
  }, 300_000);

  it('records structured AI bot training telemetry logs with final rewards when recordTrainingLog is enabled', () => {
    const r = simulateGame({
      seed: 19,
      players: 3,
      tiers: ['main', 'secondary', 'overload'],
      recordTrainingLog: true
    });
    expect(r.error).toBeNull();
    expect(r.finished).toBe(true);
    expect(r.trainingLog).toBeDefined();
    expect(r.trainingLog!.steps.length).toBeGreaterThan(20);
    expect(r.trainingLog!.outcome?.winnerId).toBe(r.winner);
    const winningStep = r.trainingLog!.steps.find(s => s.state.actorId === r.winner);
    expect(winningStep).toBeDefined();
    expect(r.trainingLog!.outcome?.rewardByPlayer[r.winner!]).toBe(1);
  }, 180_000);
});

describe('Main bot trading (active but smart)', () => {
  const fixedRand = () => 0.5;

  /** Builds a deterministic 3-player game in main phase with 1 human (h1) and 2 Main bots (b1, b2), each owning a placed settlement + road. */
  function setupMainPhaseGame() {
    const reg = gameRegistry();
    const g = createGame(reg, {
      seed: 42,
      players: [
        { id: 'b1', name: 'MainBot 1', isBot: true, difficulty: 'Main' },
        { id: 'h1', name: 'Human', isBot: false, difficulty: null },
        { id: 'b2', name: 'MainBot 2', isBot: true, difficulty: 'Main' }
      ]
    });
    // Place valid non-adjacent settlements + connected roads so each player has build plans (city, settlement, road, dev).
    const verts = g.board.vertices.filter(v => v.hexIds.length >= 2 && !v.port);
    const chosen: number[] = [];
    for (const v of verts) {
      if (chosen.every(c => !v.adjacentVertices.includes(c) && v.id !== c)) {
        chosen.push(v.id);
        if (chosen.length === 3) break;
      }
    }
    g.players.forEach((p, idx) => {
      const vId = chosen[idx];
      g.board.vertices[vId].piece = { type: 'settlement', owner: p.id };
      p.pieces.settlement = Math.max(0, (p.pieces.settlement || 5) - 1);
      const edge = g.board.edges.find(e => e.v1 === vId || e.v2 === vId)!;
      edge.piece = { type: 'road', owner: p.id };
      p.pieces.road = Math.max(0, (p.pieces.road || 15) - 1);
      p.resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    });
    g.phase = 'main';
    g.turn = g.players.findIndex(p => p.id === 'b1');
    g.turnCount = 5;
    const b1 = g.players.find(p => p.id === 'b1')!;
    const h1 = g.players.find(p => p.id === 'h1')!;
    return { g, reg, b1, h1 };
  }

  it('profile flags keep Main difficulty flaws while turning on active trading and counters', () => {
    const m = tierProfile('main');
    const s = tierProfile('secondary');
    expect(m.activeTrader).toBe(true);
    expect(m.tradeBeforeBank).toBe(true);
    expect(m.tradeMaxMissing).toBe(2);
    expect(m.tradeProposals).toBe(2);
    expect(m.counters).toBe(true);
    // Secondary and Overload keep their original profile flags.
    expect(s.activeTrader).toBe(false);
    expect(s.tradeBeforeBank).toBe(false);
    // Difficulty traits stay intact.
    expect(m.placementNoise).toBe(3.0);
    expect(m.blunderChance).toBe(0.12);
    expect(m.lookahead).toBe(0);
    expect(m.info).toBe('public');
    expect(m.mercy).toBe(true);
    expect(m.mistakes).toBe(true);
  });

  it('proposes a 1:1 trade to the table before burning a 4:1 bank trade, then uses the bank if declined', () => {
    const { g, reg, b1, h1 } = setupMainPhaseGame();
    // b1 has 2 wheat + 2 ore + 4 wood -> 1 ore short of City AND able to 4:1 bank trade wood -> ore.
    b1.resources = { wood: 4, brick: 0, sheep: 0, wheat: 2, ore: 2 };
    h1.resources = { wood: 0, brick: 1, sheep: 1, wheat: 0, ore: 0 };

    const move1 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(move1?.type).toBe('propose_trade');
    expect(move1?.payload.offer).toEqual({ wood: 1 });
    expect(move1?.payload.request).toEqual({ ore: 1 });

    // Dispatch the proposal, then have everyone decline it.
    const r1 = dispatch(g, reg, { type: move1!.type, playerId: 'b1', payload: move1!.payload });
    expect(r1.ok).toBe(true);
    noteBotEvents(g, r1.events);
    if (g.trade) {
      const tradeId = g.trade.id;
      for (const pid of Object.keys(g.trade.responses)) {
        if (!g.trade || g.trade.id !== tradeId) break;
        if (g.trade.responses[pid] === 'pending') {
          dispatch(g, reg, { type: 'respond_trade', playerId: pid, payload: { tradeId, decision: 'declined' } });
        }
      }
    }

    // Now that the table declined, b1 falls back to the 4:1 bank trade instead of spamming another offer first.
    const move2 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(move2?.type).toBe('bank_trade');
    expect(move2?.payload.give).toEqual({ wood: 4 });
    expect(move2?.payload.get).toEqual({ ore: 1 });
  });

  it('proposes a trade even when 2 cards short of its top build', () => {
    const { g, reg, b1, h1 } = setupMainPhaseGame();
    // 2 cards short of City (has 2 wheat, 1 ore; missing 2 ore) and has spare sheep.
    b1.resources = { wood: 0, brick: 0, sheep: 2, wheat: 2, ore: 1 };
    h1.resources = { wood: 1, brick: 0, sheep: 0, wheat: 0, ore: 1 };

    const move = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(move?.type).toBe('propose_trade');
    expect(move?.payload.offer).toEqual({ sheep: 1 });
    expect(move?.payload.request).toEqual({ ore: 1 });
  });

  it('accepts fair trades that diversify duplicates or help a secondary plan, while still protecting locked cards and refusing leaders', () => {
    const { g, reg, b1, h1 } = setupMainPhaseGame();
    g.turn = g.players.findIndex(p => p.id === 'h1');

    // b1 topPlan is City (needs 2 wheat, 3 ore). Holds 2 wheat, 2 ore (all locked for City), 2 sheep (spare duplicate), 0 brick.
    b1.resources = { wood: 0, brick: 0, sheep: 2, wheat: 2, ore: 2 };
    h1.resources = { wood: 1, brick: 2, sheep: 0, wheat: 1, ore: 1 };

    // 1. Fair 1:1 trade giving duplicate spare sheep for 0-count brick -> ACCEPTED.
    const t1 = dispatch(g, reg, { type: 'propose_trade', playerId: 'h1', payload: { offer: { brick: 1 }, request: { sheep: 1 } } });
    expect(t1.ok).toBe(true);
    const resp1 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(resp1).toEqual({ type: 'respond_trade', payload: { tradeId: g.trade!.id, decision: 'accepted' } });
    dispatch(g, reg, { type: 'cancel_trade', playerId: 'h1', payload: { tradeId: g.trade!.id } });

    // 2. Trade asking for a LOCKED card (wheat, needed for City) in exchange for brick -> DECLINED (or smart counter, never accepted!).
    const t2 = dispatch(g, reg, { type: 'propose_trade', playerId: 'h1', payload: { offer: { brick: 1 }, request: { wheat: 1 } } });
    expect(t2.ok).toBe(true);
    const resp2 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(resp2?.type === 'counter_trade' || (resp2?.type === 'respond_trade' && resp2.payload.decision === 'declined')).toBe(true);
    if (resp2?.type === 'counter_trade') {
      // Counter must offer a spare card (sheep), never locked wheat/ore!
      expect(resp2.payload.offer).toEqual({ sheep: 1 });
    }
    dispatch(g, reg, { type: 'cancel_trade', playerId: 'h1', payload: { tradeId: g.trade!.id } });

    // 3. Smart 2-for-1 finishing trade: Human offers the exact last ore needed for City in exchange for 2 spare sheep (beats 4:1 bank!).
    const t3 = dispatch(g, reg, { type: 'propose_trade', playerId: 'h1', payload: { offer: { ore: 1 }, request: { sheep: 2 } } });
    expect(t3.ok).toBe(true);
    const resp3 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(resp3).toEqual({ type: 'respond_trade', payload: { tradeId: g.trade!.id, decision: 'accepted' } });
    dispatch(g, reg, { type: 'cancel_trade', playerId: 'h1', payload: { tradeId: g.trade!.id } });

    // 4. Leader cutoff: push human to 8 public VP (win=10, leaderFrac=0.8 -> cutoff 8). Even an amazing trade is DECLINED with NO counter!
    let addedCities = 0;
    for (const v of g.board.vertices) {
      if (!v.piece && v.hexIds.length >= 2) {
        v.piece = { type: 'city', owner: 'h1' };
        addedCities++;
        if (addedCities === 4) break; // 1 existing settlement + 4 cities = 9 public VP >= 8
      }
    }
    const t4 = dispatch(g, reg, { type: 'propose_trade', playerId: 'h1', payload: { offer: { ore: 1 }, request: { sheep: 1 } } });
    expect(t4.ok).toBe(true);
    const resp4 = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(resp4).toEqual({ type: 'respond_trade', payload: { tradeId: g.trade!.id, decision: 'declined' } });
  });

  it('sends a smart public-info counter-offer when a human offers a card Main needs but asks for a locked card', () => {
    const { g, reg, b1, h1 } = setupMainPhaseGame();
    g.turn = g.players.findIndex(p => p.id === 'h1');

    // b1 needs 1 ore for City (holds 2 wheat, 2 ore locked + 1 spare wood).
    b1.resources = { wood: 1, brick: 0, sheep: 0, wheat: 2, ore: 2 };
    h1.resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 1 }; // Only 1 card total!

    // Human offers 1 ore (what Main needs!) but asks for locked wheat.
    const t = dispatch(g, reg, { type: 'propose_trade', playerId: 'h1', payload: { offer: { ore: 1 }, request: { wheat: 1 } } });
    expect(t.ok).toBe(true);
    const move = chooseBotAction(g, reg, 'b1', fixedRand);
    expect(move).toEqual({
      type: 'counter_trade',
      payload: { tradeId: g.trade!.id, offer: { wood: 1 }, request: { ore: 1 } }
    });
  });
});


