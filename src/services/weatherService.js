/**
 * Free Open-Meteo API (No API key or credit card required)
 * Checks current rain status + next-3-hour precipitation probability,
 * with a 6s request timeout and 5-minute coordinate cache for weak street 4G.
 */
const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;
const WEATHER_TIMEOUT_MS = 6000;
const weatherCache = new Map();

export function clearWeatherCache() {
  weatherCache.clear();
}

export async function checkRainStatus(lat = 12.9352, lng = 77.6245) {
  const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.9352;
  const safeLng = Number.isFinite(Number(lng)) ? Number(lng) : 77.6245;
  const cacheKey = `${safeLat.toFixed(2)},${safeLng.toFixed(2)}`;

  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return cached.value;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS)
    : null;

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${safeLat}&longitude=${safeLng}` +
      `&current=precipitation,weather_code,temperature_2m` +
      `&hourly=precipitation_probability&forecast_days=2&timezone=auto`;

    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error('Weather fetch failed');
    const data = await res.json();

    const precipitation = data?.current?.precipitation ?? 0;
    const code = data?.current?.weather_code ?? 0;
    const temperatureC = data?.current?.temperature_2m ?? null;

    const probs = data?.hourly?.precipitation_probability ?? [];
    const currentHour = new Date().getHours();
    const upcomingSlice = probs.slice(currentHour, currentHour + 3);
    const precipitationProb =
      upcomingSlice.length > 0 ? Math.max(...upcomingSlice) : probs[0] ?? 0;

    const isRaining = precipitation > 0.2 || code >= 51;
    const rainModeRecommended = isRaining || precipitationProb >= 60;

    const result = {
      isRaining,
      precipitation,
      precipitationProb,
      rainModeRecommended,
      temperatureC,
      code,
    };
    weatherCache.set(cacheKey, { fetchedAt: Date.now(), value: result });
    return result;
  } catch {
    if (cached?.value) return cached.value;
    return {
      isRaining: false,
      precipitation: 0,
      precipitationProb: 0,
      rainModeRecommended: false,
      temperatureC: null,
      code: 0,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
