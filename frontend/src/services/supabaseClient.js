import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isProductionBuild = Boolean(import.meta.env?.PROD);

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseAnonKey.includes('your-public-anon-key')
);

export const isSupabaseConfigMissingInProd =
  isProductionBuild && !isSupabaseConfigured;

export function shouldAllowLocalDemo({
  isProd = isProductionBuild,
  configured = isSupabaseConfigured,
} = {}) {
  return !isProd && !configured;
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const TAG_TO_UI = {
  QUICK_BREAKFAST: 'Quick Breakfast',
  PRE_WORKOUT: 'Pre-Workout',
  POST_WORKOUT: 'Post-Workout',
};

const TAG_TO_DB = {
  'Quick Breakfast': 'QUICK_BREAKFAST',
  'Pre-Workout': 'PRE_WORKOUT',
  'Post-Workout': 'POST_WORKOUT',
};

export function mapDbMenuItemToUi(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    category: row.category || '',
    image: row.image_url || undefined,
    price: row.price_inr,
    unitCost: row.unit_cost_inr ?? Math.round((row.price_inr || 0) * 0.55),
    proteinGrams: row.protein_grams ?? 16,
    calories: row.calories ?? 0,
    dietType: row.diet_type || 'VEG',
    prepMins: row.prep_mins ?? row.prep_time_mins ?? 3,
    bestseller: Boolean(row.bestseller),
    featured: Boolean(row.bestseller),
    clearOutEligible: Boolean(row.clear_out_eligible),
    isActive: row.is_active !== false,
    tag: TAG_TO_UI[row.fitness_tag] || 'Quick Breakfast',
    season: row.season_tag || 'ALL_YEAR',
    prepared: row.prepared_qty ?? 0,
    walkInBuffer: row.walk_in_buffer ?? 0,
    stock: row.daily_stock ?? 0,
    sold: row.sold_qty ?? 0,
  };
}

export function mapDbStallToUi(row, menuRows = []) {
  return {
    id: row.id,
    name: row.name,
    landmark: row.landmark || '',
    category: row.category === 'POPUP_BOWLS' ? 'popup' : 'budget',
    approvalStatus: row.approval_status || 'ACTIVE',
    fssaiNumber: row.fssai_number || '',
    verifiedClean: Boolean(row.verified_clean),
    hygieneLastCheckedAt: row.hygiene_last_checked_at || null,
    hygieneChecks: {
      gloves: Boolean(row.hygiene_gloves),
      coveredPrep: Boolean(row.hygiene_covered_prep),
      cleanPackaging: Boolean(row.hygiene_clean_packaging),
      fssaiVerified: Boolean(row.hygiene_fssai_verified),
    },
    hygieneScore: row.hygiene_score ?? 0,
    isOpen: Boolean(row.is_open),
    emergencyClosed: Boolean(row.emergency_closed),
    rainMode: row.rain_mode || 'NORMAL',
    clearOutActive: Boolean(row.clear_out_active),
    lat: row.lat ?? 12.9352,
    lng: row.lng ?? 77.6245,
    scheduledOpenTime: row.scheduled_open_time || row.morning_open_time || '07:00 AM',
    morningOpenTime: row.morning_open_time || row.scheduled_open_time || '07:00 AM',
    closingTime: row.closing_time || '10:30 AM',
    eveningOpenTime: row.evening_open_time || '04:30 PM',
    eveningClosingTime: row.evening_closing_time || '09:30 PM',
    lastCheckinAt: row.last_checkin_at || null,
    slotCapacity: row.slot_capacity ?? 15,
    upiId: row.upi_id || '',
    phone: row.phone || row.owner_phone || '',
    clearOutSavedCount: row.clear_out_saved_count ?? 0,
    items: menuRows.filter((m) => m.stall_id === row.id).map(mapDbMenuItemToUi),
  };
}

