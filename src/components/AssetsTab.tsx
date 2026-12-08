import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Crosshair,
  EyeOff,
  Factory,
  Flame,
  FlaskConical,
  Lock,
  Minus,
  PackageCheck,
  Pause,
  Play,
  Plus,
  Shield,
  ShieldAlert,
  Sprout,
  Star,
  Stethoscope,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ASSET_BLUEPRINTS,
  ASSET_BLUEPRINT_MAP,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
  getIndustrialSynergies,
  getMaxAssets,
} from '../data/assets';
import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { COMBAT_RANKS } from '../data/upgrades';
import {
  AssetTypeId,
  CombatRankId,
  GameState,
  InputContractType,
  Lang,
  ProductionMethod,
} from '../engine/types';
import {
  computeGarrisonDefenseScore,
  getAssetBatchOutput,
  getAssetBuildCapEx,
  getAssetDailyHeatRate,
  getAssetDailyOpEx,
  getAssetDuplicateDrag,
  getAssetLiquidationBreakdown,
  getAssetMaxStorage,
  getAssetTierConfig,
  getAssetUnitCostEstimate,
  getAssetUpgradeCost,
  getAvailableCombatUnitsByRank,
  getAvailableEnforcers,
  getTotalAssetEquity,
  isAssetStorageStandby,
} from '../engine/assets';
import { getAssetPhysicsKind, getPrecursorsPerBatch } from '../engine/economy';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../engine/market';
import { getCouncilPrecursorModifiers } from '../engine/councilDecrees';
import { isLayingLow } from '../engine/heatOps';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onBuild: (typeId: AssetTypeId, cityId: string) => void;
  onUpgrade: (assetId: string) => void;
  onSwitchCommodity: (assetId: string, commodityId: string) => void;
  onSetMethod: (assetId: string, method: ProductionMethod) => void;
  onSetContract: (assetId: string, contract: InputContractType) => void;
  onToggleMothball: (assetId: string) => void;
  onAssignGarrison: (assetId: string, delta: number, rankId?: CombatRankId) => void;
  onCollect: (assetId: string) => void;
  onLiquidate: (assetId: string) => void;
  onOpenHeat?: () => void;
}

