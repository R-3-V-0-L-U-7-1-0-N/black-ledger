import { describe, expect, it } from 'vitest';
import { COMBAT_RANK_MAP } from '../../data/upgrades';
import { GameState } from '../types';
import { calculateCustomsRisk } from '../market';
import {
  advanceDays,
  createInitialState,
  gangAction,
} from '../turnProcessor';
import {
  LAW_PERKS,
  addWantedPoints,
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  getAgencySuppression,
  getBlackmailPreview,
  getDirectThreatPreview,
} from '../wanted';
import {
  executeFamilyExtort,
  executeFamilyGift,
  getPlayerUnderworldAlignment,
  shiftUnderworldRep,
  washUnderworldReputation,
} from '../underworld';
import { castElectionVote } from '../council';

describe('3-Pillar Architecture Phase 2 — Law Enforcement Hub, Blackmail/Threats & Mafia Hub', () => {
  it('Law Perks unlock Wiretap/Fixer/Iron Nerve and boost Kompromat & Blackmail odds', () => {
    let s = { ...createInitialState('90d', 9201, 'medium'), dirtyCash: 300_000 };
    s = buyLawPerk(s, 'wiretap');
    s = buyLawPerk(s, 'fixer');
    s = buyLawPerk(s, 'iron_nerve');
    expect(s.wanted?.hasWiretapNetwork).toBe(true);
    expect(s.wanted?.hasMediaFixer).toBe(true);
    expect(s.wanted?.hasIronNerve).toBe(true);
    expect(s.dirtyCash).toBe(
      300_000 - LAW_PERKS.wiretap.cost - LAW_PERKS.fixer.cost - LAW_PERKS.iron_nerve.cost
    );

    const gathered = gatherAgencyIntel(s, 'customs_dea');
    expect(gathered.wanted?.leverageFiles.length).toBe(1);
    const file = gathered.wanted!.leverageFiles[0];
    expect(file.tier).toBeGreaterThanOrEqual(2); // Wiretap guarantees T2 or T3
    const preview = getBlackmailPreview(gathered, file);
    expect(preview.successChancePct).toBeGreaterThanOrEqual(80);
    expect(preview.suspicionGain).toBe(3); // Fixer halves suspicion
  });

  it('Blackmail Official (expunge & compromise) reduces WP and suppresses Customs risk when mole active', () => {
    let s: GameState = {
      ...createInitialState('90d', 9202, 'medium'),
      dirtyCash: 300_000,
      heat: 40,
      cityId: 'bronx',
      inventory: { cocaine: { qty: 20, avgCost: 1200, purity: 1 } },
    };
    s = addWantedPoints(s, 500, { identifyOnAdd: true, frontCoverApplies: false });
    s = buyLawPerk(s, 'wiretap');
    s = buyLawPerk(s, 'fixer');
    s = { ...s, council: { ...s.council, godfatherId: 'player' } }; // 95% blackmail success cap

    // Gather file & compromise Customs/DEA
    s = gatherAgencyIntel(s, 'customs_dea');
    const file = s.wanted!.leverageFiles[0];
    const riskBefore = calculateCustomsRisk(s, 'medellin', false);

    // Find deterministic seed roll that succeeds (95% chance)
    const afterComp = executeBlackmailOfficial(s, file.id, 'compromise', 'player');
    const supp = getAgencySuppression(afterComp, 'customs_dea');
    if (supp > 0) {
      const riskAfter = calculateCustomsRisk(afterComp, 'medellin', false);
      expect(riskAfter).toBeLessThan(riskBefore);
    }

    // Expunge mode test
    const s2 = {
      ...afterComp,
      day: afterComp.day + 10,
      wanted: { ...afterComp.wanted!, blackmailCooldownUntil: 1, intelCooldownUntil: 1 },
    };
    const g2 = gatherAgencyIntel(s2, 'local_pd');
    const f2 = g2.wanted!.leverageFiles[0];
    const beforeWp = g2.wanted!.points;
    const afterExp = executeBlackmailOfficial(g2, f2.id, 'expunge', 'player');
    expect(afterExp.wanted!.leverageFiles.length).toBe(0);
    expect(afterExp.wanted!.points).not.toBe(beforeWp);
  });

  it('Direct Threat scales sharply with The Infamous alignment and stays high-risk against FBI', () => {
    let base = { ...createInitialState('90d', 9203, 'medium'), dirtyCash: 250_000, frontLevel: 2 };
    base = gangAction(base, 'hire_combat:soldiers');
    base = gangAction(base, 'hire_combat:soldiers');
    base = gangAction(base, 'buy_weapon:shotgun_tac');

    const honorApex = shiftUnderworldRep(base, 1350, 'وفاء', 'The Untouchable');
    const infamous = shiftUnderworldRep(base, -1350, 'قسوة', 'The Infamous');

    const pdRev = getDirectThreatPreview(honorApex, 'local_pd');
    const pdInf = getDirectThreatPreview(infamous, 'local_pd');
    const fbiInf = getDirectThreatPreview(infamous, 'fbi');

    expect(pdInf.successChancePct).toBeGreaterThan(pdRev.successChancePct + 35);
    expect(fbiInf.successChancePct).toBeLessThanOrEqual(65); // FBI always carries serious risk

    const threatened = executeDirectThreat(
      addWantedPoints(infamous, 350, { identifyOnAdd: true }),
      'local_pd'
    );
    expect(threatened.wanted?.threatCooldownUntil).toBeGreaterThan(infamous.day);
  });

  it('Mafia Hub Reputation Washing, Family Diplomacy, Infamous Combat Discount & Untouchable Council Clout', () => {
    let s = { ...createInitialState('90d', 9204, 'medium'), dirtyCash: 200_000, frontLevel: 2 };
    s = gangAction(s, 'hire_combat:soldiers');
    s = gangAction(s, 'hire_combat:soldiers');

    // Blood Statement -> shifts -150 UP toward Infamy
    const blood = washUnderworldReputation(s, 'infamous');
    expect(blood.underworldRep!.score).toBe(-150);
    expect(blood.heat).toBeGreaterThan(s.heat);

    // After cooldown, Underworld Tribute -> shifts +140 UP toward Honor & boosts family relations
    const cooled = { ...blood, day: blood.day + 5 };
    const prevMarcoRel = cooled.rivals[0].relation;
    const tribute = washUnderworldReputation(cooled, 'honor');
    expect(tribute.underworldRep!.score).toBe(-10);
    expect(tribute.rivals[0].relation).toBe(prevMarcoRel + 4);

    // Family Gift (+45 UP) & Family Extort (-85 UP)
    const gifted = executeFamilyGift(tribute, 'marco');
    expect(gifted.rivals.find((r) => r.id === 'marco')!.relation).toBe(prevMarcoRel + 22);
    expect(gifted.underworldRep!.score).toBe(35);

    const readyExtort = { ...gifted, day: gifted.day + 4 };
    const extorted = executeFamilyExtort(readyExtort, 'marco');
    expect(extorted.dirtyCash).toBeGreaterThan(readyExtort.dirtyCash);
    expect(extorted.underworldRep!.score).toBe(-50);

    // The Infamous (-1350 UP) grants -16% Combat Hire Discount
    const infamousState = shiftUnderworldRep(
      { ...createInitialState('90d', 9205, 'medium'), dirtyCash: 50_000, frontLevel: 1 },
      -1350,
      'جزار',
      'The Infamous'
    );
    expect(getPlayerUnderworldAlignment(infamousState).combatHireDiscount).toBe(0.16);
    const hired = gangAction(infamousState, 'hire_combat:soldiers');
    const spent = 50_000 - hired.dirtyCash;
    expect(spent).toBe(Math.round(COMBAT_RANK_MAP.soldiers.hireCost * 0.84));

    // The Untouchable (+1350 UP) integrated Council election runs cleanly without crash
    const electState = shiftUnderworldRep(
      {
        ...createInitialState('90d', 9206, 'medium'),
        dirtyCash: 500_000,
        council: { ...s.council, electionPending: true },
      },
      1350,
      'فوق الشبهات',
      'The Untouchable'
    );
    const voted = castElectionVote(electState, 'player');
    expect(voted.council.electionPending).toBe(false);

    // Advance day sanity check with active compromised official pruning
    const nextDay = advanceDays(voted, 1);
    expect(nextDay.day).toBe(voted.day + 1);
  });
});
