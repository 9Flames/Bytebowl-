export type MatchTier =
  | 'Ready to Cook'
  | 'Possible with Substitutions'
  | 'Almost There';

export interface CuratedDish {
  id: string;
  name: string;
  region: string;
  cookTime: string;
  coreIngredients: string[];
  substitutions: Record<string, string>;
  steps: string[];
}

export interface DishMatchResult {
  dish: CuratedDish;
  tier: MatchTier;
  matched: string[];
  missing: string[];
  substitutionNotes: string[];
  matchPercent: number;
}

export const DEMO_INGREDIENTS = [
  'Tomatoes',
  'Scotch Bonnet',
  'Onions',
  'Long-grain Rice',
  'Ripe Plantain',
  'Egusi Seeds',
  'Ugu Leaves',
  'Palm Oil',
  'Crayfish',
  'Catfish',
  'Yam',
  'Black-eyed Beans',
] as const;

export const CURATED_DEMO_DISHES: CuratedDish[] = [
  {
    id: 'jollof-dodo',
    name: 'Smoky Party Jollof & Fried Plantain',
    region: 'Classic Nigerian Kitchen',
    cookTime: '45 min',
    coreIngredients: ['Tomatoes', 'Scotch Bonnet', 'Onions', 'Long-grain Rice', 'Ripe Plantain'],
    substitutions: {
      'Ripe Plantain': 'Serve alongside roasted yam slices or coleslaw if plantain is unavailable.',
    },
    steps: [
      'Blend tomatoes, scotch bonnet, and onions smoothly, then boil down until thick and rich.',
      'Fry the reduced pepper base in seasoned oil with bay leaf and thyme until fragrant.',
      'Stir in rinsed long-grain rice, add stock, cover tightly, and steam over low heat.',
      'Slice and pan-fry ripe plantains until golden brown to serve alongside.',
    ],
  },
  {
    id: 'egusi-ugu',
    name: 'Lump-Style Egusi & Ugu Soup',
    region: 'Southern & Eastern Nigeria',
    cookTime: '40 min',
    coreIngredients: ['Egusi Seeds', 'Ugu Leaves', 'Palm Oil', 'Crayfish', 'Scotch Bonnet'],
    substitutions: {
      'Ugu Leaves': 'Fresh spinach or bitterleaf works cleanly as a leafy substitute.',
    },
    steps: [
      'Mix ground egusi seeds with minced onion and a splash of warm water to form a thick paste.',
      'Warm palm oil gently, drop spoonfuls of egusi paste in, and allow curds to set before stirring.',
      'Pour in hot stock with crayfish and scotch bonnet, simmering 15 minutes until rich.',
      'Fold in shredded ugu leaves last and rest 3 minutes off the heat.',
    ],
  },
  {
    id: 'catfish-peppersoup',
    name: 'Aromatic Catfish Pepper Soup',
    region: 'Riverine & Delta Kitchen',
    cookTime: '30 min',
    coreIngredients: ['Catfish', 'Scotch Bonnet', 'Onions', 'Crayfish'],
    substitutions: {
      Crayfish: 'Use dried prawn powder or boost broth with toasted ehuru spice.',
    },
    steps: [
      'Rinse fresh catfish cuts with warm water and lime to remove surface slime cleanly.',
      'Simmer water with chopped onions, scotch bonnet, ground crayfish, and pepper soup spice.',
      'Lower catfish gently into the aromatic broth and poach without stirring to keep pieces intact.',
      'Finish with torn scent leaf right before serving hot.',
    ],
  },
  {
    id: 'beans-plantain',
    name: 'Honey Beans & Fried Plantain',
    region: 'Western Nigeria Everyday',
    cookTime: '50 min',
    coreIngredients: ['Black-eyed Beans', 'Palm Oil', 'Onions', 'Scotch Bonnet', 'Ripe Plantain'],
    substitutions: {
      'Ripe Plantain': 'Pair with boiled yam or toasted garri if ripe plantain is out of stock.',
    },
    steps: [
      'Simmer sorted beans with chopped onions until creamy and tender.',
      'Bleach palm oil gently, then fry coarse scotch bonnet and onion sauce until deep red.',
      'Fry sliced ripe plantain rounds and serve hot alongside the beans and sauce.',
    ],
  },
  {
    id: 'yam-egg-stew',
    name: 'Boiled Yam & Pepper Sauce',
    region: 'Quick Home Breakfast',
    cookTime: '25 min',
    coreIngredients: ['Yam', 'Tomatoes', 'Scotch Bonnet', 'Onions', 'Palm Oil'],
    substitutions: {
      'Palm Oil': 'Substitute neutral vegetable oil for a lighter tomato-pepper stew.',
    },
    steps: [
      'Peel, slice, and rinse yam rounds; boil in lightly salted water until fork-tender.',
      'Sauté chopped onions, tomatoes, and scotch bonnet in palm oil until glossy.',
      'Serve warm yam slices with the thick pepper sauce.',
    ],
  },
];

export function matchKitchenIngredients(
  selectedIngredients: string[],
  dishes: CuratedDish[] = CURATED_DEMO_DISHES
): DishMatchResult[] {
  const selectedSet = new Set(selectedIngredients);

  const results = dishes.map((dish): DishMatchResult => {
    const matched = dish.coreIngredients.filter((ing) => selectedSet.has(ing));
    const missing = dish.coreIngredients.filter((ing) => !selectedSet.has(ing));
    const matchPercent = Math.round((matched.length / dish.coreIngredients.length) * 100);

    const substitutionNotes = missing
      .filter((item) => Boolean(dish.substitutions[item]))
      .map((item) => `${item}: ${dish.substitutions[item]}`);

    let tier: MatchTier;
    if (missing.length === 0) {
      tier = 'Ready to Cook';
    } else if (
      missing.length === 1 &&
      Boolean(dish.substitutions[missing[0]]) &&
      matched.length >= 2
    ) {
      tier = 'Possible with Substitutions';
    } else {
      tier = 'Almost There';
    }

    return {
      dish,
      tier,
      matched,
      missing,
      substitutionNotes,
      matchPercent,
    };
  });

  const tierPriority: Record<MatchTier, number> = {
    'Ready to Cook': 0,
    'Possible with Substitutions': 1,
    'Almost There': 2,
  };

  return results.sort((a, b) => {
    if (tierPriority[a.tier] !== tierPriority[b.tier]) {
      return tierPriority[a.tier] - tierPriority[b.tier];
    }
    return b.matchPercent - a.matchPercent;
  });
}
