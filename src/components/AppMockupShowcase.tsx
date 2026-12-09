import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  DEMO_INGREDIENTS,
  type DishMatchResult,
  type MatchTier,
  matchKitchenIngredients,
} from '../shared/pantryDemo';

const DEFAULT_SELECTION = [
  'Tomatoes',
  'Scotch Bonnet',
  'Onions',
  'Long-grain Rice',
  'Ripe Plantain',
  'Palm Oil',
  'Crayfish',
  'Egusi Seeds',
];

const PANTRY_PRESETS: Array<{ label: string; items: string[] }> = [
  {
    label: 'Jollof & Grill Prep',
    items: ['Tomatoes', 'Scotch Bonnet', 'Onions', 'Long-grain Rice', 'Ripe Plantain'],
  },
  {
    label: 'Soup Pot Staples',
    items: ['Egusi Seeds', 'Ugu Leaves', 'Palm Oil', 'Crayfish', 'Scotch Bonnet'],
  },
  {
    label: 'Quick Breakfast',
    items: ['Yam', 'Tomatoes', 'Scotch Bonnet', 'Onions'],
  },
];

const TIER_STYLES: Record<
  MatchTier,
  { badgeBg: string; badgeText: string; border: string }
> = {
  'Ready to Cook': {
    badgeBg: 'bg-[#DCE8DC]',
    badgeText: 'text-[#193628]',
    border: 'border-[#244B38]/25',
  },
  'Possible with Substitutions': {
    badgeBg: 'bg-[#E99A45]/20',
    badgeText: 'text-[#8C4D0B]',
    border: 'border-[#E99A45]/35',
  },
  'Almost There': {
    badgeBg: 'bg-[#EFE9DA]',
    badgeText: 'text-[#343A34]',
    border: 'border-[#343A34]/15',
  },
};

