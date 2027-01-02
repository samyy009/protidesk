/**
 * ProtiDesk Backend & Service Layer Unit Tests (Zero external dependencies, runs offline in CI).
 * Resolves Vite & frontend/src/* cleanly whether executed from repo root or frontend/.
 * Usage: node scripts/test-backend.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');
const frontendDir = path.join(repoRoot, 'frontend');
const requireFromFrontend = createRequire(path.join(frontendDir, 'package.json'));
const { createServer } = requireFromFrontend('vite');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

globalThis.localStorage = createMemoryStorage();

const server = await createServer({
  root: frontendDir,
  configFile: path.join(frontendDir, 'vite.config.js'),
  envDir: path.join(repoRoot, 'scripts'), // Isolate from local .env so LOCAL fallback paths run deterministically
  optimizeDeps: { noDiscovery: true, entries: [] },
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  const auth = await server.ssrLoadModule('/src/services/authService.js');
  const offline = await server.ssrLoadModule('/src/services/offlineSync.js');
  const auto = await server.ssrLoadModule('/src/services/automationEngine.js');
  const dash = await server.ssrLoadModule('/src/services/dashboardService.js');
  const sb = await server.ssrLoadModule('/src/services/supabaseClient.js');
  const rt = await server.ssrLoadModule('/src/services/realtimeService.js');
  const weather = await server.ssrLoadModule('/src/services/weatherService.js');
  const mock = await server.ssrLoadModule('/src/data/mockStalls.js');
  const catalogMod = await server.ssrLoadModule('/src/data/foodCatalog.js');

  // 1. authService: SHA-256 local demo hashing, legacy login, unified PR #6 access exports
  for (const fn of [
    'loginAdmin',
    'loginPartner',
    'registerPartnerApplication',
    'fetchTrustedAccessProfile',
    'verifyTrustedSession',
    'signOutAccount',
  ]) {
    assert.equal(typeof auth[fn], 'function', `Missing authService.${fn}`);
  }

  const reg = await auth.registerBuyerAccount({
    fullName: 'Rohan Gym',
    phone: '9876543210',
    email: 'rohan@protidesk.in',
    password: 'StrongPassword1',
    area: 'HSR Sector 2',
  });
  assert.equal(reg.user.role, 'BUYER');
  assert.equal(reg.user.mode, 'LOCAL_ACCOUNT');
  assert.equal(reg.user.password, undefined);

  const storedAccounts = JSON.parse(
    globalThis.localStorage.getItem('protidesk_buyer_accounts_v1')
  );
  assert.equal(storedAccounts.length, 1);
  assert.match(storedAccounts[0].password, /^sha256:[a-f0-9]{64}$/);

  const logged = await auth.loginAccount({
    identifier: '9876543210',
    password: 'StrongPassword1',
  });
  assert.equal(logged.email, 'rohan@protidesk.in');
  assert.equal(logged.password, undefined);

  await assert.rejects(
    () => auth.loginAccount({ identifier: '9876543210', password: 'Wrong' }),
    /Incorrect password/
  );
  await assert.rejects(
    () =>
      auth.registerBuyerAccount({
        fullName: 'Dup',
        phone: '9876543210',
        email: 'rohan2@protidesk.in',
        password: 'x',
        area: 'HSR',
      }),
    /already exists/
  );

  storedAccounts.push({
    id: 'legacy-1',
    phone: '9000000099',
    email: 'legacy@protidesk.in',
    password: 'old-plain-password',
    role: 'BUYER',
  });
  globalThis.localStorage.setItem(
    'protidesk_buyer_accounts_v1',
    JSON.stringify(storedAccounts)
  );
  const legacyLogin = await auth.loginAccount({
    identifier: '9000000099',
    password: 'old-plain-password',
  });
  assert.equal(legacyLogin.id, 'legacy-1');

  assert.equal(typeof sb.shouldAllowLocalDemo, 'function');
  assert.equal(sb.shouldAllowLocalDemo({ isProd: true, configured: false }), false);
  assert.equal(sb.shouldAllowLocalDemo({ isProd: true, configured: true }), false);
  assert.equal(sb.shouldAllowLocalDemo({ isProd: false, configured: true }), false);
  assert.equal(sb.shouldAllowLocalDemo({ isProd: false, configured: false }), true);

  const resetMsg = await auth.requestPasswordReset('rohan@protidesk.in');
  assert.match(resetMsg, /local demo mode/i);

  // Strong password policy checks for Admin & Food Partner
  const weakShort = auth.evaluatePasswordStrength('Ab1!short', 'VENDOR', 'partner@protidesk.in');
  assert.equal(weakShort.valid, false);
  const weakCommon = auth.evaluatePasswordStrength('ProtiDesk@2026!', 'ADMIN', 'admin@protidesk.in');
  assert.equal(weakCommon.valid, false);
  const weakPrefix = auth.evaluatePasswordStrength('AdminUser@99881!', 'ADMIN', 'adminuser@protidesk.in');
  assert.equal(weakPrefix.valid, false);
  const strongOk = auth.evaluatePasswordStrength('K9$mV7#qL2!pX8@z', 'ADMIN', 'admin@protidesk.in');
  assert.equal(strongOk.valid, true);
  assert.equal(strongOk.label, 'Very Strong');

  await assert.rejects(
    () =>
      auth.registerPartnerApplication({
        fullName: 'Weak Partner',
        businessName: 'Test Cart',
        phone: '9876543211',
        email: 'weakpartner@example.com',
        password: 'weakpassword1',
        area: 'HSR Layout',
      }),
    /too weak/i
  );

  // Verify hashless local record is rejected (no empty-secret bypass)
  storedAccounts.push({
    id: 'no-hash-1',
    phone: '9000000088',
    email: 'nohash@protidesk.in',
    role: 'BUYER',
  });
  globalThis.localStorage.setItem(
    'protidesk_buyer_accounts_v1',
    JSON.stringify(storedAccounts)
  );
  await assert.rejects(
    () => auth.loginAccount({ identifier: '9000000088', password: 'any-password' }),
    /Incorrect password/
  );

  // dashboardService change-request, IST date helpers & transition guard checks
  for (const fn of [
    'submitPartnerChangeRequest',
    'fetchPartnerChangeRequests',
    'cancelPartnerChangeRequest',
    'approvePartnerChangeRequest',
    'rejectPartnerChangeRequest',
    'rejectPartnerOrderAtomic',
    'verifyPartnerOrderUpiPayment',
    'adjustPartnerMenuStockAtomic',
    'archiveAndResetMorningStock',
    'quickPartnerGpsCheckin',
    'publishSafeClearOutOffer',
    'toggleSafeClearOutOffer',
  ]) {
    assert.equal(typeof dash[fn], 'function', `Missing dashboardService.${fn}`);
  }
  assert.ok(dash.CHANGE_REQUEST_LABELS.MENU_ADD);
  assert.ok(dash.CHANGE_REQUEST_LABELS.STALL_LOCATION);
  assert.equal(dash.getIstDateKey('2026-12-28T20:00:00.000Z'), '2026-12-29'); // 01:30 AM IST next day
  const bounds = dash.getIstDayBoundsUtc('2026-12-29');
  assert.equal(bounds.startIso, '2026-12-28T18:30:00.000Z');
  assert.equal(bounds.endIso, '2026-12-29T18:29:59.999Z');
  assert.equal(dash.validateOrderTransition('NEW', 'ACCEPTED'), true);
  assert.equal(dash.validateOrderTransition('READY', 'NEW'), false);
  assert.equal(dash.validateOrderTransition('CANCELLED', 'READY'), false);
  assert.equal(dash.validateOrderTransition('PICKED_UP', 'CANCELLED'), false);
  assert.equal(dash.detectCurrentSeason(new Date(2026, 6, 15)), 'MONSOON');
  assert.equal(dash.detectCurrentSeason(new Date(2026, 11, 15)), 'WINTER');
  assert.equal(dash.detectCurrentSeason(new Date(2026, 3, 15)), 'SUMMER');
  console.log('✅ authService & change-request workflow tests passed');

  // 2. offlineSync: retry, mid-flush preservation (@Lz020316), & concurrency lock
  offline.clearOfflineQueue();
  offline.enqueueOfflineAction({ type: 'STOCK', itemId: 'item-1', nextStock: 19 });
  offline.enqueueOfflineAction({ type: 'ORDER_PICKED_UP', orderId: 'ord-2' });
  assert.equal(offline.getOfflineQueue().length, 2);

  const flushRes = await offline.flushOfflineQueue(async (action) => {
    if (action.type === 'ORDER_PICKED_UP') {
      throw new Error('Transient 4G drop');
    }
  });
  assert.equal(flushRes.synced, 1);
  assert.equal(flushRes.remaining.length, 1);
  assert.equal(flushRes.remaining[0].type, 'ORDER_PICKED_UP');

  // Mid-flush enqueue when A resolves -> [B] remains
  offline.clearOfflineQueue();
  offline.enqueueOfflineAction({ type: 'ORDER_PICKED_UP', orderId: 'ord-A' });
  let releaseA;
  const pendingFlushSuccess = offline.flushOfflineQueue(
    () =>
      new Promise((resolve) => {
        releaseA = resolve;
      })
  );
  offline.enqueueOfflineAction({ type: 'STOCK_UPDATE', itemId: 'item-1', nextStock: 4 });
  releaseA();
  const midResSuccess = await pendingFlushSuccess;
  assert.equal(midResSuccess.synced, 1);
  assert.equal(midResSuccess.remaining.length, 1);
  assert.equal(midResSuccess.remaining[0].nextStock, 4);
  assert.equal(offline.getOfflineQueue().length, 1);
  assert.equal(offline.getOfflineQueue()[0].nextStock, 4);

  // Mid-flush enqueue when A rejects -> [A, B] remain and next flush replays both
  offline.clearOfflineQueue();
  offline.enqueueOfflineAction({ type: 'ORDER_PICKED_UP', orderId: 'ord-A2' });
  let rejectA;
  const pendingFlushFail = offline.flushOfflineQueue(
    () =>
      new Promise((_, reject) => {
        rejectA = reject;
      })
  );
  offline.enqueueOfflineAction({ type: 'STOCK_UPDATE', itemId: 'item-1', nextStock: 4 });
  rejectA(new Error('Network timeout'));
  const midResFail = await pendingFlushFail;
  assert.equal(midResFail.synced, 0);
  assert.equal(midResFail.remaining.length, 2);
  assert.equal(offline.getOfflineQueue().length, 2);
  assert.equal(offline.getOfflineQueue()[1].nextStock, 4);

  const replayed = [];
  const replayRes = await offline.flushOfflineQueue(async (item) => {
    replayed.push(item.orderId || item.itemId);
  });
  assert.equal(replayRes.synced, 2);
  assert.deepEqual(replayed, ['ord-A2', 'item-1']);
  assert.equal(offline.getOfflineQueue().length, 0);

  // Concurrent flush guard
  offline.clearOfflineQueue();
  offline.enqueueOfflineAction({ type: 'STOCK_UPDATE', itemId: 'item-1', nextStock: 7 });
  let execCalls = 0;
  let releaseShared;
  const p1 = offline.flushOfflineQueue(
    () =>
      new Promise((resolve) => {
        execCalls += 1;
        releaseShared = resolve;
      })
  );
  const p2 = offline.flushOfflineQueue(async () => {
    execCalls += 1;
  });
  releaseShared();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(execCalls, 1);
  assert.deepEqual(r1, r2);
  assert.equal(r1.synced, 1);
  assert.equal(offline.getOfflineQueue().length, 0);
  console.log('✅ offlineSync queue resilience & mid-flush regression tests passed');

  // 3. automationEngine
  const now = new Date(2026, 11, 28, 10, 0, 0);
  const clearOut = auto.evaluateClearOutSuggestion(
    {
      isOpen: true,
      emergencyClosed: false,
      clearOutActive: false,
      closingTime: '10:30 AM',
      items: [{ stock: 8 }],
    },
    now
  );
  assert.equal(clearOut.shouldSuggest, true);

  const deadMan = auto.evaluateDeadManSwitch(
    { isOpen: true, lastCheckinAt: new Date(now.getTime() - 40 * 60000).toISOString() },
    now
  );
  assert.equal(deadMan.isStale, true);

  const hygiene = auto.evaluateHygieneRenewal(
    { hygieneLastCheckedAt: new Date(now.getTime() - 8 * 86400000).toISOString() },
    now
  );
  assert.equal(hygiene.isDue, true);

  const forecast = auto.computeMorningPrepForecast(
    { id: 's1', items: [{ sold: 20 }] },
    [
      { stallId: 's1', status: 'ACTIVE' },
      { stallId: 's1', status: 'ACTIVE' },
      { stallId: 's2', status: 'ACTIVE' },
    ]
  );
  assert.equal(forecast.confirmedPasses, 2);
  assert.equal(forecast.estimatedWalkIn, 7);
  assert.equal(forecast.recommendedTotal, 9);
  console.log('✅ automationEngine logic tests passed');

  // 4. supabaseClient LOCAL mode safety & DB mappers
  assert.equal(sb.isSupabaseConfigured, false);
  const dummyOrder = {
    id: sb.generateUuid(),
    stallId: 's1',
    itemId: 'i1',
    code: '1234',
    slot: '08:30 AM',
  };
  assert.equal((await sb.placeOrderAtomicInSupabase(dummyOrder)).skipped, true);
  assert.equal((await sb.cancelOrderAtomicInSupabase(dummyOrder.id)).skipped, true);
  assert.equal((await sb.sendBuyerPingInSupabase(dummyOrder.id, true)).skipped, true);
  assert.equal((await sb.verifyOrderUpiPaymentInSupabase(dummyOrder.id, '123456789012')).skipped, true);
  assert.equal((await sb.adjustMenuStockAtomicInSupabase('i1', -1)).skipped, true);
  assert.equal((await sb.insertOrderToSupabase(dummyOrder)).skipped, true);
  assert.equal(
    (await sb.logDailyInventoryToSupabase({ stallId: 's1', menuItemId: 'i1' })).skipped,
    true
  );

  // Verify legacy UPI_CLAIMED normalization & reconciliation fields
  const mappedOrder = sb.mapDbOrderToUi({
    id: 'o1',
    pickup_code: '4821',
    stall_id: 's1',
    menu_item_id: 'i1',
    item_name: 'Sprout Salad',
    unit_price_inr: 60,
    quantity: 1,
    slot_time: '08:30 AM',
    payment_status: 'UPI_CLAIMED',
    payment_utr: '435678901234',
    payment_verified_at: '2026-12-29T03:00:00Z',
    status: 'READY',
  });
  assert.equal(mappedOrder.paymentStatus, 'CLAIMED_PAID');
  assert.equal(mappedOrder.paymentUtr, '435678901234');
  assert.equal(mappedOrder.paymentVerifiedAt, '2026-12-29T03:00:00Z');

  const mappedPass = sb.mapDbPassToUi(
    {
      id: 'p1',
      stall_id: 's1',
      menu_item_id: 'm1',
      plan_type: 'GYM_6DAY',
      remaining_days: 6,
      total_days: 6,
      rollover_days_added: 1,
      pickup_slot: '07:30 AM',
      status: 'ACTIVE',
    },
    [{ id: 's1', name: 'Raju Cart' }]
  );
  assert.equal(mappedPass.menuItemId, 'm1');
  assert.equal(mappedPass.rolloverDaysAdded, 1);
  assert.equal(mappedPass.stallName, 'Raju Cart');
  console.log('✅ supabaseClient fallback & mapper tests passed');

  // 5. mockStalls integrity
  const stallIds = new Set(mock.INITIAL_STALLS.map((s) => s.id));
  assert.equal(stallIds.size, mock.INITIAL_STALLS.length);
  const allItems = mock.INITIAL_STALLS.flatMap((s) => s.items);
  const itemIds = new Set(allItems.map((i) => i.id));
  assert.equal(itemIds.size, allItems.length);
  for (const item of allItems) {
    assert.ok(item.price > 0, `Invalid price on ${item.id}`);
    assert.ok(item.unitCost > 0 && item.unitCost < item.price, `Invalid unitCost on ${item.id}`);
  }
  for (const ord of mock.INITIAL_ORDERS) {
    const st = mock.INITIAL_STALLS.find((s) => s.id === ord.stallId);
    assert.ok(st, `Missing stall ${ord.stallId} for order ${ord.id}`);
    const it = st.items.find((i) => i.id === ord.itemId);
    assert.ok(it && it.name === ord.itemName, `Mismatched item on order ${ord.id}`);
  }
  for (const p of mock.INITIAL_PASSES) {
    assert.ok(stallIds.has(p.stallId), `Missing stall ${p.stallId} on pass ${p.id}`);
  }
  console.log('✅ mockStalls referential & unique ID checks passed');

  // 6. realtimeService, stall alias resolver & weatherService
  const uuidStalls = [
    { id: '22222222-2222-4222-8222-222222222201', name: 'Raju', approvalStatus: 'ACTIVE' },
    { id: '22222222-2222-4222-8222-222222222202', name: 'FreshBowl', approvalStatus: 'ACTIVE' },
  ];
  assert.equal(catalogMod.resolveStallById(uuidStalls, 'stall-2')?.id, uuidStalls[1].id);
  assert.equal(catalogMod.resolveStallById(uuidStalls, 'stall-4')?.id, uuidStalls[1].id);
  assert.equal(
    catalogMod.resolveStallById(uuidStalls, '22222222-2222-4222-8222-222222222201')?.id,
    uuidStalls[0].id
  );
  assert.equal(catalogMod.resolveStallById(uuidStalls, 'missing-id'), null);
  assert.equal(catalogMod.getItemImage({ name: 'Whole-Wheat Egg Wrap' }), '/images/food_egg_wrap.jpg');
  assert.equal(catalogMod.getItemImage({ name: 'Roasted Makhana & Chana' }), '/images/food_makhana_snack.jpg');

  const topic1 = rt.createRealtimeTopic('protidesk-live-sync');
  const topic2 = rt.createRealtimeTopic('protidesk-live-sync');
  assert.notEqual(topic1, topic2, 'Realtime topics must stay unique across subscriptions');

  let rtStatus = null;
  const unsub = rt.subscribeToProtiDeskRealtime({
    onClearOutChange: () => {},
    onStatus: (s) => {
      rtStatus = s;
    },
  });
  assert.equal(rtStatus, 'LOCAL');
  assert.equal(typeof unsub, 'function');
  unsub();

  const fsMod = await import('node:fs');
  const rtSrc = fsMod.readFileSync(path.join(frontendDir, 'src', 'services', 'realtimeService.js'), 'utf8');
  assert.match(rtSrc, /table:\s*'clear_out_offers'/, 'realtimeService must subscribe to clear_out_offers');
  const appSrc = fsMod.readFileSync(path.join(frontendDir, 'src', 'App.jsx'), 'utf8');
  assert.match(appSrc, /onAuthStateChange/, 'App.jsx must re-hydrate live data on auth state changes');
  const adminLayoutSrc = fsMod.readFileSync(path.join(frontendDir, 'src', 'pages', 'admin', 'AdminLayout.jsx'), 'utf8');
  assert.match(adminLayoutSrc, /realtimeTick/, 'AdminLayout must propagate realtimeTick to subpages');

  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  try {
    weather.clearWeatherCache();
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return {
        ok: true,
        json: async () => ({
          current: { precipitation: 1.4, weather_code: 61, temperature_2m: 22.5 },
          hourly: { precipitation_probability: new Array(24).fill(80) },
        }),
      };
    };
    const w1 = await weather.checkRainStatus(12.9719, 77.6412);
    const w2 = await weather.checkRainStatus(12.9721, 77.6414);
    assert.equal(w1.isRaining, true);
    assert.equal(w1.rainModeRecommended, true);
    assert.equal(w2.precipitation, 1.4);
    assert.equal(fetchCalls, 1);

    weather.clearWeatherCache();
    globalThis.fetch = async () => {
      throw new Error('Network offline');
    };
    const wErr = await weather.checkRainStatus(12.9719, 77.6412);
    assert.equal(wErr.isRaining, false);
    assert.equal(wErr.rainModeRecommended, false);
  } finally {
    globalThis.fetch = origFetch;
  }
  console.log('✅ realtimeService & weatherService cache/fallback tests passed');
} finally {
  await server.close();
}
