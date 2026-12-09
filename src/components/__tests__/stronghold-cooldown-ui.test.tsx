import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { CouncilTab } from '../CouncilTab';

const noop = () => {};

function buildStrongholdReadyState(overrides?: {
  raidCooldownUntil?: number;
  freeSoldiers?: number;
  garrisoned?: number;
  inHomeCity?: boolean;
}): GameState {
  const base = createInitialState('90d', 99201, 'medium', 'domination');
  const donId = Object.keys(base.syndicateWorld!.dons)[0];
  const don = base.syndicateWorld!.dons[donId];
  const totalSoldiers = (overrides?.freeSoldiers ?? 4) + (overrides?.garrisoned ?? 0);
  const homeCityId = don.homeCityId;
  const otherCityId = homeCityId === 'bronx' ? 'manhattan' : 'bronx';

  const gang = normalizeGangState({
    ...base.gang,
    combatUnits: { soldiers: totalSoldiers, sicarios: 0, militia: 0, specops: 0 },
    arsenal: {
      ...base.gang.arsenal!,
      rifle_ak: { qty: totalSoldiers, ammo: totalSoldiers * 10, condition: 100 },
    },
  });

  return {
    ...base,
    day: 20,
    cityId: overrides?.inHomeCity === false ? otherCityId : homeCityId,
    gang,
    assets:
      (overrides?.garrisoned ?? 0) > 0
        ? [
            {
              id: 'player_site_garrison',
              typeId: 'cannabis_estate',
              cityId: 'bronx',
              commodityId: 'weed',
              tier: 1,
              method: 'standard',
              methodCooldownUntil: 1,
              inputContract: 'standard',
              cycleProgress: 0,
              retoolDaysLeft: 0,
              storedQty: 0,
              storedAvgCost: 0,
              storedPurity: 1,
              assetHeat: 5,
              garrison: overrides!.garrisoned!,
              garrisonUnits: {
                soldiers: overrides!.garrisoned!,
                sicarios: 0,
                militia: 0,
                specops: 0,
              },
              mothballed: false,
              sealedDaysLeft: 0,
              investedCapEx: 32_000,
              ownerId: 'player',
            },
          ]
        : [],
    syndicateWorld: {
      ...base.syndicateWorld!,
      dons: {
        ...base.syndicateWorld!.dons,
        [donId]: {
          ...don,
          firepower: 120,
          assets: don.assets.map((a) => ({ ...a, sealedDaysLeft: 10 })),
        },
      },
    },
    warfare: {
      ...base.warfare!,
      raidCooldownUntil: overrides?.raidCooldownUntil ?? 22,
    },
  };
}

describe('CouncilTab — Final Stronghold Hit & Cartel Warfare Cooldown UI Parity', () => {
  it('1. Disables Final Stronghold Hit & Demand Capitulation during raidCooldownUntil and displays remaining Cooldown in EN & AR', () => {
    const cdState = buildStrongholdReadyState({ raidCooldownUntil: 22 }); // Day 20 -> 2d remaining
    const donId = Object.keys(cdState.syndicateWorld!.dons)[0];

    const htmlEn = renderToStaticMarkup(
      <CouncilTab
        state={cdState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    expect(htmlEn).toContain('data-warfare-cooldown="true"');
    expect(htmlEn).toContain('Cooldown: 2d');
    expect(htmlEn).toContain('Final Stronghold Hit (Cooldown: 2d)');
    expect(htmlEn).toContain('Demand Capitulation (Cooldown: 2d)');

    const strongholdBtnEn = htmlEn.match(
      new RegExp(`<button[^>]*data-warfare-stronghold="${donId}"[^>]*>`)
    )?.[0];
    expect(strongholdBtnEn).toBeDefined();
    expect(strongholdBtnEn).toContain('disabled=""');

    const htmlAr = renderToStaticMarkup(
      <CouncilTab
        state={cdState}
        lang="ar"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    expect(htmlAr).toContain('تبريد: 2ي');
    expect(htmlAr).toContain('الضربة القاضية (تبريد 2ي)');
  });

  it('2. Enables Final Stronghold Hit once cooldown expires and all engine preconditions are met', () => {
    const readyState = buildStrongholdReadyState({ raidCooldownUntil: 20, freeSoldiers: 4 });
    const donId = Object.keys(readyState.syndicateWorld!.dons)[0];

    const html = renderToStaticMarkup(
      <CouncilTab
        state={readyState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    expect(html).not.toContain('data-warfare-cooldown="true"');
    const strongholdBtn = html.match(
      new RegExp(`<button[^>]*data-warfare-stronghold="${donId}"[^>]*>`)
    )?.[0];
    expect(strongholdBtn).toBeDefined();
    expect(strongholdBtn).not.toContain('disabled=""');
  });

  it('3. Disables Final Stronghold Hit when garrisoned fighters drop FREE enforcers below 3 (even if total >= 3)', () => {
    const garrisonedState = buildStrongholdReadyState({
      raidCooldownUntil: 19,
      freeSoldiers: 2,
      garrisoned: 3, // total=5, free=2 (< 3!)
    });
    const donId = Object.keys(garrisonedState.syndicateWorld!.dons)[0];

    const html = renderToStaticMarkup(
      <CouncilTab
        state={garrisonedState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    const strongholdBtn = html.match(
      new RegExp(`<button[^>]*data-warfare-stronghold="${donId}"[^>]*>`)
    )?.[0];
    expect(strongholdBtn).toBeDefined();
    expect(strongholdBtn).toContain('disabled=""');
    expect(html).toContain('Requires 3+ free fighters (2 free)');
  });

  it('4. Disables Demand Capitulation and shows exact required FP when player firepower is too low', () => {
    const lowFpState = buildStrongholdReadyState({ raidCooldownUntil: 19, freeSoldiers: 3 });
    const donId = Object.keys(lowFpState.syndicateWorld!.dons)[0];
    const toughDonState: GameState = {
      ...lowFpState,
      syndicateWorld: {
        ...lowFpState.syndicateWorld!,
        dons: {
          ...lowFpState.syndicateWorld!.dons,
          [donId]: {
            ...lowFpState.syndicateWorld!.dons[donId],
            firepower: 500,
          },
        },
      },
    };

    const html = renderToStaticMarkup(
      <CouncilTab
        state={toughDonState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    const capBtn = html.match(
      new RegExp(`<button[^>]*data-warfare-capitulation="${donId}"[^>]*>`)
    )?.[0];
    expect(capBtn).toBeDefined();
    expect(capBtn).toContain('disabled=""');
    expect(html).toContain('Capitulation needs 750 FP');
  });
});