export const AssetsTab: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  onBuild,
  onUpgrade,
  onSwitchCommodity,
  onSetMethod,
  onSetContract,
  onToggleMothball,
  onAssignGarrison,
  onCollect,
  onLiquidate,
  onOpenHeat,
}) => {
  const isAr = lang === 'ar';
  const assets = state.assets || [];
  const maxAssets = getMaxAssets(state.frontLevel);
  const netWorth = getNetWorth(state, myActorId);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const freeEnforcers = getAvailableEnforcers(state);
  const freeByRank = getAvailableCombatUnitsByRank(state);
  const totalDailyOpEx = assets.reduce(
    (sum, a) => sum + (a.sealedDaysLeft > 0 ? 0 : getAssetDailyOpEx(a, assets)),
    0
  );
  const synergies = getIndustrialSynergies(assets);
  const quotaMod = getCouncilPrecursorModifiers(state.council, myActorId, state.day);
  const totalEquity = getTotalAssetEquity(state);
  const precursors = state.precursors ?? 0;
  const layingLow = isLayingLow(state);
  const isCrisis = Boolean(
    state.gameOver ||
      state.activeRaid ||
      state.activeTrial ||
      state.council?.electionPending
  );
  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));

  const [selectedCities, setSelectedCities] = useState<Record<string, string>>({});
  const [confirmAssetId, setConfirmAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmAssetId) return;
    const t = setTimeout(() => setConfirmAssetId(null), 4000);
    return () => clearTimeout(t);
  }, [confirmAssetId]);

  const renderPhysicsBadge = (typeId: AssetTypeId, tier: number = 1) => {
    const kind = getAssetPhysicsKind(typeId);
    if (kind === 'agricultural') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded">
          <Sprout className="w-3 h-3" />
          {isAr ? 'زراعي موسمي' : 'Seasonal Agri'}
        </span>
      );
    }
    if (kind === 'chemical') {
      const req = getPrecursorsPerBatch(typeId, tier);
      return (
        <span className="inline-flex items-center gap-1 text-[10px] bg-purple-500/15 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded font-mono">
          <FlaskConical className="w-3 h-3" />
          {isAr ? `كيميائي (${req} سلائف/دفعة)` : `Chemical (${req} Precursors/batch)`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] bg-sky-500/15 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded">
        <Stethoscope className="w-3 h-3" />
        {isAr ? 'تسريب دوائي (Front Synergy)' : 'Pharma Diversion'}
      </span>
    );
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Executive Portfolio Summary */}
      {layingLow && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/45 border border-sky-500/50 text-sky-200 px-3 py-2.5 rounded-xl text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <EyeOff className="w-4 h-4 text-sky-300 shrink-0" />
            <span>
              {isAr
                ? `جميع المنشآت الإنتاجية في وضع سكون مؤقت أثناء الاختفاء (متبقي ${state.heatOps?.layingLowDaysLeft} يوم): لا إنتاج ولا مصاريف تشغيل ولا حرارة مواقع حتى العودة للشارع.`
                : `All facilities are quiet/paused while Laying Low (${state.heatOps?.layingLowDaysLeft}d left): no production, no asset OpEx, and no site heat until you return.`}
            </span>
          </div>
          {onOpenHeat && (
            <button
              type="button"
              onClick={onOpenHeat}
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shrink-0"
            >
              {isAr ? 'إدارة الاختفاء' : 'Manage Cover'}
            </button>
          )}
        </div>
      )}

      {/* ================= LUXURY NOIR PRODUCTION EMPIRE HERO ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(16,185,129,0.13),_transparent_60%)]" />
        <div className="relative p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0">
                <Factory className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  {isAr ? 'إمبراطورية الإنتاج والتصنيع' : 'CARTEL // PRODUCTION EMPIRE'}
                </div>
                <h2 className="font-black text-base text-zinc-100 mt-0.5">
                  {isAr
                    ? `محفظة المصانع والمزارع (${assets.length} / ${maxAssets})`
                    : `Production Facilities Portfolio (${assets.length} / ${maxAssets})`}
                </h2>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-300">
              {isAr ? 'الممتلئ يدخل Standby 30% تلقائيًا' : 'Full sites auto-throttle to 30% Standby'}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-3">
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'الأصول المملوكة' : 'Owned Facilities'}
              </div>
              <div className="text-lg font-mono font-black text-emerald-400 mt-0.5">
                {assets.length} / {maxAssets}
              </div>
              <div className="text-[11px] text-zinc-400">
                {isAr ? 'يرتفع مع الواجهة' : 'Scales with Front'}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-3">
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'التشغيل اليومي' : 'Daily Fixed OpEx'}
              </div>
              <div className="text-lg font-mono font-black text-amber-300 mt-0.5">
                ${(layingLow ? 0 : totalDailyOpEx).toLocaleString()}/d
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-3">
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'السلائف الكيميائية' : 'Precursor Drums'}
              </div>
              <div className="text-lg font-mono font-black text-purple-300 mt-0.5">
                {precursors}
              </div>
              <div className="text-[11px] text-zinc-400">
                {isAr ? 'من الموانئ (-25%)' : 'Ports (-25% batch)'}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-3">
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'حراس متاحون' : 'Free Enforcers'}
              </div>
              <div className="text-lg font-mono font-black text-sky-300 mt-0.5">
                {freeEnforcers} / {state.gang.enforcers}
              </div>
            </div>

            <div className="col-span-2 md:col-span-1 bg-zinc-900/75 border border-white/[0.06] rounded-xl p-3">
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'قيمة الأصول' : 'Asset Equity'}
              </div>
              <div className="text-lg font-mono font-black text-zinc-100 mt-0.5">
                ${totalEquity.toLocaleString()}
              </div>
            </div>
          </div>

          {(synergies.pharmaTier > 0 || synergies.cannabisTier > 0 || quotaMod.active) && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
              {synergies.pharmaTier > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200 font-semibold">
                  <Stethoscope className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  {isAr
                    ? `تآزر الفارما T${synergies.pharmaTier}: سقف غسيل +${Math.round(synergies.launderCapBonusPct * 100)}% • خامات الكيمياء -${Math.round(synergies.chemInputDiscountPct * 100)}%`
                    : `Pharma Synergy T${synergies.pharmaTier}: +${Math.round(synergies.launderCapBonusPct * 100)}% Safe Launder Cap • -${Math.round(synergies.chemInputDiscountPct * 100)}% Chem Inputs`}
                </span>
              )}
              {synergies.cannabisTier > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-semibold">
                  <Sprout className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  {isAr
                    ? `تآزر القنب T${synergies.cannabisTier}: +${synergies.dailyLoyaltyBonus} ولاء/يوم • خطر التمرد -50%`
                    : `Cannabis Synergy T${synergies.cannabisTier}: +${synergies.dailyLoyaltyBonus} Loyalty/d • -50% Mutiny Risk`}
                </span>
              )}
              {quotaMod.active && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-200 font-semibold">
                  <FlaskConical className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                  {quotaMod.chemInputMult < 1
                    ? isAr
                      ? 'حصص السلائف (مرسوم العرّاب): براميل −25% • خامات كيمياء −15%'
                      : 'Precursor Quota Decree: −25% Drums • −15% Chem Inputs'
                    : isAr
                    ? 'حصار سلائف من العرّاب المعادي: براميل +25% • خامات كيمياء +15%'
                    : 'Hostile Precursor Quota: +25% Drums • +15% Chem Inputs'}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Owned Production Facilities */}
      {assets.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
            <Factory className="w-4 h-4 text-emerald-400" />
            {isAr ? 'منشآتك الإنتاجية النشطة' : 'Your Production Facilities'}
          </h3>

          <div className="grid grid-cols-1 gap-3">
            {assets.map((asset) => {
              const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
              const city = CITY_MAP[asset.cityId];
              const item = COMMODITY_MAP[asset.commodityId];
              const tierCfg = getAssetTierConfig(asset.tier);
              const upgradeCost = getAssetUpgradeCost(asset);
              const maxStorage = getAssetMaxStorage(asset);
              const batchOut = getAssetBatchOutput(asset);
              const dailyOpEx = getAssetDailyOpEx(asset, assets);
              const unitCost = getAssetUnitCostEstimate(asset, assets);
              const dupDrag = getAssetDuplicateDrag(asset, assets);
              const netHeatDay = getAssetDailyHeatRate(asset, state);
              const inSameCity = state.cityId === asset.cityId;
              const methodCooldown = Math.max(0, asset.methodCooldownUntil - state.day);
              const isSealed = asset.sealedDaysLeft > 0;
              const canFitCargo = item ? freeCargo >= item.weight : false;
              const liqInfo = getAssetLiquidationBreakdown(asset);

              return (
                <div
                  key={asset.id}
                  className={`rounded-2xl border p-4 space-y-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)] transition ${
                    asset.sealedDaysLeft > 0
                      ? 'bg-rose-950/25 border-rose-500/50'
                      : asset.mothballed
                      ? 'bg-zinc-950/70 border-white/[0.06]'
                      : 'bg-zinc-950/90 border-white/[0.08] hover:border-white/[0.14]'
                  }`}
                >
                  {/* Top Row */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-zinc-100">
                          {isAr ? bp.nameAr : bp.nameEn}
                        </span>
                        <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                          Tier {asset.tier}/4 • {tierCfg.purity}x {isAr ? 'نقاء' : 'Purity'}
                        </span>
                        {renderPhysicsBadge(asset.typeId, asset.tier)}
                        <span className="text-[10px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded">
                          {isAr ? city?.nameAr : city?.nameEn}
                        </span>
                        {asset.mothballed && (
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold">
                            {isAr ? 'مجمّد (25% مصاريف)' : 'Mothballed (25% OpEx)'}
                          </span>
                        )}
                        {isAssetStorageStandby(asset) && (
                          <span className="text-[10px] bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded font-bold">
                            {isAr ? 'وضع استعداد (30% مصاريف)' : 'Standby (30% OpEx)'}
                          </span>
                        )}
                        {asset.sealedDaysLeft > 0 && (
                          <span className="text-[10px] bg-rose-600/30 text-rose-300 px-1.5 py-0.5 rounded font-bold">
                            {isAr
                              ? `مشمع (${asset.sealedDaysLeft} يوم)`
                              : `SEALED (${asset.sealedDaysLeft}d)`}
                          </span>
                        )}
                        {dupDrag.extraCopies > 0 && (
                          <span
                            title={
                              isAr
                                ? 'تكرار نفس نوع المنشأة يرفع مصاريف التشغيل وحرارة/شك الموقع'
                                : 'Owning duplicate facilities of the same blueprint increases OpEx & DEA pattern Heat/Suspicion'
                            }
                            className="text-[10px] font-mono bg-orange-500/20 border border-orange-500/40 text-orange-300 px-1.5 py-0.5 rounded font-bold"
                          >
                            {isAr
                              ? `ضغط تكرار: تشغيل ×${dupDrag.opExMult} • حرارة ×${dupDrag.heatSuspMult}`
                              : `Dup Drag: OpEx ×${dupDrag.opExMult} • Heat ×${dupDrag.heatSuspMult}`}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono mt-1">
                        {isAr ? 'التكلفة/وحدة:' : 'Est. Unit Cost:'}{' '}
                        <strong className="text-emerald-400">${unitCost}</strong> •{' '}
                        {isAr ? 'تشغيل:' : 'OpEx:'} ${dailyOpEx.toLocaleString()}/d •{' '}
                        {isAr ? 'الدورة:' : 'Cycle:'} {asset.cycleProgress}/{bp.cycleDays}d (+{batchOut}{' '}
                        {isAr ? item?.nameAr : item?.nameEn})
                      </div>
                    </div>

                    {/* Quick Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {upgradeCost !== null && (
                        <button
                          disabled={isCrisis || layingLow || isSealed || totalFunds < upgradeCost}
                          onClick={() => onUpgrade(asset.id)}
                          className="min-h-[38px] sm:min-h-0 flex items-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-2.5 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          T{asset.tier + 1} (${upgradeCost.toLocaleString()})
                        </button>
                      )}

                      <button
                        disabled={isCrisis || isSealed}
                        onClick={() => onToggleMothball(asset.id)}
                        className="min-h-[38px] sm:min-h-0 flex items-center gap-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-amber-300 border border-zinc-700 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer"
                      >
                        {asset.mothballed ? (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            {isAr ? 'استئناف' : 'Resume'}
                          </>
                        ) : (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            {isAr ? 'تجميد' : 'Mothball'}
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isCrisis || isSealed}
                        onClick={() => {
                          if (confirmAssetId === asset.id) {
                            setConfirmAssetId(null);
                            onLiquidate(asset.id);
                          } else {
                            setConfirmAssetId(asset.id);
                          }
                        }}
                        title={
                          liqInfo.stockSalvage > 0
                            ? isAr
                              ? `تصفية مقابل $${liqInfo.totalRefund.toLocaleString()} ($${liqInfo.capExRefund.toLocaleString()} رأس مال + $${liqInfo.stockSalvage.toLocaleString()} تصفية مخزون 50%)`
                              : `Liquidate for $${liqInfo.totalRefund.toLocaleString()} ($${liqInfo.capExRefund.toLocaleString()} CapEx + $${liqInfo.stockSalvage.toLocaleString()} 50% stock salvage)`
                            : isAr
                            ? `تصفية مقابل $${liqInfo.totalRefund.toLocaleString()}`
                            : `Liquidate for $${liqInfo.totalRefund.toLocaleString()}`
                        }
                        className={`min-h-[38px] sm:min-h-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-bold border cursor-pointer transition disabled:opacity-30 ${
                          confirmAssetId === asset.id
                            ? 'bg-rose-600 text-white border-rose-400'
                            : 'bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border-rose-600/40'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirmAssetId === asset.id
                          ? isAr
                            ? `تأكيد (+$${liqInfo.totalRefund.toLocaleString()})؟`
                            : `Confirm (+$${liqInfo.totalRefund.toLocaleString()})?`
                          : isAr
                          ? 'تصفية (55%)'
                          : 'Sell (55%)'}
                      </button>
                    </div>
                  </div>

                  {/* Storage, Heat & Garrison Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-zinc-900/70 border border-white/[0.06] rounded-xl p-3">
                    {/* Site Storage + Collect */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-zinc-400">
                          {isAr ? 'مخزون الموقع' : 'Site Storage'}
                        </span>
                        <span className="font-mono font-bold text-sky-300">
                          {asset.storedQty} / {maxStorage}
                        </span>
                      </div>
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            asset.storedQty >= maxStorage ? 'bg-rose-500' : 'bg-sky-500'
                          }`}
                          style={{
                            width: `${Math.min(100, (asset.storedQty / maxStorage) * 100)}%`,
                          }}
                        />
                      </div>
                      <button
                        disabled={isCrisis || layingLow || isSealed || !inSameCity || asset.storedQty <= 0 || !canFitCargo}
                        onClick={() => onCollect(asset.id)}
                        className="w-full flex items-center justify-center gap-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white py-1 rounded-lg font-bold cursor-pointer mt-1"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        {isSealed
                          ? isAr
                            ? `مشمّع (${asset.sealedDaysLeft}ي)`
                            : `Sealed (${asset.sealedDaysLeft}d)`
                          : !inSameCity
                          ? isAr
                            ? `سافر إلى ${city?.nameAr} للاستلام`
                            : `Travel to ${city?.nameEn} to collect`
                          : asset.storedQty > 0 && !canFitCargo
                          ? isAr
                            ? 'شنطتك ممتلئة (حرّر مساحة)'
                            : 'Cargo Full (Free Space)'
                          : isAr
                          ? `استلام (${asset.storedQty})`
                          : `Collect (${asset.storedQty})`}
                      </button>
                    </div>

                    {/* Asset Heat */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-zinc-400 flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5 text-rose-400" />
                          {isAr ? 'حرارة الموقع (Raid >= 65%)' : 'Asset Heat (Raid >= 65%)'}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            asset.assetHeat >= 65
                              ? 'text-rose-400'
                              : asset.assetHeat >= 40
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {Math.round(asset.assetHeat)}% (
                          {netHeatDay > 0 ? `+${netHeatDay}` : netHeatDay}/d)
                        </span>
                      </div>
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            asset.assetHeat >= 65
                              ? 'bg-rose-500'
                              : asset.assetHeat >= 40
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, asset.assetHeat)}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {asset.retoolDaysLeft > 0
                          ? isAr
                            ? `إعادة تجهيز خط الإنتاج (${asset.retoolDaysLeft} يوم متبقي)`
                            : `Retooling line (${asset.retoolDaysLeft}d left)`
                          : isAr
                          ? 'تغطية شركة الواجهة تخفض الحرارة 55%.'
                          : 'Shell Corp Cover cuts Asset Heat by 55%.'}
                      </div>
                    </div>

                    {/* Site Garrison Summary */}
                    {(() => {
                      const gEval = computeGarrisonDefenseScore(asset, state);
                      return (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-zinc-400 flex items-center gap-1">
                              <Shield className="w-3.5 h-3.5 text-sky-400" />
                              {isAr ? 'حامية الموقع' : 'Site Garrison'}
                            </span>
                            <span className="font-mono font-bold text-zinc-100">
                              {asset.garrison}{' '}
                              <span className="text-zinc-500 font-normal">
                                ({gEval.defendOddsPct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                gEval.defendOddsPct >= 75
                                  ? 'bg-emerald-500'
                                  : gEval.defendOddsPct >= 40
                                  ? 'bg-amber-400'
                                  : 'bg-sky-500'
                              }`}
                              style={{ width: `${Math.min(100, gEval.defendOddsPct)}%` }}
                            />
                          </div>
                          <div className="text-[10px] font-mono text-zinc-400 flex flex-wrap items-center justify-between gap-1">
                            <span>
                              {isAr
                                ? `القوة: ${gEval.defenseScore}/${gEval.requiredDefense}`
                                : `Power: ${gEval.defenseScore}/${gEval.requiredDefense}`}
                            </span>
                            {asset.garrison > 0 && (
                              <span className="text-emerald-300/90">
                                {isAr ? `نجاة ${gEval.avgSurvivability.toFixed(1)}×` : `Surv ${gEval.avgSurvivability.toFixed(1)}×`}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Per-Rank Garrison Assignment Grid (4 Fighter Ranks • Distinct Symbols • Side-by-Side − / +) */}
                  {(() => {
                    const gEval = computeGarrisonDefenseScore(asset, state);
                    const rankMeta: Record<
                      CombatRankId,
                      {
                        icon: typeof Users;
                        shortAr: string;
                        shortEn: string;
                        badgeCls: string;
                        plusCls: string;
                      }
                    > = {
                      soldiers: {
                        icon: Users,
                        shortAr: 'جنود',
                        shortEn: 'Soldiers',
                        badgeCls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
                        plusCls: 'bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200 border-emerald-500/45',
                      },
                      sicarios: {
                        icon: Crosshair,
                        shortAr: 'سيكاريو',
                        shortEn: 'Sicarios',
                        badgeCls: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
                        plusCls: 'bg-amber-500/25 hover:bg-amber-500/40 text-amber-200 border-amber-500/45',
                      },
                      militia: {
                        icon: ShieldAlert,
                        shortAr: 'ميليشيا',
                        shortEn: 'Militia',
                        badgeCls: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
                        plusCls: 'bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 border-sky-500/45',
                      },
                      specops: {
                        icon: Star,
                        shortAr: 'قوات خاصة',
                        shortEn: 'SpecOps',
                        badgeCls: 'text-rose-300 bg-rose-500/15 border-rose-500/30',
                        plusCls: 'bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 border-rose-500/45',
                      },
                    };
                    return (
                      <div
                        data-garrison-ranks="true"
                        className="bg-zinc-950/75 border border-white/[0.06] rounded-xl p-2.5 space-y-2 min-w-0 overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
                          <span className="font-bold text-zinc-300 flex items-center gap-1">
                            <Shield className="w-3 h-3 text-sky-400 shrink-0" />
                            {isAr ? 'تخصيص حراسة الموقع حسب نوع المقاتل' : 'Assign Site Garrison by Fighter Type'}
                          </span>
                          <span className="text-zinc-400">
                            {isAr ? `متاح بالاحتياط: ${freeEnforcers}` : `Reserve Free: ${freeEnforcers}`}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0">
                          {COMBAT_RANKS.map((rk) => {
                            const meta = rankMeta[rk.id];
                            const Icon = meta.icon;
                            const assigned = gEval.units[rk.id];
                            const avail = freeByRank[rk.id];
                            return (
                              <div
                                key={rk.id}
                                data-garrison-rank={rk.id}
                                className={`rounded-lg border p-2 space-y-1.5 min-w-0 ${
                                  assigned > 0
                                    ? 'bg-zinc-900/95 border-white/[0.14]'
                                    : 'bg-zinc-950/70 border-white/[0.06]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <span
                                    title={isAr ? `${rk.nameAr} (${rk.baseFirepower} FP • نجاة ${rk.survivability}×)` : `${rk.nameEn} (${rk.baseFirepower} FP • Surv ${rk.survivability}×)`}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold truncate ${meta.badgeCls}`}
                                  >
                                    <Icon className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{isAr ? meta.shortAr : meta.shortEn}</span>
                                  </span>
                                  <span className="font-mono font-black text-xs text-zinc-100 shrink-0">
                                    {assigned}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[9px] font-mono text-zinc-400">
                                  <span>{rk.baseFirepower} FP</span>
                                  <span className={avail > 0 ? 'text-emerald-400' : 'text-zinc-600'}>
                                    {isAr ? `متاح ${avail}` : `Free ${avail}`}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1">
                                  <button
                                    type="button"
                                    disabled={isCrisis || assigned <= 0}
                                    aria-label={isAr ? `سحب 1 ${meta.shortAr}` : `Remove 1 ${meta.shortEn}`}
                                    onClick={() => onAssignGarrison(asset.id, -1, rk.id)}
                                    className="min-h-[34px] rounded-md bg-zinc-800 hover:bg-zinc-700 active:scale-95 disabled:opacity-25 border border-white/[0.08] text-zinc-200 flex items-center justify-center cursor-pointer transition"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isCrisis || isSealed || avail <= 0}
                                    aria-label={isAr ? `تعيين 1 ${meta.shortAr}` : `Assign 1 ${meta.shortEn}`}
                                    onClick={() => onAssignGarrison(asset.id, 1, rk.id)}
                                    className={`min-h-[34px] rounded-md active:scale-95 disabled:opacity-25 border flex items-center justify-center cursor-pointer transition ${meta.plusCls}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Line, Production Method & Input Contract Selectors */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">
                        {isAr ? 'خط الإنتاج (تجهيز يومان)' : 'Product Line (2d retool)'}
                      </label>
                      <select
                        disabled={isCrisis || isSealed || asset.storedQty > 0 || bp.allowedCommodities.length <= 1}
                        value={asset.commodityId}
                        onChange={(e) => onSwitchCommodity(asset.id, e.target.value)}
                        className="w-full min-h-[44px] md:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 md:py-1.5 text-base md:text-xs text-zinc-100 disabled:opacity-50"
                      >
                        {bp.allowedCommodities.map((cid) => (
                          <option key={cid} value={cid}>
                            {isAr ? COMMODITY_MAP[cid]?.nameAr : COMMODITY_MAP[cid]?.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">
                        {isAr
                          ? `أسلوب التشغيل ${methodCooldown > 0 ? `(متاح بعد ${methodCooldown}d)` : ''}`
                          : `Production Method ${methodCooldown > 0 ? `(${methodCooldown}d cd)` : ''}`}
                      </label>
                      <select
                        disabled={isCrisis || isSealed || methodCooldown > 0}
                        value={asset.method}
                        onChange={(e) =>
                          onSetMethod(asset.id, e.target.value as ProductionMethod)
                        }
                        className="w-full min-h-[44px] md:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 md:py-1.5 text-base md:text-xs text-zinc-100 disabled:opacity-50"
                      >
                        {(Object.keys(PRODUCTION_METHODS) as ProductionMethod[]).map((m) => {
                          const cfg = PRODUCTION_METHODS[m];
                          const locked = state.frontLevel < cfg.minFrontLevel;
                          return (
                            <option key={m} value={m} disabled={locked}>
                              {isAr ? cfg.nameAr : cfg.nameEn}{' '}
                              {locked ? `(Front Lv.${cfg.minFrontLevel + 1})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">
                        {isAr ? 'عقد الإمداد والمدخلات' : 'Input Supply Contract'}
                      </label>
                      <select
                        disabled={isCrisis || isSealed}
                        value={asset.inputContract}
                        onChange={(e) =>
                          onSetContract(asset.id, e.target.value as InputContractType)
                        }
                        className="w-full min-h-[44px] md:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 md:py-1.5 text-base md:text-xs text-zinc-100"
                      >
                        {(Object.keys(INPUT_CONTRACTS) as InputContractType[]).map((cId) => {
                          const cfg = INPUT_CONTRACTS[cId];
                          const locked = state.frontLevel < cfg.minFrontLevel;
                          return (
                            <option key={cId} value={cId} disabled={locked}>
                              {isAr ? cfg.nameAr : cfg.nameEn}{' '}
                              {locked ? `(Front Lv.${cfg.minFrontLevel + 1})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Build New Production Asset Catalog */}
      <div data-tour="assets-blueprints" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-zinc-100">
            {isAr
              ? 'تأسيس أصل إنتاجي جديد (فيزياء التصنيع الثلاثية)'
              : 'Establish New Production Asset (3-Physics Economy)'}
          </h3>
          {maxAssets === 0 && (
            <span className="text-amber-400 font-bold text-[11px]">
              {isAr
                ? 'رقِّ الواجهة الشرعية إلى Lv.2 (Car Wash) لفتح أول أصل إنتاجي.'
                : 'Upgrade Legal Front to Lv.2 (Car Wash) to unlock your first facility.'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ASSET_BLUEPRINTS.map((bp) => {
            const eligibleCities = bp.agricultural
              ? CITIES.filter(
                  (c) =>
                    bp.idealCities.includes(c.id) &&
                    (c.unlockMinNetWorth === 0 || netWorth >= c.unlockMinNetWorth)
                )
              : CITIES.filter(
                  (c) => c.unlockMinNetWorth === 0 || netWorth >= c.unlockMinNetWorth
                );

            const defaultCity =
              selectedCities[bp.id] &&
              eligibleCities.some((c) => c.id === selectedCities[bp.id])
                ? selectedCities[bp.id]
                : eligibleCities.find((c) => bp.idealCities.includes(c.id))?.id ||
                  eligibleCities[0]?.id ||
                  '';

            const unlocked =
              state.frontLevel >= bp.unlockFrontLevel &&
              netWorth >= bp.unlockNetWorth;
            const atCap = assets.length >= maxAssets;
            const buildCapExInfo = getAssetBuildCapEx(bp.id, assets);
            const canBuild =
              unlocked &&
              !atCap &&
              Boolean(defaultCity) &&
              totalFunds >= buildCapExInfo.cost;

            const defCommodity = COMMODITY_MAP[bp.defaultCommodityId];
            const estUnitCost = Math.round(
              (bp.baseDailyOpEx * bp.cycleDays + bp.baseInputPerBatch) /
                bp.baseBatchOutput
            );

            return (
              <div
                key={bp.id}
                className={`border rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                  unlocked
                    ? 'bg-zinc-950/90 border-white/[0.08] hover:border-white/[0.15]'
                    : 'bg-zinc-950/60 border-white/[0.05] opacity-60'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-zinc-100">
                          {isAr ? bp.nameAr : bp.nameEn}
                        </span>
                        {renderPhysicsBadge(bp.id, 1)}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {isAr ? bp.descAr : bp.descEn}
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <span className="font-mono font-bold text-emerald-400 block">
                        ${buildCapExInfo.cost.toLocaleString()}
                      </span>
                      {buildCapExInfo.existingCopies > 0 && (
                        <span className="text-[10px] font-mono text-orange-300">
                          {isAr
                            ? `نسخة #${buildCapExInfo.existingCopies + 1} (×${buildCapExInfo.mult})`
                            : `Copy #${buildCapExInfo.existingCopies + 1} (×${buildCapExInfo.mult})`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                    <span>
                      {isAr ? 'السلعة:' : 'Line:'}{' '}
                      <strong>
                        {isAr ? defCommodity?.nameAr : defCommodity?.nameEn}
                      </strong>
                    </span>
                    <span>
                      {isAr ? 'التكلفة/وحدة:' : 'Unit Cost:'} ~${estUnitCost}
                    </span>
                    <span>
                      {isAr ? 'تشغيل:' : 'OpEx:'} ${bp.baseDailyOpEx}/d
                    </span>
                    <span>
                      {isAr ? 'إنتاج:' : 'Batch:'} {bp.baseBatchOutput}/{bp.cycleDays}d
                    </span>
                    <span className="text-rose-400">
                      Heat: +{bp.baseHeatPerDay}/d
                    </span>
                    <span className="text-purple-300">
                      Susp: +{bp.baseSuspPerDay}/d
                    </span>
                  </div>
                </div>

                {!unlocked ? (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-semibold pt-2 border-t border-zinc-800">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    {isAr
                      ? `يتطلب ثروة $${bp.unlockNetWorth.toLocaleString()} + واجهة Lv.${bp.unlockFrontLevel + 1}`
                      : `Requires $${bp.unlockNetWorth.toLocaleString()} Net Worth + Front Lv.${bp.unlockFrontLevel + 1}`}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-zinc-800">
                    <select
                      value={defaultCity}
                      onChange={(e) =>
                        setSelectedCities((prev) => ({
                          ...prev,
                          [bp.id]: e.target.value,
                        }))
                      }
                      className="w-full sm:flex-1 min-h-[44px] sm:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-zinc-100"
                    >
                      {eligibleCities.map((c) => {
                        const isIdeal = bp.idealCities.includes(c.id);
                        return (
                          <option key={c.id} value={c.id}>
                            {isAr ? c.nameAr : c.nameEn}{' '}
                            {isIdeal
                              ? isAr
                                ? '(مثالي)'
                                : '(Ideal)'
                              : isAr
                              ? '(+45% مدخلات وحرارة أعلى)'
                              : '(+45% inputs & high Heat)'}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      disabled={isCrisis || layingLow || !canBuild}
                      onClick={() => onBuild(bp.id, defaultCity)}
                      className="w-full sm:w-auto min-h-[42px] sm:min-h-0 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg font-bold cursor-pointer shrink-0"
                    >
                      {atCap
                        ? isAr
                          ? 'الحد الأقصى'
                          : 'At Cap'
                        : isAr
                        ? 'تأسيس'
                        : 'Build'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
