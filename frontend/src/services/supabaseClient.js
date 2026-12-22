import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseAnonKey.includes('your-public-anon-key')
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Call PostGIS RPC `get_nearby_stalls` when Supabase is connected.
 * Returns null when offline/unconfigured so caller falls back to local data.
 */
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

/**
 * Call `handle_rain_rollover` RPC to pause stall & extend active passes by +1 day.
 */
export async function triggerRainRolloverRPC(stallId) {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('handle_rain_rollover', {
    target_stall_id: stallId,
  });
  if (error) throw error;
  return data;
}

/**
 * Safely sync stock update to Supabase if configured.
 */
export async function syncStockUpdateToSupabase(itemId, nextStock, nextPrepared) {
  if (!supabase) return { skipped: true };
  const payload = { daily_stock: Math.max(0, nextStock) };
  if (typeof nextPrepared === 'number') {
    payload.prepared_qty = Math.max(0, nextPrepared);
  }
  const { error } = await supabase.from('menu_items').update(payload).eq('id', itemId);
  if (error) throw error;
  return { skipped: false };
}

/**
 * Safely sync order handoff confirmation to Supabase if configured.
 */
export async function syncOrderStatusToSupabase(orderId, status) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
  if (error) throw error;
  return { skipped: false };
}

/**
 * Safely sync stall fields (open/close, rain mode, GPS pin, clear-out, emergency close).
 */
export async function syncStallPatchToSupabase(stallId, patch) {
  if (!supabase) return { skipped: true };
  const { error } = await supabase.from('stalls').update(patch).eq('id', stallId);
  if (error) throw error;
  return { skipped: false };
}

/**
 * Lightweight localStorage persistence helpers for ₹0 offline/demo fallback.
 */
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