export function mapDbOrderToUi(row) {
  return {
    id: row.id,
    code: String(row.pickup_code || '0000').trim(),
    stallId: row.stall_id,
    itemId: row.menu_item_id,
    itemName: row.item_name,
    unitPrice: row.unit_price_inr ?? 0,
    qty: row.quantity ?? 1,
    slot: row.slot_time || '08:30 AM',
    routineType: row.routine_type || '5-Day Office',
    customizations: Array.isArray(row.customizations) ? row.customizations : [],
    paymentStatus: row.payment_status === 'UPI_CLAIMED' ? 'CLAIMED_PAID' : row.payment_status || 'PAY_AT_PICKUP',
    paymentUtr: row.payment_utr || null,
    paymentVerifiedAt: row.payment_verified_at || null,
    status: row.status || 'PREPPING',
    twoMinsAway: Boolean(row.two_mins_away),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapDbPassToUi(row, stalls = []) {
  const stall = stalls.find((s) => s.id === row.stall_id);
  return {
    id: row.id,
    planType: row.plan_type,
    title: row.plan_type === 'GYM_6DAY' ? '6-Day Gym Pass' : '5-Day Office Pass',
    stallId: row.stall_id,
    menuItemId: row.menu_item_id || null,
    stallName: stall?.name || 'Local Stall',
    slot: row.pickup_slot || '08:30 AM',
    totalDays: row.total_days ?? (row.plan_type === 'GYM_6DAY' ? 6 : 5),
    remainingDays: row.remaining_days ?? 5,
    rolloverDaysAdded: row.rollover_days_added ?? 0,
    status: row.status || 'ACTIVE',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

/**
 * Hydrate full live state from PostgreSQL (Supabase) on startup.
 */
export async function fetchInitialProtiDeskData() {
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const hasSession = Boolean(sessionData?.session);

  const [zonesRes, stallsRes, itemsRes, ordersRes, passesRes] = await Promise.all([
    supabase.from('zones').select('*').eq('is_active', true).order('created_at', { ascending: true }),
    supabase.from('stalls').select('*').order('created_at', { ascending: true }),
    supabase.from('menu_items').select('*').eq('is_active', true).order('created_at', { ascending: true }),
    hasSession
      ? supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: [], error: null }),
    hasSession
      ? supabase.from('routine_passes').select('*').order('created_at', { ascending: false }).limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (stallsRes.error) throw stallsRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (zonesRes.error) throw zonesRes.error;

  const mappedStalls = (stallsRes.data || []).map((s) =>
    mapDbStallToUi(s, itemsRes.data || [])
  );
  const mappedZones = (zonesRes.data || []).map((z) => ({
    id: z.id,
    name: z.name,
    centerLat: z.center_lat,
    centerLng: z.center_lng,
    radiusMeters: z.radius_meters ?? 500,
  }));
  const mappedZone = mappedZones[0] || null;

  const mappedOrders = ordersRes.error ? [] : (ordersRes.data || []).map(mapDbOrderToUi);
  const mappedPasses = passesRes.error
    ? []
    : (passesRes.data || []).map((p) => mapDbPassToUi(p, mappedStalls));

  return {
    hasSession,
    zones: mappedZones,
    zone: mappedZone,
    stalls: mappedStalls,
    orders: mappedOrders,
    passes: mappedPasses,
  };
}

/**
 * Ensure authenticated Supabase user has a matching row in public.users for RLS.
 * Preserves existing server-assigned roles (e.g., ADMIN) and blocks client role escalation.
 */
export async function upsertAppUserProfile(authUser, role = 'BUYER', routineMode = 'OFFICE_5DAY') {
  if (!supabase || !authUser?.id) return null;

  const requestedSafeRole = role === 'VENDOR' ? 'VENDOR' : 'BUYER';
  const fallbackName = authUser.email ? authUser.email.split('@')[0] : 'ProtiDesk User';

  const { data: existing, error: selectErr } = await supabase
    .from('users')
    .select('id, role')
    .eq('auth_uid', authUser.id)
    .maybeSingle();

  if (selectErr) throw selectErr;

  if (existing) {
    const { data, error } = await supabase
      .from('users')
      .update({
        email: authUser.email || null,
        full_name: fallbackName,
        routine_mode: routineMode,
      })
      .eq('auth_uid', authUser.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('users')
    .insert({
      auth_uid: authUser.id,
      email: authUser.email || null,
      full_name: fallbackName,
      role: requestedSafeRole,
      routine_mode: routineMode,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

function makeMigrationRequiredError(rpcName) {
  const err = new Error(
    `Database migration required: RPC "${rpcName}" is not installed on Supabase. Run backend/supabase/migrations/007_production_lockdown.sql (after schema.sql) in the SQL Editor.`
  );
  err.code = 'MIGRATION_REQUIRED';
  return err;
}

/**
 * Disabled direct order insert to prevent bypassing atomic stock/slot/pricing checks.
 * Always use placeOrderAtomicInSupabase() which invokes place_express_order().
 */
export async function insertOrderToSupabase() {
  if (!supabase) return { skipped: true };
  throw new Error(
    'Direct order inserts are disabled for security. Use placeOrderAtomicInSupabase() (place_express_order RPC).'
  );
}

/**
 * Atomically check slot capacity (today IST), decrement daily_stock, and create an order in Postgres.
 * Never falls back to an unsafe direct table insert.
 */
export async function placeOrderAtomicInSupabase(order) {
  if (!supabase) return { skipped: true };
  const safePaymentStatus =
    order.paymentStatus === 'CLAIMED_PAID' ? 'CLAIMED_PAID' : 'PAY_AT_PICKUP';

  const { data, error } = await supabase.rpc('place_express_order', {
    p_order_id: order.id,
    p_stall_id: order.stallId,
    p_menu_item_id: order.itemId,
    p_pickup_code: order.code,
    p_slot_time: order.slot,
    p_quantity: order.qty || 1,
    p_routine_type: order.routineType || '5-Day Office',
    p_customizations: Array.isArray(order.customizations) ? order.customizations : [],
    p_payment_status: safePaymentStatus,
  });

  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) throw makeMigrationRequiredError('place_express_order');
    throw error;
  }

  return { skipped: false, fallback: false, result: data };
}

/**
 * Atomically cancel an unpicked order and return trays to live stock.
 * Never falls back to an unsafe status-only update.
 */
export async function cancelOrderAtomicInSupabase(orderId) {
  if (!supabase) return { skipped: true };
  const { data, error } = await supabase.rpc('cancel_order_and_restore_stock', {
    p_order_id: orderId,
  });

  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) throw makeMigrationRequiredError('cancel_order_and_restore_stock');
    throw error;
  }

  return { skipped: false, fallback: false, result: data };
}

/**
 * Vendor/Admin atomic UPI payment verification (records optional UTR + timestamp/verifier).
 */
export async function verifyOrderUpiPaymentInSupabase(orderId, utr = '') {
  if (!supabase) return { skipped: true };
  const { data, error } = await supabase.rpc('verify_order_upi_payment', {
    p_order_id: orderId,
    p_utr: String(utr || '').trim() || null,
  });

  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) throw makeMigrationRequiredError('verify_order_upi_payment');
    throw error;
  }

  return { skipped: false, result: data };
}

/**
 * Atomic relative stock adjustment (for conflict-free offline queue replay).
 */
export async function adjustMenuStockAtomicInSupabase(itemId, delta) {
  if (!supabase) return { skipped: true };
  const { data, error } = await supabase.rpc('adjust_menu_stock', {
    p_item_id: itemId,
    p_delta: Math.trunc(Number(delta) || 0),
  });

  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) throw makeMigrationRequiredError('adjust_menu_stock');
    throw error;
  }

  return { skipped: false, result: data };
}

/**
 * Record seasonal prepared vs. sold inventory logs idempotently (upsert per stall/item/day).
 */
export async function logDailyInventoryToSupabase({
  stallId,
  menuItemId,
  season = 'SUMMER',
  weatherCondition = 'CLEAR',
  preparedQty = 0,
  soldQty = 0,
  unsoldSavedClearout = 0,
  logDate,
}) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('daily_inventory_logs').upsert(
    {
      stall_id: stallId,
      menu_item_id: menuItemId,
      log_date: logDate || new Date().toISOString().slice(0, 10),
      season,
      weather_condition: weatherCondition,
      prepared_qty: Math.max(0, preparedQty),
      sold_qty: Math.max(0, soldQty),
      unsold_saved_clearout: Math.max(0, unsoldSavedClearout),
    },
    { onConflict: 'stall_id,menu_item_id,log_date' }
  );
  if (error) throw error;
  return { skipped: false };
}