export function AppMockupShowcase() {
  const [selected, setSelected] = useState<string[]>(DEFAULT_SELECTION);
  const [tierFilter, setTierFilter] = useState<'All' | MatchTier>('All');
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);

  const toggleIngredient = (item: string) => {
    setSelected((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const rankedMatches = useMemo(
    () => matchKitchenIngredients(selected),
    [selected]
  );

  const filteredMatches = useMemo(() => {
    const base = rankedMatches.filter((m) => m.matched.length > 0);
    if (tierFilter === 'All') return base.slice(0, 4);
    return base.filter((m) => m.tier === tierFilter).slice(0, 4);
  }, [rankedMatches, tierFilter]);

  const activeRecipe: DishMatchResult | undefined = rankedMatches.find(
    (m) => m.dish.id === activeRecipeId
  );

  const readyCount = rankedMatches.filter((m) => m.tier === 'Ready to Cook').length;
  const subCount = rankedMatches.filter((m) => m.tier === 'Possible with Substitutions').length;
  const almostCount = rankedMatches.filter((m) => m.tier === 'Almost There' && m.matched.length > 0).length;

  return (
    <div
      className="bg-[#FFFFFF] rounded-3xl border border-[#343A34]/12 shadow-sm p-5 sm:p-7 flex flex-col justify-between"
      aria-label="Interactive ByteBowl kitchen pantry matcher demonstration"
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#343A34]/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#244B38] text-[#F7F3E9] flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-bold text-[#343A34]">Interactive Kitchen Match Demo</p>
              <p className="text-xs text-[#343A34]/65">
                Tap pantry staples below to test real-time recipe sorting
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-mono tabular-nums text-[#244B38] font-semibold bg-[#DCE8DC]/60 px-2.5 py-1 rounded-lg">
              {selected.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setSelected(DEFAULT_SELECTION);
                setTierFilter('All');
                setActiveRecipeId(null);
              }}
              aria-label="Reset sample kitchen ingredients"
              className="p-2 rounded-lg text-[#343A34]/65 hover:text-[#244B38] hover:bg-[#F7F3E9] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Presets + Ingredient Selector */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#244B38]">
              1. Pick Ingredients in Your Kitchen
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {PANTRY_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSelected(preset.items);
                    setActiveRecipeId(null);
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#EFE9DA] text-[#343A34] hover:bg-[#DCE8DC] transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSelected([]);
                  setActiveRecipeId(null);
                }}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-[#343A34]/65 hover:text-[#343A34] cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {DEMO_INGREDIENTS.map((item) => {
              const active = selected.includes(item);
              return (
                <motion.button
                  key={item}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => toggleIngredient(item)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[#244B38] text-[#F7F3E9] border-[#244B38] shadow-xs'
                      : 'bg-[#F7F3E9] text-[#343A34] border-[#343A34]/15 hover:border-[#244B38]/40'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  <span>{item}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Tier Filter & Live Match Results */}
        <div className="pt-4 border-t border-[#343A34]/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#244B38]">
              2. Curated Recipe Matches
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'All', count: rankedMatches.filter((m) => m.matched.length > 0).length },
                  { id: 'Ready to Cook', count: readyCount },
                  { id: 'Possible with Substitutions', count: subCount },
                  { id: 'Almost There', count: almostCount },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTierFilter(tab.id);
                    setActiveRecipeId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                    tierFilter === tab.id
                      ? 'bg-[#244B38] text-[#F7F3E9]'
                      : 'bg-[#F7F3E9] text-[#343A34]/75 hover:bg-[#EFE9DA]'
                  }`}
                >
                  {tab.id === 'Possible with Substitutions' ? 'Substitutions' : tab.id} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {activeRecipe ? (
              <motion.div
                key={`recipe-${activeRecipe.dish.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="rounded-2xl bg-[#F7F3E9] border border-[#343A34]/12 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveRecipeId(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#244B38] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Back to matches</span>
                  </button>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                      TIER_STYLES[activeRecipe.tier].badgeBg
                    } ${TIER_STYLES[activeRecipe.tier].badgeText}`}
                  >
                    {activeRecipe.tier}
                  </span>
                </div>

                <div>
                  <h3 className="font-editorial text-xl font-bold text-[#244B38]">
                    {activeRecipe.dish.name}
                  </h3>
                  <p className="text-xs text-[#343A34]/65 mt-0.5">
                    {activeRecipe.dish.region} · {activeRecipe.dish.cookTime}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#FFFFFF] border border-[#343A34]/10 p-3">
                    <p className="font-semibold text-[#244B38] mb-1">In your pantry</p>
                    <p className="text-[#343A34]/80">
                      {activeRecipe.matched.join(', ') || 'None yet'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FFFFFF] border border-[#343A34]/10 p-3">
                    <p className="font-semibold text-[#343A34] mb-1">Missing items</p>
                    <p className="text-[#343A34]/80">
                      {activeRecipe.missing.length > 0
                        ? activeRecipe.missing.join(', ')
                        : 'Nothing missing — ready now'}
                    </p>
                  </div>
                </div>

                {activeRecipe.substitutionNotes.length > 0 && (
                  <div className="rounded-xl bg-[#FFFFFF] border border-[#E99A45]/45 p-3 text-xs text-[#343A34]">
                    <span className="font-semibold text-[#8C4D0B]">Kitchen Swap Note: </span>
                    <span>{activeRecipe.substitutionNotes[0]}</span>
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#244B38] mb-2">
                    Practical Cooking Instructions
                  </p>
                  <ol className="space-y-2 text-xs text-[#343A34]/85 list-decimal list-inside">
                    {activeRecipe.dish.steps.map((step, i) => (
                      <li key={i} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="matches-list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-2.5"
              >
                {filteredMatches.length === 0 ? (
                  <div className="rounded-2xl bg-[#F7F3E9] p-5 border border-[#343A34]/10 text-sm text-[#343A34]/75">
                    Select ingredients above or switch filter tabs to view matching Nigerian dishes.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredMatches.map((item) => {
                      const style = TIER_STYLES[item.tier];
                      return (
                        <motion.button
                          key={item.dish.id}
                          layout
                          type="button"
                          onClick={() => setActiveRecipeId(item.dish.id)}
                          whileHover={{ y: -2 }}
                          className={`text-left rounded-2xl bg-[#F7F3E9] hover:bg-[#EFE9DA] border ${style.border} p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2.5`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${style.badgeBg} ${style.badgeText}`}
                              >
                                {item.tier}
                              </span>
                              <span className="font-mono tabular-nums text-xs font-bold text-[#244B38]">
                                {item.matchPercent}%
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#343A34] leading-snug">
                              {item.dish.name}
                            </h3>
                            <p className="text-xs text-[#343A34]/65">
                              {item.dish.region} · {item.dish.cookTime}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-[#343A34]/10 space-y-1">
                            <p className="text-[11px] text-[#343A34]/80 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-[#244B38] shrink-0" aria-hidden="true" />
                              <span>
                                {item.matched.length}/{item.dish.coreIngredients.length} staples matched
                              </span>
                            </p>
                            {item.substitutionNotes.length > 0 && (
                              <p className="text-[11px] text-[#8C4D0B] flex items-center gap-1 line-clamp-1">
                                <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>Swap tip available</span>
                              </p>
                            )}
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-5 pt-3.5 border-t border-[#343A34]/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#343A34]/70">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#E99A45]" aria-hidden="true" />
          <span>Curated recipe discovery — not a grocery delivery or restaurant checkout</span>
        </span>
        <span className="font-semibold text-[#244B38]">Tap any dish card for steps</span>
      </div>
    </div>
  );
}
