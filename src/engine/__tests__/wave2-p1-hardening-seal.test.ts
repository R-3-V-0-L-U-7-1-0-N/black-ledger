import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { formatMoney } from '../../utils/format';
import { computeOperationalAlerts } from '../alerts';
import { depositOffshore, processDailyBankTick } from '../bank';
import { createRaidEncounter, resolveRaidChoice } from '../combat';
import { getHeatOpsStatus } from '../heatOps';
import { getEffectiveBrokerTax } from '../market';
import { awardReputation } from '../reputation';
import { computeMathXRay } from '../sandbox';
import { processDailySyndicateWorldTick } from '../syndicates';
import { createInitialState, gangAction, isBankrupt } from '../turnProcessor';
import { GameState } from '../types';
import { shiftUnderworldRep } from '../underworld';
import { executeDirectThreat, getDirectThreatPreview } from '../wanted';
import { processDailyWarfareTick } from '../warfare';

describe('Wave 2 P1 Hardening Seal — Difficulty 2.0 Parity, Determinism, Security & Balance', () => {
  it('1. P2-09 & P4-01: heatOps & alerts stay 100% synced with Difficulty 2.0 thresholds on Legendary', () => {
    const leg: GameState = {
      ...createInitialState('90d', 92001, 'legendary'),
      heat: 48,
      suspicion: 56,
    };
    const ops = getHeatOpsStatus(leg);
    const xray = computeMathXRay(leg);
    expect(ops.tonightRaidChancePct).toBeGreaterThan(0);
    expect(ops.tonightRaidChancePct).toBe(xray.tonightRaidProbPct);
    expect(ops.dailyCoolRate).toBe(xray.dailyHeatDecay);

    const alerts = computeOperationalAlerts(leg, 'player');
    expect(alerts.some((a) => a.id === 'heat_police')).toBe(true);
    expect(alerts.some((a) => a.id === 'suspicion_warn')).toBe(true);
  });

  it('2. P2-05 Determinism: Identical calls to reputation, underworld & warfare produce identical deterministic IDs & advance prngState', () => {
    const s = createInitialState('90d', 92002, 'medium', 'domination');
    const rA = awardReputation(s, 50, 'اختبار', 'Test');
    const rB = awardReputation(s, 50, 'اختبار', 'Test');
    expect(rA.reputation!.history[0].id).toBe(rB.reputation!.history[0].id);

    const uA = shiftUnderworldRep(s, 40, 'شرف', 'Honor');
    const uB = shiftUnderworldRep(s, 40, 'شرف', 'Honor');
    expect(uA.underworldRep!.history[0].id).toBe(uB.underworldRep!.history[0].id);

    const richDom: GameState = { ...s, dirtyCash: 250_000 };
    const wfTick = processDailyWarfareTick(richDom, 'player');
    expect(wfTick.prngState).not.toBe(richDom.prngState);
  });

  it('3. P1-07 & P1-09: Blocks Day 29->30 Offshore interest sniping & eliminates Legendary Financial Zombie trap', () => {
    const base = createInitialState('90d', 92003, 'medium');
    let snipe: GameState = {
      ...base,
      day: 29,
      bank: { ...base.bank, offshoreUnlocked: true, checking: 50_000, offshore: 0 },
    };
    snipe = depositOffshore(snipe, 50_000);
    expect(snipe.bank.lastOffshoreInterestDay).toBe(29);
    const nextDay = processDailyBankTick({ ...snipe, day: 30 });
    expect(nextDay.bankYieldEarned).toBe(0);

    const zombieLeg: GameState = {
      ...createInitialState('90d', 92004, 'legendary'),
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...base.bank, checking: 10, offshore: 0 },
    };
    expect(isBankrupt(zombieLeg)).toBe(true);
  });

  it('4. P2-06, P2-07 & P2-08: FBI firefight identifies Ghost, 0-WP threat incurs 7d CD & +8% Heat, and calm Infamy tax is halved', () => {
    let armed: GameState = {
      ...createInitialState('90d', 92005, 'medium'),
      dirtyCash: 200_000,
      heat: 85,
    };
    armed = gangAction(armed, 'hire_combat:soldiers');
    armed = gangAction(armed, 'buy_weapon:shotgun_tac');
    const fbiRaid = { ...createRaidEncounter(armed, 'fbi', 't', 't'), firefightChance: 100 };
    const wonFbi = resolveRaidChoice({ ...armed, activeRaid: fbiRaid }, 'firefight').nextState;
    expect(wonFbi.wanted?.identified).toBe(true);

    const preview0 = getDirectThreatPreview(armed, 'local_pd');
    expect(preview0.heatGainOnSuccess).toBe(8);
    const threatened = executeDirectThreat(armed, 'local_pd');
    expect(threatened.wanted!.threatCooldownUntil).toBe(armed.day + 7);

    const infCalm = shiftUnderworldRep({ ...armed, heat: 0 }, -1350, 'رهبة', 'Infamous');
    expect(getEffectiveBrokerTax(infCalm)).toBeCloseTo(0.065, 3);
    const infHot = { ...infCalm, heat: 65 };
    expect(getEffectiveBrokerTax(infHot)).toBeCloseTo(0.23, 3);
  });

  it('5. P2-10 & P4-06: Broke AI Don retains depleted cash for Bankruptcy path & formatMoney uses en-US digits', () => {
    const dom = createInitialState('90d', 92006, 'medium', 'domination');
    const brokeState: GameState = {
      ...dom,
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          marco: {
            ...dom.syndicateWorld!.dons.marco,
            assets: [],
            cash: 4_000,
          },
        },
      },
    };
    const tick = processDailySyndicateWorldTick(brokeState, 'player');
    expect(tick.nextWorld.dons.marco.cash).toBe(4_000);
    expect(formatMoney(-12500)).toBe('-$12,500');
    expect(normalizeGangState(dom.gang).enforcers).toBe(0);
  });
});
