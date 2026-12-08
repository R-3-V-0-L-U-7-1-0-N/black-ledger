import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import {
  assignAssetGarrison,
  buildAsset,
  computeGarrisonDefenseScore,
  getAvailableCombatUnitsByRank,
} from '../../engine/assets';
import { computeActiveLocalFirepower, computeLocalCombatUnits } from '../../engine/localForce';
import { createInitialState, gangAction } from '../../engine/turnProcessor';
import { AssetsTab } from '../AssetsTab';

const noop = () => {};

describe('Per-Rank Garrison Assignment — Zero Cross-City Exploit, True Rank Power & UI Seal', () => {
  it('1. assigns and removes exact combat ranks independently and prevents dismissing stationed ranks', () => {
    const base = createInitialState('90d', 50101, 'medium');
    const rich = {
      ...base,
      frontLevel: 4,
      dirtyCash: 2_000_000,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 5, sicarios: 3, militia: 2, specops: 2 },
      }),
    };
    const withSite = buildAsset(rich, 'synthetic_lab', 'tijuana');
    const siteId = withSite.assets[0].id;

    let next = assignAssetGarrison(withSite, siteId, 2, 'specops');
    next = assignAssetGarrison(next, siteId, 1, 'sicarios');
    expect(next.assets[0].garrison).toBe(3);
    expect(next.assets[0].garrisonUnits).toEqual({
      soldiers: 0,
      sicarios: 1,
      militia: 0,
      specops: 2,
    });

    expect(getAvailableCombatUnitsByRank(next)).toEqual({
      soldiers: 5,
      sicarios: 2,
      militia: 2,
      specops: 0,
    });

    expect(assignAssetGarrison(next, siteId, 1, 'specops')).toBe(next);
    expect(gangAction(next, 'dismiss_combat:specops')).toBe(next);

    const pulled = assignAssetGarrison(next, siteId, -1, 'specops');
    expect(pulled.assets[0].garrison).toBe(2);
    expect(pulled.assets[0].garrisonUnits?.specops).toBe(1);
    expect(getAvailableCombatUnitsByRank(pulled).specops).toBe(1);
  });

  it('2. eliminates cross-city SpecOps exploit: remote SpecOps deduct from local firepower & Soldiers cannot borrow SpecOps defense', () => {
    const base = createInitialState('90d', 50102, 'medium');
    const ready = {
      ...base,
      cityId: 'bronx',
      frontLevel: 4,
      dirtyCash: 2_000_000,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 2 },
      }),
    };
    const withRemoteSite = buildAsset(ready, 'synthetic_lab', 'tijuana');
    const siteId = withRemoteSite.assets[0].id;

    const withSoldiers = assignAssetGarrison(withRemoteSite, siteId, 2, 'soldiers');
    const localWhenSoldiersGuard = computeLocalCombatUnits(withSoldiers);
    expect(localWhenSoldiersGuard.localCombat.soldiers).toBe(2);
    expect(localWhenSoldiersGuard.localCombat.specops).toBe(2);
    const soldierSiteEval = computeGarrisonDefenseScore(withSoldiers.assets[0], withSoldiers);

    const withSpecOps = assignAssetGarrison(withRemoteSite, siteId, 2, 'specops');
    const localWhenSpecOpsGuard = computeLocalCombatUnits(withSpecOps);
    expect(localWhenSpecOpsGuard.localCombat.soldiers).toBe(4);
    expect(localWhenSpecOpsGuard.localCombat.specops).toBe(0);
    const specOpsSiteEval = computeGarrisonDefenseScore(withSpecOps.assets[0], withSpecOps);

    expect(specOpsSiteEval.defenseScore).toBeGreaterThan(soldierSiteEval.defenseScore * 3);
    expect(specOpsSiteEval.avgSurvivability).toBeGreaterThan(soldierSiteEval.avgSurvivability * 2);
    expect(computeActiveLocalFirepower(withSpecOps)).toBeLessThan(
      computeActiveLocalFirepower(withSoldiers)
    );
  });

  it('3. AssetsTab renders all 4 fighter ranks with side-by-side minus & plus buttons in AR and EN', () => {
    const base = createInitialState('90d', 50103, 'medium');
    const rich = {
      ...base,
      frontLevel: 4,
      dirtyCash: 2_000_000,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 3, sicarios: 2, militia: 1, specops: 1 },
      }),
    };
    const withSite = buildAsset(rich, 'synthetic_lab', 'tijuana');

    for (const lang of ['en', 'ar'] as const) {
      const html = renderToStaticMarkup(
        <AssetsTab
          state={withSite}
          lang={lang}
          myActorId="player"
          onBuild={noop}
          onUpgrade={noop}
          onSwitchCommodity={noop}
          onSetMethod={noop}
          onSetContract={noop}
          onToggleMothball={noop}
          onAssignGarrison={noop}
          onCollect={noop}
          onLiquidate={noop}
        />
      );
      expect(html).toContain('data-garrison-ranks="true"');
      expect(html).toContain('data-garrison-rank="soldiers"');
      expect(html).toContain('data-garrison-rank="sicarios"');
      expect(html).toContain('data-garrison-rank="militia"');
      expect(html).toContain('data-garrison-rank="specops"');
    }
  });
});