export async function updateOrderInSupabase(orderId, patch) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('orders').update(patch).eq('id', orderId);
  if (error) throw error;
  return { skipped: false };
}

/**
 * Safely send a buyer 2-mins-away ping or direct UPI CLAIMED_PAID flag via RPC.
 * Never falls back to an unsafe direct table update.
 */
export async function sendBuyerPingInSupabase(orderId, claimPaid = false) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.rpc('buyer_ping', {
    p_order_id: orderId,
    p_claim_paid: Boolean(claimPaid),
  });

  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) throw makeMigrationRequiredError('buyer_ping');
    throw error;
  }

  return { skipped: false, fallback: false };
}

export async function insertRoutinePassToSupabase(pass) {
  if (!supabase) return { skipped: true };
  let buyerId = pass.buyerId || null;
  if (!buyerId) {
    const { data: prof } = await supabase.rpc('get_my_access_profile');
    buyerId = Array.isArray(prof) && prof[0]?.id ? prof[0].id : null;
  }
  if (!buyerId) {
    const { data: sessionRes } = await supabase.auth.getSession();
    if (!sessionRes?.session) return { skipped: true };
  }
  const { error } = await supabase.from('routine_passes').insert({
    id: pass.id,
    buyer_id: buyerId,
    stall_id: pass.stallId,
    menu_item_id: pass.menuItemId || null,
    plan_type: pass.planType,
    remaining_days: pass.remainingDays,
    total_days: pass.totalDays,
    rollover_days_added: pass.rolloverDaysAdded || 0,
    pickup_slot: pass.slot,
    status: pass.status || 'ACTIVE',
  });
  if (error) throw error;
  return { skipped: false };
}

