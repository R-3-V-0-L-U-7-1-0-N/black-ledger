import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { computeOperationalAlerts, diffNewToastAlerts, getHeatAlertTier } from '../alerts';
import { getAssetMaxStorage } from '../assets';
import {
  applySandboxAction,
  runSandboxDiagnostics,
  simulateSandboxDryRun,
} from '../sandbox';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';

describe('Wave 4 — Comprehensive Notification Alerts & Pro Sandbox Debugging Workbench', () => {
  it('1. Operational Alert Engine covers Heat, Audit, Facility Full/Nearly Full, Jammed/Unloaded Guns, Debt Collector, CD Maturity & Runway', () => {
    const base = { ...createInitialState('90d', 94001, 'legendary'), day: 5 };
    let s = applySandboxAction(base, { kind: 'trigger_alert_stress_test' });
    s = { ...s, dirtyCash: 100, cleanCash: 0 };

    const alerts = computeOperationalAlerts(s, 'player');
    const ids = new Set(alerts.map((a) => a.id));

    expect(ids.has('heat_fbi')).toBe(true);
    expect(ids.has('suspicion_severe')).toBe(true);
    expect(ids.has('loyalty_low')).toBe(true);
    expect(ids.has('weapons_jammed')).toBe(true);
    expect(ids.has('precursors_low')).toBe(true);
    expect(ids.has('collector_due_soon')).toBe(true);
    expect(ids.has('cd_maturing_soon')).toBe(true);
    expect(ids.has('cash_runway_critical')).toBe(true);
    expect(alerts.some((a) => a.id.startsWith('asset_full_'))).toBe(true);
    expect(alerts.some((a) => a.id.startsWith('asset_hot_'))).toBe(true);

    // Nearly full facility (88%) triggers asset_nearly_full_ instead of asset_full_
    const nearFull = applySandboxAction(s, { kind: 'set_assets_storage_pct', pct: 88 });
    const maxSt = getAssetMaxStorage(nearFull.assets[0]);
    expect(nearFull.assets[0].storedQty).toBe(Math.round(maxSt * 0.88));
    const nfAlerts = computeOperationalAlerts(nearFull, 'player');
    expect(nfAlerts.some((a) => a.id.startsWith('asset_nearly_full_'))).toBe(true);

    // diffNewToastAlerts only emits newly appeared toast-worthy alerts (zero duplicate spam!)
    const prev = new Set<string>(['heat_fbi', 'loyalty_low']);
    const fresh = diffNewToastAlerts(prev, alerts);
    expect(fresh.some((a) => a.id === 'heat_fbi')).toBe(false);
    expect(fresh.some((a) => a.id === 'weapons_jammed')).toBe(true);
  });

  it('2. Sandbox 2.0 Live 12-Point Invariant Auditor detects NaN/Garrison bugs & passes on clean states', () => {
    const clean = createInitialState('90d', 94002, 'medium');
    const cleanReport = runSandboxDiagnostics(clean, 'player');
    expect(cleanReport.totalChecks).toBe(12);
    expect(cleanReport.failedCount).toBe(0);

    // Inject deliberate NaN & Garrison overflow -> Debugger MUST catch both!
    const broken: GameState = {
      ...clean,
      dirtyCash: Number.NaN,
      assets: [
        {
          id: 'bad-site',
          typeId: 'cannabis_estate',
          cityId: 'chefchaouen',
          commodityId: 'hashish',
          tier: 1,
          method: 'standard',
          methodCooldownUntil: 1,
          inputContract: 'standard',
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 10,
          storedPurity: 1,
          assetHeat: 10,
          garrison: 5, // 0 enforcers owned!
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: 32_000,
          ownerId: 'player',
        },
      ],
    };
    const badReport = runSandboxDiagnostics(broken, 'player');
    expect(badReport.failedCount).toBeGreaterThanOrEqual(2);
    expect(badReport.checks.find((c) => c.id === 'no_nan')?.ok).toBe(false);
    expect(badReport.checks.find((c) => c.id === 'garrison_parity')?.ok).toBe(false);
  });

  it('3. Sandbox Dry-Run Simulator forecasts multi-day survival NON-DESTRUCTIVELY & new debug actions sanitize safely', () => {
    const base = createInitialState('90d', 94003, 'medium');
    const cashBefore = base.dirtyCash;
    const dayBefore = base.day;

    const sim = simulateSandboxDryRun(base, 14, 'player');
    expect(sim.daysSimulated).toBe(14);
    expect(sim.endDay).toBe(15);
    expect(sim.failedInvariants).toBe(0);
    // Original state must remain completely untouched!
    expect(base.day).toBe(dayBefore);
    expect(base.dirtyCash).toBe(cashBefore);

    // New debug actions: difficulty switch, map event injection, cooldown reset, weapons ammo/condition
    let d = applySandboxAction(base, { kind: 'set_difficulty', difficulty: 'hard' });
    expect(d.difficulty).toBe('hard');
    d = applySandboxAction(d, { kind: 'spawn_map_event', eventKind: 'festival_boom', cityId: 'bronx', durationDays: 5 });
    expect(d.mapEvents?.some((e) => e.cityId === 'bronx' && e.kind === 'festival_boom')).toBe(true);
    d = applySandboxAction(d, { kind: 'max_gang_gear' });
    d = applySandboxAction(d, { kind: 'set_weapons_state', condition: 5, ammoMode: 'empty' });
    expect(normalizeGangState(d.gang).arsenal.pistol_9mm.condition).toBe(5);
    expect(normalizeGangState(d.gang).arsenal.pistol_9mm.ammo).toBe(0);
    d = applySandboxAction(d, { kind: 'reset_all_cooldowns' });
    expect(d.heatOps?.goDarkCooldownUntil).toBe(1);

    // Security: NaN payloads rejected safely
    const safeNan = applySandboxAction(d, { kind: 'set_prng_seed', seed: Number.NaN });
    expect(safeNan).toBe(d);
    const safeRel = applySandboxAction(d, { kind: 'adjust_all_rivals_relation', relation: Number.NaN });
    expect(safeRel).toBe(d);
  });

  it('4. M3-02 Priority Alert System: exact 3-stage Heat escalation (warn -> high -> critical) matches TopBar color tiers & emits distinct escalating toasts', () => {
    const leg = createInitialState('90d', 94004, 'legendary');
    expect(getHeatAlertTier(39, 'legendary')).toBe('safe');
    expect(getHeatAlertTier(40, 'legendary')).toBe('warn');
    expect(getHeatAlertTier(75, 'legendary')).toBe('high');
    expect(getHeatAlertTier(90, 'legendary')).toBe('critical');

    const atWarn = computeOperationalAlerts({ ...leg, heat: 42 }, 'player');
    const warnAlert = atWarn.find((a) => a.id === 'heat_police');
    expect(warnAlert?.priority).toBe('medium');

    const atHigh = computeOperationalAlerts({ ...leg, heat: 76 }, 'player');
    const freshHigh = diffNewToastAlerts(new Set(atWarn.map((a) => a.id)), atHigh);
    expect(freshHigh.some((a) => a.id === 'heat_fbi' && a.priority === 'high')).toBe(true);

    const atCrit = computeOperationalAlerts({ ...leg, heat: 92 }, 'player');
    const freshCrit = diffNewToastAlerts(new Set(atHigh.map((a) => a.id)), atCrit);
    expect(freshCrit.some((a) => a.id === 'heat_critical' && a.priority === 'critical')).toBe(true);
    expect(atCrit[0].priority).toBe('critical');
  });
});
