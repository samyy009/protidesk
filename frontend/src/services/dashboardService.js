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
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);

  const [
    buyersRes,
    vendorsRes,
    stallsRes,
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
    sb
      .from('orders')
      .select('id, stall_id, buyer_name, item_name, pickup_code, unit_price_inr, quantity, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    sb.from('partner_applications').select('id, status'),
    sb.from('hygiene_inspections').select('id, status'),
    sb.from('clear_out_offers').select('id, is_active, remaining_qty'),
    sb.from('daily_inventory_logs').select('prepared_qty, sold_qty, unsold_saved_clearout, log_date').gte('log_date', weekStart.toISOString().slice(0, 10)),
    sb.from('partner_change_requests').select('id, status'),
  ]);

  const stalls = stallsRes.data || [];
  const orders = ordersRes.data || [];
  const stallNameMap = Object.fromEntries(stalls.map((s) => [s.id, s.name]));

  const todayOrders = orders.filter((o) => new Date(o.created_at) >= todayStart && o.status !== 'CANCELLED');
  const todayRevenue = todayOrders.reduce(
    (sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
    0
  );

  // Build 7-day order trend
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const count = orders.filter(
      (o) => String(o.created_at || '').slice(0, 10) === key && o.status !== 'CANCELLED'
    ).length;
    days.push({ key, label, count });
  }

  const missingMigrations = [];
  if (isMissingTableError(appsRes.error)) missingMigrations.push('partner_applications');
  if (isMissingTableError(inspectionsRes.error)) missingMigrations.push('hygiene_inspections');
  if (isMissingTableError(clearOutRes.error)) missingMigrations.push('clear_out_offers');
  if (isMissingTableError(changeReqRes.error)) missingMigrations.push('partner_change_requests');

  const vendors = vendorsRes.data || [];
  const activePartners = vendors.filter((v) => !v.is_suspended && (!v.partner_status || v.partner_status === 'APPROVED')).length;
  const activeStalls = stalls.filter((s) => s.approval_status === 'ACTIVE').length;
  const pendingApps = appsRes.error
    ? stalls.filter((s) => s.approval_status === 'PENDING').length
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
      totalOrders: orders.length,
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
    if (!missingRpc) throw rpcErr;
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

  // Keep user's trusted partner_status in sync
  const targetUserId = userId || app?.user_id;
  if (targetUserId && (status === 'APPROVED' || status === 'REJECTED')) {
    await sb
      .from('users')
      .update({
        role: status === 'APPROVED' ? 'VENDOR' : 'BUYER',
        partner_status: status,
      })
      .eq('id', targetUserId);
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
    const partnerStatus =
      patch.approval_status === 'ACTIVE'
        ? 'APPROVED'
        : patch.approval_status === 'SUSPENDED'
        ? 'SUSPENDED'
        : 'PENDING';
    await sb
      .from('users')
      .update({
        partner_status: partnerStatus,
        is_suspended: patch.approval_status === 'SUSPENDED',
      })
      .eq('id', vendorId);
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
        const start = `${date}T00:00:00.000Z`;
        const end = `${date}T23:59:59.999Z`;
        q = q.gte('created_at', start).lte('created_at', end);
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
  const [logsRes, offersRes, stallsRes, itemsRes] = await Promise.all([
    sb
      .from('daily_inventory_logs')
      .select('*')
      .gte('log_date', weekStart.toISOString().slice(0, 10))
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

  // 7-day waste trend (in portions/units unsold)
  const trend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const dayLogs = logs.filter((l) => l.log_date === key);
    const unsold = dayLogs.reduce((sum, l) => sum + (Number(l.unsold_qty) || 0), 0);
    const saved = dayLogs.reduce((sum, l) => sum + (Number(l.unsold_saved_clearout) || 0), 0);
    trend.push({ key, label, unsold, saved });
  }

  const unsoldPortions = (itemsRes.data || []).reduce(
    (sum, i) => sum + (i.is_active ? Number(i.daily_stock) || 0 : 0),
    0
  );

  return {
    trend,
    offers,
    unsoldPortions,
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
    const areaSqKm = Number(z.area_sq_km) || Math.PI * Math.pow((Number(z.radius_meters) || 500) / 1000, 2);
    return {
      ...z,
      activeStallsCount: activeCount,
      totalStallsCount: zoneStalls.length,
      areaSqKm: Number(areaSqKm.toFixed(1)),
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
  const since30 = new Date();
  since30.setDate(since30.getDate() - 30);

  const [ordersRes, stallsRes, menuRes, logsRes] = await Promise.all([
    sb
      .from('orders')
      .select('id, stall_id, menu_item_id, item_name, unit_price_inr, quantity, status, created_at')
      .gte('created_at', since30.toISOString()),
    sb.from('stalls').select('id, name, hygiene_score, verified_clean'),
    sb.from('menu_items').select('id, name, category, fitness_tag'),
    sb.from('daily_inventory_logs').select('stall_id, unsold_saved_clearout'),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  const orders = (ordersRes.data || []).filter((o) => o.status !== 'CANCELLED');
  const stalls = stallsRes.data || [];
  const stallMap = Object.fromEntries(stalls.map((s) => [s.id, s]));
  const menuCatMap = Object.fromEntries(
    (menuRes.data || []).map((m) => [m.id, m.category || m.fitness_tag || 'Healthy Bowls'])
  );

  // Weekly revenue trend (last 7 weeks / buckets)
  const weekly = [];
  for (let w = 6; w >= 0; w--) {
    const end = new Date();
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const rev = orders
      .filter((o) => {
        const dt = new Date(o.created_at);
        return dt >= start && dt <= end;
      })
      .reduce((sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1), 0);
    weekly.push({ label: `W${7 - w}`, revenue: rev });
  }

  // Category share
  const catCounts = {};
  orders.forEach((o) => {
    const cat = menuCatMap[o.menu_item_id] || 'Other Healthy';
    catCounts[cat] = (catCounts[cat] || 0) + (Number(o.quantity) || 1);
  });
  const totalQty = Object.values(catCounts).reduce((a, b) => a + b, 0) || 1;
  const categories = Object.entries(catCounts)
    .map(([name, count]) => ({ name, count, pct: Math.round((count / totalQty) * 100) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Top partner performance
  const perfMap = {};
  orders.forEach((o) => {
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
    totalRevenue30d: orders.reduce(
      (s, o) => s + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
      0
    ),
    totalOrders30d: orders.length,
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

export async function updatePartnerOrderStatus(orderId, nextDbStatus) {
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

export async function createPartnerMenuItem(stallId, payload) {
  const sb = ensureSupabase();
  const prepared = Math.max(0, Number(payload.prepared_qty) || 0);
  const buffer = Math.max(0, Math.min(prepared, Number(payload.walk_in_buffer) || 0));
  const { data, error } = await sb
    .from('menu_items')
    .insert({
      stall_id: stallId,
      name: payload.name.trim(),
      price_inr: Math.max(1, Number(payload.price_inr) || 0),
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
  const original = Math.max(1, Number(payload.original_price_inr) || 0);
  const discounted = Math.max(1, Number(payload.discount_price_inr) || 0);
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

  return { rows, migrationMissing: false };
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
