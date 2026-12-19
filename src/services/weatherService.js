/**
 * Free Open-Meteo API (No API key or credit card required)
 * Checks if rain is forecasted at the given coordinates.
 */
export async function checkRainStatus(lat = 12.9352, lng = 77.6245) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=precipitation,weather_code&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Weather fetch failed');
    const data = await res.json();
    const precipitation = data?.current?.precipitation ?? 0;
    const code = data?.current?.weather_code ?? 0;
    const isRaining = precipitation > 0.2 || code >= 51;
    return { isRaining, precipitation, code };
  } catch {
    return { isRaining: false, precipitation: 0, code: 0 };
  }
}
