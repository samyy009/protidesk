/**
 * Free Open-Meteo API (No API key or credit card required)
 * Checks current rain status + next-hour precipitation probability.
 */
export async function checkRainStatus(lat = 12.9352, lng = 77.6245) {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=precipitation,weather_code,temperature_2m` +
      `&hourly=precipitation_probability&forecast_days=1&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Weather fetch failed');
    const data = await res.json();

    const precipitation = data?.current?.precipitation ?? 0;
    const code = data?.current?.weather_code ?? 0;
    const temperatureC = data?.current?.temperature_2m ?? null;

    // Peak precipitation probability across next 3 hours
    const probs = data?.hourly?.precipitation_probability ?? [];
    const currentHour = new Date().getHours();
    const upcomingSlice = probs.slice(currentHour, currentHour + 3);
    const precipitationProb =
      upcomingSlice.length > 0 ? Math.max(...upcomingSlice) : probs[0] ?? 0;

    const isRaining = precipitation > 0.2 || code >= 51;
    const rainModeRecommended = isRaining || precipitationProb >= 60;

    return {
      isRaining,
      precipitation,
      precipitationProb,
      rainModeRecommended,
      temperatureC,
      code,
    };
  } catch {
    return {
      isRaining: false,
      precipitation: 0,
      precipitationProb: 0,
      rainModeRecommended: false,
      temperatureC: null,
      code: 0,
    };
  }
}
