import { isSupabaseConfigured, supabase } from './supabaseClient';

/**
 * Helper to ensure Supabase is ready before executing queries.
 */
function ensureSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    const err = new Error('SUPABASE_NOT_CONFIGURED');
    err.code = 'SUPABASE_NOT_CONFIGURED';
    throw err;
  }
  return supabase;
}

export function formatINR(value) {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getIstDateKey(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function getIstDayBoundsUtc(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return null;
  const start = new Date(`${dateStr}T00:00:00+05:30`);
  const end = new Date(`${dateStr}T23:59:59.999+05:30`);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function detectCurrentSeason(input = new Date()) {
  const m = (input instanceof Date ? input : new Date(input)).getMonth() + 1;
  if (m >= 6 && m <= 9) return 'MONSOON';
  if (m >= 11 || m <= 2) return 'WINTER';
  return 'SUMMER';
}

export const ALLOWED_ORDER_TRANSITIONS = {
  NEW: ['ACCEPTED', 'PREPPING', 'READY', 'CANCELLED'],
  ACCEPTED: ['PREPPING', 'READY', 'CANCELLED'],
  PREPPING: ['READY', 'PICKED_UP', 'CANCELLED'],
  READY: ['PICKED_UP', 'COMPLETED', 'CANCELLED'],
  PICKED_UP: [],
  COMPLETED: [],
  CANCELLED: [],
};

export function validateOrderTransition(currentStatus, nextStatus) {
  const cur = String(currentStatus || 'NEW').toUpperCase();
  const next = String(nextStatus || '').toUpperCase();
  if (cur === next) return true;
  return (ALLOWED_ORDER_TRANSITIONS[cur] || []).includes(next);
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeOrderStatus(raw) {
  const s = String(raw || '').toUpperCase();
  if (s === 'NEW') return 'New Order';
  if (s === 'ACCEPTED') return 'Accepted';
  if (s === 'PREPPING' || s === 'PREPARING') return 'Preparing';
  if (s === 'READY') return 'Ready for Pickup';
  if (s === 'PICKED_UP' || s === 'COMPLETED') return 'Completed';
  if (s === 'CANCELLED') return 'Cancelled';
  return 'New Order';
}

function isMissingTableError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

/* =========================================================================
 * ADMIN DATA SERVICES (Strictly real Supabase rows — never fake stats)
 * ========================================================================= */

export async function fetchAdminOverviewData() {
  const sb = ensureSupabase();
  const todayKey = getIstDateKey();
  const weekStartDate = new Date();
  weekStartDate.setDate(weekStartDate.getDate() - 6);
  const weekStartKey = getIstDateKey(weekStartDate);

  const [
    buyersRes,
    vendorsRes,
    stallsRes,
    ordersCountRes,
    ordersRes,
    appsRes,
    inspectionsRes,
    clearOutRes,
    invLogsRes,
    changeReqRes,
  ] = await Promise.all([
    sb.from('users').select('id', { count: 'exact', head: true }).eq('role', 'BUYER'),
    sb.from('users').select('id, partner_status, is_suspended', { count: 'exact' }).eq('role', 'VENDOR'),
    sb.from('stalls').select('id, name, approval_status, is_open, verified_clean, hygiene_score'),
    sb.from('orders').select('id', { count: 'exact', head: true }),
    sb
      .from('orders')
      .select('id, stall_id, buyer_name, item_name, pickup_code, unit_price_inr, quantity, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    sb.from('partner_applications').select('id, status'),
    sb.from('hygiene_inspections').select('id, status'),
    sb.from('clear_out_offers').select('id, is_active, remaining_qty'),
    sb.from('daily_inventory_logs').select('prepared_qty, sold_qty, unsold_saved_clearout, log_date').gte('log_date', weekStartKey),
    sb.from('partner_change_requests').select('id, status'),
  ]);

  const stalls = stallsRes.data || [];
  const orders = ordersRes.data || [];
  const stallNameMap = Object.fromEntries(stalls.map((s) => [s.id, s.name]));

  const todayOrders = orders.filter(
    (o) => getIstDateKey(o.created_at) === todayKey && o.status !== 'CANCELLED'
  );
  const todayRevenue = todayOrders.reduce(
    (sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
    0
  );

  // Build 7-day order trend in Asia/Kolkata (IST)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = getIstDateKey(d);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
    const count = orders.filter(
      (o) => getIstDateKey(o.created_at) === key && o.status !== 'CANCELLED'
    ).length;
    days.push({ key, label, count });
  }

  const missingMigrations = [];
  const partialErrors = [];
  if (buyersRes.error) partialErrors.push(`users (buyers): ${buyersRes.error.message}`);
  if (vendorsRes.error) partialErrors.push(`users (vendors): ${vendorsRes.error.message}`);
  if (stallsRes.error) partialErrors.push(`stalls: ${stallsRes.error.message}`);
  if (ordersCountRes.error) partialErrors.push(`orders count: ${ordersCountRes.error.message}`);
  if (ordersRes.error) partialErrors.push(`orders: ${ordersRes.error.message}`);
  if (invLogsRes.error && !isMissingTableError(invLogsRes.error)) {
    partialErrors.push(`daily_inventory_logs: ${invLogsRes.error.message}`);
  }

  if (isMissingTableError(appsRes.error)) missingMigrations.push('partner_applications');
  else if (appsRes.error) partialErrors.push(`partner_applications: ${appsRes.error.message}`);

  if (isMissingTableError(inspectionsRes.error)) missingMigrations.push('hygiene_inspections');
  else if (inspectionsRes.error) partialErrors.push(`hygiene_inspections: ${inspectionsRes.error.message}`);

  if (isMissingTableError(clearOutRes.error)) missingMigrations.push('clear_out_offers');
  else if (clearOutRes.error) partialErrors.push(`clear_out_offers: ${clearOutRes.error.message}`);

  if (isMissingTableError(changeReqRes.error)) missingMigrations.push('partner_change_requests');
  else if (changeReqRes.error) partialErrors.push(`partner_change_requests: ${changeReqRes.error.message}`);

  const vendors = vendorsRes.data || [];
  const activePartners = vendors.filter((v) => !v.is_suspended && (!v.partner_status || v.partner_status === 'APPROVED')).length;
  const activeStalls = stalls.filter((s) => s.approval_status === 'ACTIVE').length;
  const pendingApps = appsRes.error
    ? 0
    : (appsRes.data || []).filter((a) => a.status === 'PENDING').length;
  const pendingHygiene = inspectionsRes.error
    ? 0
    : (inspectionsRes.data || []).filter((i) => i.status === 'PENDING').length;
  const activeClearOuts = clearOutRes.error
    ? 0
    : (clearOutRes.data || []).filter((c) => c.is_active).length;
  const pendingChangeRequests = changeReqRes.error
    ? 0
    : (changeReqRes.data || []).filter((r) => r.status === 'PENDING').length;
  const totalSaved = (invLogsRes.data || []).reduce(
    (sum, r) => sum + (Number(r.unsold_saved_clearout) || 0),
    0
  );

  return {
    metrics: {
      totalBuyers: buyersRes.count || 0,
      activePartners,
      activeStalls,
      totalOrders: ordersCountRes.count ?? orders.length,
      todayRevenue,
      pendingApplications: pendingApps,
      pendingChangeRequests,
      pendingHygiene,
      activeClearOuts,
      totalSaved,
    },
    trend: days,
    recentOrders: orders.slice(0, 8).map((o) => ({
      ...o,
      stallName: stallNameMap[o.stall_id] || 'Unknown Stall',
    })),
    missingMigrations,
    partialErrors,
  };
}

export async function fetchPartnerApplications() {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('partner_applications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) {
      return { rows: [], migrationMissing: true };
    }
    throw error;
  }
  return { rows: data || [], migrationMissing: false };
}

export async function reviewPartnerApplication({ applicationId, status, reviewerNotes, userId }) {
  const sb = ensureSupabase();

  if (status === 'APPROVED') {
    const { error: rpcErr } = await sb.rpc('approve_partner_application_and_link_stall', {
      p_application_id: applicationId,
      p_notes: reviewerNotes || null,
    });
    if (!rpcErr) {
      const { data: updatedApp } = await sb
        .from('partner_applications')
        .select('*')
        .eq('id', applicationId)
        .single();
      return updatedApp || { id: applicationId, status: 'APPROVED', reviewer_notes: reviewerNotes || null };
    }
    const missingRpc = rpcErr.code === 'PGRST202' || rpcErr.code === '42883';
    if (missingRpc) {
      const err = new Error(
        'Migration 003/005 RPC "approve_partner_application_and_link_stall" is missing. Apply Migrations 003 and 005 in Supabase SQL Editor before approving applications.'
      );
      err.code = 'MIGRATION_REQUIRED';
      throw err;
    }
    throw rpcErr;
  }

  const { data: app, error } = await sb
    .from('partner_applications')
    .update({
      status,
      reviewer_notes: reviewerNotes || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', applicationId)
    .select()
    .single();
  if (error) throw error;

  // Keep user's trusted partner_status in sync without demoting ADMIN or already-APPROVED vendors
  const targetUserId = userId || app?.user_id;
  if (targetUserId && (status === 'APPROVED' || status === 'REJECTED')) {
    const { data: userRow, error: userFetchErr } = await sb
      .from('users')
      .select('role, partner_status')
      .eq('id', targetUserId)
      .maybeSingle();
    if (userFetchErr) throw userFetchErr;

    if (status === 'APPROVED') {
      const { error: updErr } = await sb
        .from('users')
        .update({
          role: userRow?.role === 'ADMIN' ? 'ADMIN' : 'VENDOR',
          partner_status: 'APPROVED',
        })
        .eq('id', targetUserId);
      if (updErr) throw updErr;
    } else if (userRow?.role !== 'ADMIN' && userRow?.partner_status !== 'APPROVED') {
      const { error: updErr } = await sb
        .from('users')
        .update({ partner_status: 'REJECTED' })
        .eq('id', targetUserId);
      if (updErr) throw updErr;
    }
  }
  return app;
}

export async function fetchAdminPartnersAndStalls() {
  const sb = ensureSupabase();
  const [stallsRes, usersRes, zonesRes] = await Promise.all([
    sb.from('stalls').select('*').order('created_at', { ascending: false }),
    sb.from('users').select('id, full_name, email, phone, role, partner_status, is_suspended'),
    sb.from('zones').select('id, name'),
  ]);
  if (stallsRes.error) throw stallsRes.error;

  const userMap = Object.fromEntries((usersRes.data || []).map((u) => [u.id, u]));
  const zoneMap = Object.fromEntries((zonesRes.data || []).map((z) => [z.id, z.name]));

  const rows = (stallsRes.data || []).map((s) => {
    const owner = userMap[s.vendor_id] || null;
    return {
      ...s,
      partnerName: owner?.full_name || 'Unassigned',
      partnerPhone: owner?.phone || s.owner_phone || '—',
      partnerEmail: owner?.email || '—',
      partnerStatus: owner?.partner_status || (s.approval_status === 'ACTIVE' ? 'APPROVED' : s.approval_status),
      zoneName: zoneMap[s.zone_id] || '—',
    };
  });

  return { rows, zones: zonesRes.data || [] };
}

export async function updateStallAdminFields(stallId, patch, vendorId = null) {
  const sb = ensureSupabase();
  const { data, error } = await sb.from('stalls').update(patch).eq('id', stallId).select().single();
  if (error) throw error;

  if (vendorId && patch.approval_status) {
    if (patch.approval_status === 'SUSPENDED') {
      const { count: otherActiveCount, error: countErr } = await sb
        .from('stalls')
        .select('id', { count: 'exact', head: true })
        .eq('vendor_id', vendorId)
        .eq('approval_status', 'ACTIVE')
        .neq('id', stallId);
      if (countErr) throw countErr;
      if (!otherActiveCount) {
        const { error: uErr } = await sb
          .from('users')
          .update({ partner_status: 'SUSPENDED', is_suspended: true })
          .eq('id', vendorId);
        if (uErr) throw uErr;
      }
    } else {
      const partnerStatus = patch.approval_status === 'ACTIVE' ? 'APPROVED' : 'PENDING';
      const { error: uErr } = await sb
        .from('users')
        .update({ partner_status: partnerStatus, is_suspended: false })
        .eq('id', vendorId);
      if (uErr) throw uErr;
    }
  }
  return data;
}

export async function createAdminStall(payload) {
  const sb = ensureSupabase();
  const lat = Number(payload.lat) || 12.9719;
  const lng = Number(payload.lng) || 77.6412;
  const { data, error } = await sb
    .from('stalls')
    .insert({
      name: payload.name.trim(),
      category: payload.category || 'BUDGET_PROTEIN',
      approval_status: payload.approval_status || 'PENDING',
      landmark: payload.landmark?.trim() || '',
      upi_id: payload.upi_id?.trim() || '',
      fssai_number: payload.fssai_number?.trim() || '',
      closing_time: payload.closing_time || '10:30 AM',
      slot_capacity: Math.max(1, Number(payload.slot_capacity) || 15),
      zone_id: payload.zone_id || null,
      owner_phone: payload.phone?.trim() || null,
      location: `SRID=4326;POINT(${lng} ${lat})`,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchAdminOrders({ status = 'ALL', stallId = 'ALL', date = '' } = {}) {
  const sb = ensureSupabase();
  const [stallsRes, ordersRes] = await Promise.all([
    sb.from('stalls').select('id, name'),
    (() => {
      let q = sb
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);
      if (stallId && stallId !== 'ALL') q = q.eq('stall_id', stallId);
      if (status && status !== 'ALL') q = q.eq('status', status);
      if (date) {
        const bounds = getIstDayBoundsUtc(date);
        if (bounds) {
          q = q.gte('created_at', bounds.startIso).lte('created_at', bounds.endIso);
        }
      }
      return q;
    })(),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  const stallMap = Object.fromEntries((stallsRes.data || []).map((s) => [s.id, s.name]));
  return {
    stalls: stallsRes.data || [],
    orders: (ordersRes.data || []).map((o) => ({
      ...o,
      stallName: stallMap[o.stall_id] || 'Unknown Stall',
    })),
  };
}

export async function fetchAdminHygieneData() {
  const sb = ensureSupabase();
  const [stallsRes, inspRes] = await Promise.all([
    sb
      .from('stalls')
      .select(
        'id, name, landmark, approval_status, verified_clean, hygiene_gloves, hygiene_covered_prep, hygiene_clean_packaging, hygiene_fssai_verified, hygiene_last_checked_at, hygiene_score, fssai_number'
      )
      .order('name'),
    sb.from('hygiene_inspections').select('*').order('created_at', { ascending: false }),
  ]);

  if (stallsRes.error) throw stallsRes.error;
  const stalls = stallsRes.data || [];
  const stallMap = Object.fromEntries(stalls.map((s) => [s.id, s]));

  const migrationMissing = isMissingTableError(inspRes.error);
  const inspections = migrationMissing
    ? []
    : (inspRes.data || []).map((i) => ({
        ...i,
        stallName: stallMap[i.stall_id]?.name || 'Unknown Stall',
        stallLandmark: stallMap[i.stall_id]?.landmark || '',
      }));

  return { stalls, inspections, migrationMissing };
}

export async function updateHygieneInspectionStatus(inspectionId, stallId, status, notes = '') {
  const sb = ensureSupabase();
  const { error } = await sb
    .from('hygiene_inspections')
    .update({
      status,
      notes: notes || null,
      inspected_at: new Date().toISOString(),
    })
    .eq('id', inspectionId);
  if (error) throw error;

  if (stallId) {
    await sb
      .from('stalls')
      .update({
        verified_clean: status === 'COMPLIANT',
        hygiene_last_checked_at: new Date().toISOString(),
      })
      .eq('id', stallId);
  }
}

export async function fetchAdminWasteData() {
  const sb = ensureSupabase();
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStartKey = getIstDateKey(weekStart);
  const [logsRes, offersRes, stallsRes, itemsRes] = await Promise.all([
    sb
      .from('daily_inventory_logs')
      .select('*')
      .gte('log_date', weekStartKey)
      .order('log_date', { ascending: true }),
    sb.from('clear_out_offers').select('*').order('created_at', { ascending: false }),
    sb.from('stalls').select('id, name'),
    sb.from('menu_items').select('id, stall_id, name, daily_stock, price_inr, is_active'),
  ]);

  const stallMap = Object.fromEntries((stallsRes.data || []).map((s) => [s.id, s.name]));
  const logs = logsRes.data || [];
  const migrationMissing = isMissingTableError(offersRes.error);
  const offers = migrationMissing
    ? []
    : (offersRes.data || []).map((o) => ({
        ...o,
        stallName: stallMap[o.stall_id] || 'Unknown Stall',
      }));

  // 7-day waste trend (in portions/units unsold, Asia/Kolkata dates)
  const trend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = getIstDateKey(d);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
    const dayLogs = logs.filter((l) => l.log_date === key);
    const unsold = dayLogs.reduce((sum, l) => sum + (Number(l.unsold_qty) || 0), 0);
    const saved = dayLogs.reduce((sum, l) => sum + (Number(l.unsold_saved_clearout) || 0), 0);
    trend.push({ key, label, unsold, saved });
  }

  const liveStockPortions = (itemsRes.data || []).reduce(
    (sum, i) => sum + (i.is_active ? Number(i.daily_stock) || 0 : 0),
    0
  );

  return {
    trend,
    offers,
    liveStockPortions,
    unsoldPortions: liveStockPortions,
    totalSaved: trend.reduce((s, t) => s + t.saved, 0),
    totalUnsoldReported: trend.reduce((s, t) => s + t.unsold, 0),
    stallsWithStock: new Set(
      (itemsRes.data || []).filter((i) => i.is_active && (i.daily_stock || 0) > 0).map((i) => i.stall_id)
    ).size,
    migrationMissing,
  };
}

export async function fetchAdminZonesData() {
  const sb = ensureSupabase();
  const [zonesRes, stallsRes] = await Promise.all([
    sb.from('zones').select('*').order('name'),
    sb.from('stalls').select('id, name, landmark, zone_id, lat, lng, is_open, approval_status, rain_mode, clear_out_active, emergency_closed'),
  ]);
  if (zonesRes.error) throw zonesRes.error;

  const stalls = stallsRes.data || [];
  const zones = (zonesRes.data || []).map((z) => {
    const zoneStalls = stalls.filter((s) => s.zone_id === z.id);
    const activeCount = zoneStalls.filter((s) => s.approval_status === 'ACTIVE').length;
    const radiusKm = (Number(z.radius_meters) || 500) / 1000;
    const areaSqKm = Math.PI * radiusKm * radiusKm;
    return {
      ...z,
      activeStallsCount: activeCount,
      totalStallsCount: zoneStalls.length,
      areaSqKm: Number(areaSqKm.toFixed(2)),
      density: areaSqKm > 0 ? (activeCount / areaSqKm).toFixed(1) : '0.0',
    };
  });

  return { zones, stalls };
}

export async function upsertZone(payload) {
  const sb = ensureSupabase();
  const row = {
    name: payload.name.trim(),
    center_lat: Number(payload.center_lat),
    center_lng: Number(payload.center_lng),
    radius_meters: Math.max(100, Math.min(10000, Number(payload.radius_meters) || 500)),
    is_active: payload.is_active ?? true,
  };
  if (payload.id) {
    const { data, error } = await sb.from('zones').update(row).eq('id', payload.id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await sb.from('zones').insert(row).select().single();
  if (error) throw error;
  return data;
}

export async function fetchAdminAnalyticsData() {
  const sb = ensureSupabase();
  const since49 = new Date();
  since49.setDate(since49.getDate() - 48);
  const since30 = new Date();
  since30.setDate(since30.getDate() - 29);
  const since30Key = getIstDateKey(since30);

  const [ordersRes, stallsRes, menuRes, logsRes] = await Promise.all([
    sb
      .from('orders')
      .select('id, stall_id, menu_item_id, item_name, unit_price_inr, quantity, status, created_at')
      .gte('created_at', since49.toISOString()),
    sb.from('stalls').select('id, name, hygiene_score, verified_clean'),
    sb.from('menu_items').select('id, name, category, fitness_tag'),
    sb.from('daily_inventory_logs').select('stall_id, unsold_saved_clearout, log_date').gte('log_date', since30Key),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  const orders49 = (ordersRes.data || []).filter((o) => o.status !== 'CANCELLED');
  const orders30 = orders49.filter((o) => getIstDateKey(o.created_at) >= since30Key);
  const stalls = stallsRes.data || [];
  const stallMap = Object.fromEntries(stalls.map((s) => [s.id, s]));
  const menuCatMap = Object.fromEntries(
    (menuRes.data || []).map((m) => [m.id, m.category || m.fitness_tag || 'Healthy Bowls'])
  );

  // Weekly revenue trend (last 7 complete IST weeks)
  const weekly = [];
  for (let w = 6; w >= 0; w--) {
    const end = new Date();
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const startKey = getIstDateKey(start);
    const endKey = getIstDateKey(end);
    const rev = orders49
      .filter((o) => {
        const k = getIstDateKey(o.created_at);
        return k >= startKey && k <= endKey;
      })
      .reduce((sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1), 0);
    weekly.push({ label: `W${7 - w}`, revenue: rev });
  }

  // Category share (30d)
  const catCounts = {};
  orders30.forEach((o) => {
    const cat = menuCatMap[o.menu_item_id] || 'Other Healthy';
    catCounts[cat] = (catCounts[cat] || 0) + (Number(o.quantity) || 1);
  });
  const totalQty = Object.values(catCounts).reduce((a, b) => a + b, 0) || 1;
  const categories = Object.entries(catCounts)
    .map(([name, count]) => ({ name, count, pct: Math.round((count / totalQty) * 100) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Top partner performance (30d)
  const perfMap = {};
  orders30.forEach((o) => {
    if (!perfMap[o.stall_id]) {
      perfMap[o.stall_id] = {
        stallId: o.stall_id,
        stallName: stallMap[o.stall_id]?.name || 'Unknown Stall',
        orders: 0,
        revenue: 0,
        hygieneScore: stallMap[o.stall_id]?.hygiene_score || (stallMap[o.stall_id]?.verified_clean ? 100 : 0),
        saved: 0,
      };
    }
    perfMap[o.stall_id].orders += 1;
    perfMap[o.stall_id].revenue += (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1);
  });
  (logsRes.data || []).forEach((l) => {
    if (perfMap[l.stall_id]) {
      perfMap[l.stall_id].saved += Number(l.unsold_saved_clearout) || 0;
    }
  });

  const topPartners = Object.values(perfMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  return {
    weekly,
    totalRevenue30d: orders30.reduce(
      (s, o) => s + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
      0
    ),
    totalOrders30d: orders30.length,
    categories,
    topPartners,
  };
}

/* =========================================================================
 * PARTNER DATA SERVICES (Scoped strictly to authenticated vendor's stall)
 * ========================================================================= */

export async function fetchPartnerStallForUser(userId) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('stalls')
    .select('*')
    .eq('vendor_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function fetchPartnerDashboardBundle(stallId) {
  const sb = ensureSupabase();
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);

  const [ordersRes, menuRes, offersRes, changeReqRes] = await Promise.all([
    sb
      .from('orders')
      .select('*')
      .eq('stall_id', stallId)
      .order('created_at', { ascending: false })
      .limit(250),
    sb.from('menu_items').select('*').eq('stall_id', stallId).order('created_at', { ascending: false }),
    sb.from('clear_out_offers').select('*').eq('stall_id', stallId).order('created_at', { ascending: false }),
    sb
      .from('partner_change_requests')
      .select('*')
      .eq('stall_id', stallId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  if (menuRes.error) throw menuRes.error;

  const orders = ordersRes.data || [];
  const menuItems = menuRes.data || [];
  const clearOutMissing = isMissingTableError(offersRes.error);
  const clearOutOffers = clearOutMissing ? [] : offersRes.data || [];
  const changeRequestsMissing = isMissingTableError(changeReqRes.error);
  const changeRequests = changeRequestsMissing ? [] : changeReqRes.data || [];

  return {
    orders,
    menuItems,
    clearOutOffers,
    clearOutMissing,
    changeRequests,
    changeRequestsMissing,
  };
}

export async function updatePartnerOrderStatus(orderId, nextDbStatus, currentStatus = null) {
  if (currentStatus && !validateOrderTransition(currentStatus, nextDbStatus)) {
    throw new Error(`Cannot change order from ${currentStatus} to ${nextDbStatus}.`);
  }
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('orders')
    .update({ status: nextDbStatus, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function rejectPartnerOrderAtomic(orderId) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('cancel_order_and_restore_stock', {
    p_order_id: orderId,
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) {
      const err = new Error(
        'Migration required: RPC "cancel_order_and_restore_stock" is not installed. Apply Migration 007_production_lockdown.sql before cancelling orders so stock is restored atomically.'
      );
      err.code = 'MIGRATION_REQUIRED';
      throw err;
    }
    throw error;
  }
  return { id: orderId, status: 'CANCELLED', restored_qty: data?.restored_qty ?? 0, remaining_stock: data?.remaining_stock };
}

export async function verifyPartnerOrderUpiPayment(orderId, utr = '') {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('verify_order_upi_payment', {
    p_order_id: orderId,
    p_utr: String(utr || '').trim() || null,
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) {
      const err = new Error(
        'Migration 007 required: RPC "verify_order_upi_payment" is not installed. Run backend/supabase/migrations/007_production_lockdown.sql in Supabase SQL Editor.'
      );
      err.code = 'MIGRATION_REQUIRED';
      throw err;
    }
    throw error;
  }
  return data;
}

export async function adjustPartnerMenuStockAtomic(itemId, delta) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('adjust_menu_stock', {
    p_item_id: itemId,
    p_delta: Math.trunc(Number(delta) || 0),
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) {
      const err = new Error(
        'Migration 007 required: RPC "adjust_menu_stock" is not installed. Run backend/supabase/migrations/007_production_lockdown.sql in Supabase SQL Editor.'
      );
      err.code = 'MIGRATION_REQUIRED';
      throw err;
    }
    throw error;
  }
  return data;
}

export async function archiveAndResetMorningStock(stallId, menuItems = [], weatherCondition = 'CLEAR') {
  const sb = ensureSupabase();
  const todayKey = getIstDateKey();
  const season = detectCurrentSeason();

  const logsToWrite = menuItems
    .filter((item) => (Number(item.prepared_qty) || 0) > 0 || (Number(item.sold_qty) || 0) > 0)
    .map((item) => ({
      stall_id: stallId,
      menu_item_id: item.id,
      log_date: todayKey,
      season,
      weather_condition: weatherCondition,
      prepared_qty: Math.max(0, Number(item.prepared_qty) || 0),
      sold_qty: Math.max(0, Number(item.sold_qty) || 0),
      unsold_saved_clearout: 0,
    }));

  if (logsToWrite.length > 0) {
    const { error: logErr } = await sb
      .from('daily_inventory_logs')
      .upsert(logsToWrite, { onConflict: 'stall_id,menu_item_id,log_date' });
    if (logErr) throw logErr;
  }

  const updates = await Promise.all(
    menuItems.map((item) => {
      const nextStock = Math.max(0, (Number(item.prepared_qty) || 0) - (Number(item.walk_in_buffer) || 0));
      return updatePartnerMenuItem(item.id, { daily_stock: nextStock, sold_qty: 0 });
    })
  );
  return { loggedCount: logsToWrite.length, updates };
}

export async function createPartnerMenuItem(stallId, payload) {
  const sb = ensureSupabase();
  const price = Number(payload.price_inr);
  if (!Number.isFinite(price) || price < 1) {
    throw new Error('Menu item price must be at least ₹1.');
  }
  const prepared = Math.max(0, Number(payload.prepared_qty) || 0);
  const buffer = Math.max(0, Math.min(prepared, Number(payload.walk_in_buffer) || 0));
  const { data, error } = await sb
    .from('menu_items')
    .insert({
      stall_id: stallId,
      name: payload.name.trim(),
      price_inr: Math.round(price),
      description: payload.description?.trim() || null,
      category: payload.category || 'Sprouts & Salads',
      fitness_tag: payload.fitness_tag || 'QUICK_BREAKFAST',
      season_tag: payload.season_tag || 'ALL_YEAR',
      protein_grams: Number(payload.protein_grams) || 0,
      calories: Number(payload.calories) || 0,
      prep_time_mins: Number(payload.prep_time_mins) || 8,
      prepared_qty: prepared,
      walk_in_buffer: buffer,
      daily_stock: Math.max(0, prepared - buffer),
      sold_qty: 0,
      is_active: true,
      clear_out_eligible: Boolean(payload.clear_out_eligible),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updatePartnerMenuItem(itemId, patch) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('menu_items')
    .update(patch)
    .eq('id', itemId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deletePartnerMenuItem(itemId) {
  const sb = ensureSupabase();
  const { error } = await sb.from('menu_items').delete().eq('id', itemId);
  if (error) throw error;
}

export async function updatePartnerStall(stallId, patch) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('stalls')
    .update(patch)
    .eq('id', stallId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function createClearOutOffer(stallId, payload) {
  const sb = ensureSupabase();
  const original = Math.round(Number(payload.original_price_inr) || 0);
  const discounted = Math.round(Number(payload.discount_price_inr) || 0);
  if (original < 2 || discounted < 1 || discounted >= original) {
    throw new Error('Clear-Out price must be lower than original price and at least ₹1.');
  }
  const pct = Math.max(1, Math.min(90, Math.round(((original - discounted) / original) * 100)));
  const { data, error } = await sb
    .from('clear_out_offers')
    .insert({
      stall_id: stallId,
      menu_item_id: payload.menu_item_id || null,
      item_name: payload.item_name.trim(),
      original_price_inr: original,
      discount_price_inr: discounted,
      discount_pct: pct,
      remaining_qty: Math.max(0, Number(payload.remaining_qty) || 0),
      expires_at: payload.expires_at || null,
      is_active: true,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateClearOutOffer(offerId, patch) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('clear_out_offers')
    .update(patch)
    .eq('id', offerId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteClearOutOffer(offerId) {
  const sb = ensureSupabase();
  const { error } = await sb.from('clear_out_offers').delete().eq('id', offerId);
  if (error) throw error;
}

/* =========================================================================
 * PARTNER CHANGE REQUESTS WORKFLOW (Partner proposes -> Admin approves)
 * ========================================================================= */

export const CHANGE_REQUEST_LABELS = {
  MENU_ADD: 'Add Menu Item',
  MENU_EDIT: 'Edit Menu Item',
  MENU_TOGGLE: 'Toggle Dish Availability',
  MENU_DELETE: 'Remove Menu Item',
  STALL_PROFILE: 'Stall Profile & UPI',
  STALL_LOCATION: 'Location, GPS & Hours',
  CLEAR_OUT_ADD: 'Publish Clear-Out Deal',
  CLEAR_OUT_TOGGLE: 'Toggle Clear-Out Deal',
  CLEAR_OUT_DELETE: 'Remove Clear-Out Deal',
};

export async function submitPartnerChangeRequest({
  stallId,
  vendorId,
  entityType,
  targetId = null,
  title,
  currentSnapshot = {},
  proposedPayload,
}) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('partner_change_requests')
    .insert({
      stall_id: stallId,
      vendor_id: vendorId,
      entity_type: entityType,
      target_id: targetId,
      title: String(title || CHANGE_REQUEST_LABELS[entityType] || 'Partner Change').trim(),
      current_snapshot: currentSnapshot || {},
      proposed_payload: proposedPayload || {},
      status: 'PENDING',
    })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Migration 003 is not yet applied in Supabase SQL Editor. Run backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql first.'
      );
    }
    throw error;
  }
  return data;
}

export async function fetchPartnerChangeRequests({ stallId = null } = {}) {
  const sb = ensureSupabase();
  let query = sb
    .from('partner_change_requests')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (stallId) {
    query = query.eq('stall_id', stallId);
  }

  const [reqRes, stallsRes, usersRes] = await Promise.all([
    query,
    stallId ? Promise.resolve({ data: [] }) : sb.from('stalls').select('id, name, landmark'),
    stallId ? Promise.resolve({ data: [] }) : sb.from('users').select('id, full_name, email, phone'),
  ]);

  if (reqRes.error) {
    if (isMissingTableError(reqRes.error)) {
      return { rows: [], migrationMissing: true };
    }
    throw reqRes.error;
  }

  const partialErrors = [];
  if (stallsRes.error) partialErrors.push(`stalls lookup: ${stallsRes.error.message}`);
  if (usersRes.error) partialErrors.push(`users lookup: ${usersRes.error.message}`);

  const stallMap = Object.fromEntries((stallsRes.data || []).map((s) => [s.id, s]));
  const userMap = Object.fromEntries((usersRes.data || []).map((u) => [u.id, u]));

  const rows = (reqRes.data || []).map((r) => ({
    ...r,
    typeLabel: CHANGE_REQUEST_LABELS[r.entity_type] || r.entity_type,
    stallName: stallMap[r.stall_id]?.name || 'Stall',
    stallLandmark: stallMap[r.stall_id]?.landmark || '',
    partnerName: userMap[r.vendor_id]?.full_name || 'Food Partner',
    partnerEmail: userMap[r.vendor_id]?.email || '',
  }));

  return { rows, migrationMissing: false, partialErrors };
}

export async function cancelPartnerChangeRequest(requestId) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('partner_change_requests')
    .update({ status: 'CANCELLED', updated_at: new Date().toISOString() })
    .eq('id', requestId)
    .eq('status', 'PENDING')
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function approvePartnerChangeRequest({ requestId, notes = '' }) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('approve_partner_change_request', {
    p_request_id: requestId,
    p_notes: notes.trim() || null,
  });
  if (error) throw error;
  return data;
}

export async function rejectPartnerChangeRequest({ requestId, notes = '' }) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('reject_partner_change_request', {
    p_request_id: requestId,
    p_notes: notes.trim() || null,
  });
  if (error) throw error;
  return data;
}

/* =========================================================================
 * SAFE INSTANT PARTNER OPS (Migration 006: GPS <=150m & Clear-Out 15%-30%)
 * ========================================================================= */

export async function quickPartnerGpsCheckin({ stallId, lat, lng }) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('partner_quick_gps_checkin', {
    p_stall_id: stallId,
    p_lat: Number(lat),
    p_lng: Number(lng),
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) return { applied: false, approval_required: true, missingRpc: true };
    throw error;
  }
  return data;
}

export async function publishSafeClearOutOffer({
  stallId,
  menuItemId = null,
  itemName,
  originalPriceInr,
  discountPriceInr,
  remainingQty = 5,
}) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('partner_publish_safe_clear_out', {
    p_stall_id: stallId,
    p_menu_item_id: menuItemId || null,
    p_item_name: String(itemName || '').trim(),
    p_original_price_inr: Math.round(Number(originalPriceInr) || 0),
    p_discount_price_inr: Math.round(Number(discountPriceInr) || 0),
    p_remaining_qty: Math.max(1, Math.round(Number(remainingQty) || 5)),
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) return { applied: false, approval_required: true, missingRpc: true };
    throw error;
  }
  return data;
}

export async function toggleSafeClearOutOffer({ offerId, isActive }) {
  const sb = ensureSupabase();
  const { data, error } = await sb.rpc('partner_toggle_safe_clear_out', {
    p_offer_id: offerId,
    p_is_active: Boolean(isActive),
  });
  if (error) {
    const missingRpc = error.code === 'PGRST202' || error.code === '42883';
    if (missingRpc) return { applied: false, approval_required: true, missingRpc: true };
    throw error;
  }
  return data;
}

export async function fetchMyAccountDeletionRequest(userId) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('account_deletion_requests')
    .select('id, status, reason, created_at, reviewed_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) return { migrationMissing: true, request: null };
    throw error;
  }
  return { migrationMissing: false, request: data || null };
}

export async function submitAccountDeletionRequest({ userId, email = '', role = 'BUYER', reason = '' }) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('account_deletion_requests')
    .insert({
      user_id: userId,
      user_email: String(email || '').trim() || null,
      role_snapshot: ['ADMIN', 'VENDOR', 'BUYER'].includes(String(role).toUpperCase())
        ? String(role).toUpperCase()
        : 'BUYER',
      reason: String(reason || '').trim().slice(0, 500) || null,
      status: 'PENDING',
    })
    .select('id, status, reason, created_at')
    .single();

  if (error) {
    if (isMissingTableError(error)) return { migrationMissing: true, request: null };
    throw error;
  }
  return { migrationMissing: false, request: data };
}

export async function fetchAllAccountDeletionRequests() {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('account_deletion_requests')
    .select('id, user_id, user_email, role_snapshot, reason, status, admin_notes, created_at, reviewed_at')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    if (isMissingTableError(error)) return { migrationMissing: true, requests: [] };
    throw error;
  }
  return { migrationMissing: false, requests: data || [] };
}

export async function updateAccountDeletionRequestStatus({
  requestId,
  status,
  adminUserId = null,
}) {
  const sb = ensureSupabase();
  const { data, error } = await sb
    .from('account_deletion_requests')
    .update({
      status,
      reviewed_by: adminUserId || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .select('id, status, reviewed_at')
    .single();

  if (error) throw error;
  return data;
}