export async function insertStallWithItemsToSupabase(stall) {
  if (!supabase) return { skipped: true };
  let vendorId = stall.vendorId || null;
  if (!vendorId) {
    const { data: prof } = await supabase.rpc('get_my_access_profile');
    vendorId = Array.isArray(prof) && prof[0]?.id ? prof[0].id : null;
  }
  const { error: stallErr } = await supabase.from('stalls').insert({
    id: stall.id,
    vendor_id: vendorId,
    name: stall.name,
    category: stall.category === 'popup' ? 'POPUP_BOWLS' : 'BUDGET_PROTEIN',
    approval_status: stall.approvalStatus || 'PENDING',
    landmark: stall.landmark,
    upi_id: stall.upiId,
    phone: stall.phone || null,
    owner_phone: stall.phone || null,
    fssai_number: stall.fssaiNumber || null,
    verified_clean: Boolean(stall.verifiedClean),
    closing_time: stall.closingTime || '10:30 AM',
    slot_capacity: stall.slotCapacity || 15,
    is_open: Boolean(stall.isOpen),
    location: `SRID=4326;POINT(${stall.lng} ${stall.lat})`,
  });
  if (stallErr) throw stallErr;

  if (stall.items?.length) {
    const itemsPayload = stall.items.map((item) => ({
      id: item.id,
      stall_id: stall.id,
      name: item.name,
      price_inr: item.price,
      unit_cost_inr: item.unitCost ?? 0,
      protein_grams: item.proteinGrams ?? 0,
      diet_type: item.dietType || 'VEG',
      prep_mins: item.prepMins ?? 3,
      bestseller: Boolean(item.bestseller),
      fitness_tag: TAG_TO_DB[item.tag] || 'QUICK_BREAKFAST',
      season_tag: item.season || 'ALL_YEAR',
      prepared_qty: item.prepared ?? 0,
      walk_in_buffer: item.walkInBuffer ?? 0,
      daily_stock: item.stock ?? 0,
      sold_qty: item.sold ?? 0,
    }));
    const { error: itemsErr } = await supabase.from('menu_items').insert(itemsPayload);
    if (itemsErr) throw itemsErr;
  }
  return { skipped: false };
}

export async function insertMenuItemToSupabase(stallId, item) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('menu_items').insert({
    id: item.id,
    stall_id: stallId,
    name: item.name,
    price_inr: item.price,
    unit_cost_inr: item.unitCost ?? 0,
    protein_grams: item.proteinGrams ?? 0,
    diet_type: item.dietType || 'VEG',
    prep_mins: item.prepMins ?? 3,
    bestseller: Boolean(item.bestseller),
    fitness_tag: TAG_TO_DB[item.tag] || 'QUICK_BREAKFAST',
    season_tag: item.season || 'ALL_YEAR',
    prepared_qty: item.prepared ?? 0,
    walk_in_buffer: item.walkInBuffer ?? 0,
    daily_stock: item.stock ?? 0,
    sold_qty: item.sold ?? 0,
  });
  if (error) throw error;
  return { skipped: false };
}

export async function upsertZoneToSupabase(zone) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('zones').upsert({
    id: zone.id && zone.id.includes('-') && zone.id.length === 36 ? zone.id : generateUuid(),
    name: zone.name,
    center_lat: zone.centerLat,
    center_lng: zone.centerLng,
    radius_meters: zone.radiusMeters,
    is_active: true,
  });
  if (error) throw error;
  return { skipped: false };
}

export async function fetchNearbyStallsRPC(lat, lng, radiusMeters = 500) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_nearby_stalls', {
    user_lat: lat,
    user_lng: lng,
    radius_meters: radiusMeters,
  });
  if (error) throw error;
  return data;
}

export async function triggerRainRolloverRPC(stallId) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('handle_rain_rollover', {
    target_stall_id: stallId,
  });
  if (error) throw error;
  return data;
}

export async function syncStockUpdateToSupabase(itemId, nextStock, nextSold, nextPrepared, nextBuffer) {
  if (!supabase) return { skipped: true };
  const payload = { daily_stock: Math.max(0, nextStock) };
  if (typeof nextSold === 'number') payload.sold_qty = Math.max(0, nextSold);
  if (typeof nextPrepared === 'number') payload.prepared_qty = Math.max(0, nextPrepared);
  if (typeof nextBuffer === 'number') payload.walk_in_buffer = Math.max(0, nextBuffer);
  const { error } = await supabase.from('menu_items').update(payload).eq('id', itemId);
  if (error) throw error;
  return { skipped: false };
}

export async function syncOrderStatusToSupabase(orderId, status) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
  if (error) throw error;
  return { skipped: false };
}

export async function syncStallPatchToSupabase(stallId, patch) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('stalls').update(patch).eq('id', stallId);
  if (error) throw error;
  return { skipped: false };
}

export function loadLocalState(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveLocalState(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}
