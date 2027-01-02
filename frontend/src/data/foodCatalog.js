/**
 * Stitch Design System catalog helpers for ProtiDesk Buyer Marketplace.
 * Maps existing stalls & items to Stitch categories, photography, and featured picks
 * without breaking existing localStorage state or Partner/Admin logic.
 */

export const FOOD_CATEGORIES = [
  {
    id: 'HIGH_PROTEIN',
    label: 'High Protein',
    icon: 'Dumbbell',
    tone: 'fresh',
    matchKeywords: ['protein', 'paneer', 'egg', 'chana', 'chickpea', 'sprout', 'wrap'],
  },
  {
    id: 'FRESH_FRUITS',
    label: 'Fresh Fruits',
    icon: 'Apple',
    tone: 'warm',
    matchKeywords: ['fruit', 'chia', 'banana', 'seasonal', 'berry'],
  },
  {
    id: 'SPROUTS_SALADS',
    label: 'Sprouts & Salads',
    icon: 'Salad',
    tone: 'fresh',
    matchKeywords: ['sprout', 'salad', 'moong', 'chaat', 'corn'],
  },
  {
    id: 'HEALTHY_BREAKFAST',
    label: 'Healthy Breakfast',
    icon: 'Sun',
    tone: 'warm',
    matchKeywords: ['poha', 'breakfast', 'toast', 'egg', 'oats'],
  },
  {
    id: 'OATS_SMOOTHIES',
    label: 'Oats & Smoothies',
    icon: 'Coffee',
    tone: 'fresh',
    matchKeywords: ['oats', 'smoothie', 'almond', 'shake'],
  },
  {
    id: 'SNACKS',
    label: 'Snacks',
    icon: 'Utensils',
    tone: 'warm',
    matchKeywords: ['makhana', 'chana', 'corn', 'cake', 'snack', 'peanut'],
  },
];

export const HERO_IMAGE = '/images/hero_healthy_bowls.jpg';

const STALL_IMAGE_FALLBACKS = [
  '/images/stall_raju_cart.jpg',
  '/images/stall_freshbowl_popup.jpg',
  '/images/hygiene_stall_photo.jpg',
  '/images/oats_smoothie.jpg',
];

export function getStallImage(stall, index = 0) {
  if (stall?.image) return stall.image;
  const name = (stall?.name || '').toLowerCase();
  if (name.includes('raju') || name.includes('sprout')) return '/images/stall_raju_cart.jpg';
  if (
    name.includes('freshbowl') ||
    name.includes('pop-up') ||
    name.includes('popup') ||
    name.includes('morning')
  ) {
    return '/images/stall_freshbowl_popup.jpg';
  }
  if (name.includes('suresh') || name.includes('corn') || name.includes('corner')) {
    return '/images/hygiene_stall_photo.jpg';
  }
  if (name.includes('paneer') || name.includes('greenbowl') || name.includes('bowl')) {
    return '/images/paneer_bowl.jpg';
  }
  if (name.includes('fruit') || name.includes('amma')) return '/images/fruit_bowl.jpg';
  if (name.includes('smoothie') || name.includes('nutri') || name.includes('blend') || name.includes('oats')) {
    return '/images/oats_smoothie.jpg';
  }
  return STALL_IMAGE_FALLBACKS[index % STALL_IMAGE_FALLBACKS.length];
}

export function getItemImage(item) {
  if (item?.image) return item.image;
  const name = (item?.name || '').toLowerCase();
  if (name.includes('poha')) return '/images/kanda_poha.jpg';
  if (name.includes('oats') || name.includes('smoothie')) {
    return '/images/oats_smoothie.jpg';
  }
  if (name.includes('toast') || name.includes('peanut')) {
    return '/images/pb_fruit_toast.jpg';
  }
  if (name.includes('wrap') || name.includes('roll') || name.includes('egg')) {
    return '/images/food_egg_wrap.jpg';
  }
  if (name.includes('makhana') || name.includes('corn') || name.includes('chana')) {
    return '/images/food_makhana_snack.jpg';
  }
  if (name.includes('paneer') || name.includes('chickpea')) return '/images/paneer_bowl.jpg';
  if (name.includes('sprout') || name.includes('moong') || name.includes('chaat')) {
    return '/images/sprouts_chaat.jpg';
  }
  if (
    name.includes('fruit') ||
    name.includes('chia') ||
    name.includes('banana') ||
    name.includes('rice cake')
  ) {
    return '/images/fruit_bowl.jpg';
  }
  return '/images/kanda_poha.jpg';
}

export function getStallDistanceLabel(stall, computedMeters) {
  if (typeof computedMeters === 'number' && Number.isFinite(computedMeters)) {
    if (computedMeters < 1000) return `${Math.round(computedMeters)} m`;
    return `${(computedMeters / 1000).toFixed(1)} km`;
  }
  return stall?.distanceLabel || '450 m';
}

export function getStallPrepTime(stall) {
  return stall?.prepTime || '8–12 mins';
}

export function getStallStartingPrice(stall) {
  if (!stall?.items?.length) return 50;
  return Math.min(
    ...stall.items.map((item) =>
      stall.clearOutActive ? Math.round(item.price * 0.75) : item.price
    )
  );
}

export function itemMatchesCategory(item, categoryId) {
  if (!categoryId || categoryId === 'ALL') return true;
  if (item?.foodCategories?.includes(categoryId)) return true;
  const cat = FOOD_CATEGORIES.find((c) => c.id === categoryId);
  if (!cat) return true;
  const haystack = `${item?.name || ''} ${item?.description || ''} ${item?.tag || ''}`.toLowerCase();
  return cat.matchKeywords.some((kw) => haystack.includes(kw));
}

export function stallMatchesCategory(stall, categoryId) {
  if (!categoryId || categoryId === 'ALL') return true;
  if (stall?.foodCategories?.includes(categoryId)) return true;
  return (stall?.items || []).some((item) => itemMatchesCategory(item, categoryId));
}

const SEED_ALIAS_MAP = {
  'stall-1': '22222222-2222-4222-8222-222222222201',
  'stall-2': '22222222-2222-4222-8222-222222222202',
  'stall-3': '22222222-2222-4222-8222-222222222203',
  'stall-4': '22222222-2222-4222-8222-222222222202',
};

/**
 * Resolve either UUID stall IDs (live Supabase) or short mock aliases (`stall-1`..`stall-4`)
 * so QR standees and LandingPage cards never fail with "Stall not found".
 */
export function resolveStallById(stalls = [], rawId = '') {
  if (!Array.isArray(stalls) || stalls.length === 0 || !rawId) return null;

  const exact = stalls.find((s) => s.id === rawId);
  if (exact) return exact;

  const mappedUuid = SEED_ALIAS_MAP[rawId];
  if (mappedUuid) {
    const bySeedUuid = stalls.find((s) => s.id === mappedUuid);
    if (bySeedUuid) return bySeedUuid;
  }

  const slugMatch = /^stall-(\d+)$/i.exec(rawId);
  if (slugMatch) {
    const activeList = stalls.filter((s) => s.approvalStatus !== 'SUSPENDED');
    const pool = activeList.length > 0 ? activeList : stalls;
    const idx = (Math.max(1, Number(slugMatch[1])) - 1) % pool.length;
    return pool[idx] || pool[0];
  }

  return null;
}
