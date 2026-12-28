/**
 * Zero-Touch Edge-Case Automation Engine (Client-side mirror of supabase/migrations/automations.sql)
 * Evaluates Clear-Out flash discounts, Rain Mode prompts, Dead-Man's Switch,
 * Weekly Hygiene renewals, and Next-Day Morning Prep Forecasts.
 */

function parseClockTimeToToday(timeStr, baseDate = new Date()) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;

  const dt = new Date(baseDate);
  dt.setHours(hours, minutes, 0, 0);
  return dt;
}

/**
 * Suggests 25% Morning Clear-Out when within 45 mins of closing & >5 trays remain.
 */
export function evaluateClearOutSuggestion(stall, now = new Date()) {
  if (!stall || !stall.isOpen || stall.emergencyClosed || stall.clearOutActive) {
    return { shouldSuggest: false, remainingStock: 0, minsUntilClose: null };
  }

  const remainingStock = (stall.items || []).reduce((sum, i) => sum + (i.stock || 0), 0);
  const closeTime = parseClockTimeToToday(stall.closingTime, now);
  if (!closeTime) {
    return { shouldSuggest: remainingStock > 5, remainingStock, minsUntilClose: null };
  }

  const minsUntilClose = Math.round((closeTime.getTime() - now.getTime()) / 60000);
  const shouldSuggest =
    remainingStock > 5 && minsUntilClose >= -15 && minsUntilClose <= 45;

  return { shouldSuggest, remainingStock, minsUntilClose };
}

/**
 * Flags open stalls whose last GPS check-in is older than 30 minutes.
 */
export function evaluateDeadManSwitch(stall, now = new Date()) {
  if (!stall || !stall.isOpen) {
    return { isStale: false, minsSinceCheckin: 0 };
  }
  if (!stall.lastCheckinAt) {
    return { isStale: true, minsSinceCheckin: null };
  }
  const minsSinceCheckin = Math.round(
    (now.getTime() - new Date(stall.lastCheckinAt).getTime()) / 60000
  );
  return {
    isStale: minsSinceCheckin > 30,
    minsSinceCheckin,
  };
}

/**
 * Weekly Hygiene Gate: flags stalls whose last hygiene photo check is missing or >7 days old.
 */
export function evaluateHygieneRenewal(stall, now = new Date()) {
  if (!stall) return { isDue: false, daysAgo: null };
  if (!stall.hygieneLastCheckedAt) {
    return { isDue: true, daysAgo: null };
  }
  const daysAgo = Math.floor(
    (now.getTime() - new Date(stall.hygieneLastCheckedAt).getTime()) / (1000 * 60 * 60 * 24)
  );
  return {
    isDue: daysAgo >= 7,
    daysAgo,
  };
}

/**
 * Next-day prep recommendation: confirmed Routine Passes + 35% of avg historical walk-ins.
 */
export function computeMorningPrepForecast(stall, passes = []) {
  if (!stall) return { confirmedPasses: 0, estimatedWalkIn: 0, recommendedTotal: 0 };
  const confirmedPasses = passes.filter(
    (p) => p.stallId === stall.id && p.status === 'ACTIVE'
  ).length;
  const avgSold = (stall.items || []).reduce(
    (sum, i) => sum + (i.sold || Math.round((i.prepared || 0) * 0.7)),
    0
  );
  const estimatedWalkIn = Math.round(avgSold * 0.35);
  return {
    confirmedPasses,
    estimatedWalkIn,
    recommendedTotal: confirmedPasses + estimatedWalkIn,
  };
}
