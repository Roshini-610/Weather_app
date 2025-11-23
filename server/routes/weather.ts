import type { RequestHandler } from "express";
import type {
  AirQualityResponse,
  CombinedWeatherResponse,
  Forecast5dResponse,
  GeocodeResult,
  CurrentWeather,
  Coordinates,
  WeatherAlert,
} from "@shared/api";

const API_BASE = "https://api.openweathermap.org";

function getApiKey(): string {
  const key = process.env.OPENWEATHER_API_KEY;
  if (!key) {
    throw Object.assign(new Error("Missing OPENWEATHER_API_KEY environment variable"), { status: 500 });
  }
  return key;
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    // Try to parse JSON body for clearer message
    let text = `Upstream error ${res.status}`;
    try {
      const j = await res.clone().json();
      // Common OpenWeather errors include message or cod
      if (j) {
        if (typeof j === 'object' && (j.message || j.cod || j.error)) {
          text = j.message || j.error || JSON.stringify(j);
        } else {
          text = JSON.stringify(j);
        }
      }
    } catch (e) {
      try {
        text = await res.clone().text();
      } catch {}
    }

    // If unauthenticated, give actionable hint
    if (res.status === 401 || /invalid api key/i.test(String(text))) {
      text = 'Invalid OPENWEATHER_API_KEY. Please verify the API key in your environment.';
    }

    const err = new Error(`Upstream error ${res.status}: ${text}`) as any;
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

/**
 * GET /api/weather/search?query=London&limit=5
 * Geocoding search using OpenWeather Direct Geocoding API
 */
export const searchGeocode: RequestHandler = async (req, res) => {
  try {
    const q = String(req.query.query || "").trim();
    const limit = Number(req.query.limit || 5);
    if (!q) return res.status(400).json({ error: "Query is required" });
    const key = getApiKey();
    const url = `${API_BASE}/geo/1.0/direct?q=${encodeURIComponent(q)}&limit=${limit}&appid=${key}`;
    const data = await json<any[]>(url);
    const mapped: GeocodeResult[] = data.map((r) => ({
      name: r.name,
      country: r.country,
      state: r.state,
      lat: r.lat,
      lon: r.lon,
    }));
    res.json(mapped);
  } catch (e: any) {
    res.status(e.status || 500).json({ error: String(e.message || e) });
  }
};

/**
 * Helper to resolve lat/lon from city or query params
 */
function parseCoords(req: any): Coordinates | null {
  const lat = req.query.lat != null ? Number(req.query.lat) : undefined;
  const lon = req.query.lon != null ? Number(req.query.lon) : undefined;
  if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat: lat!, lon: lon! };
  return null;
}

/**
 * Main aggregated endpoint that returns current, forecast, air quality and optional alerts
 * GET /api/weather/combined?city=London&units=metric&lang=en OR with &lat=&lon=
 */
export const getCombinedWeather: RequestHandler = async (req, res) => {
  try {
    const units = (String(req.query.units || "metric") as "standard" | "metric" | "imperial");
    const lang = String(req.query.lang || "en");
    const key = getApiKey();

    let coords: Coordinates | null = parseCoords(req);
    let geocode: GeocodeResult | null = null;

    const city = (req.query.city ? String(req.query.city) : "").trim();
    if (!coords && city) {
      // Query multiple geocoding results and pick best match (prefer exact name match)
      const geoUrl = `${API_BASE}/geo/1.0/direct?q=${encodeURIComponent(city)}&limit=5&appid=${key}`;
      const geo = await json<any[]>(geoUrl);
      if (geo.length === 0) return res.status(404).json({ error: "City not found" });
      // Prefer exact (case-insensitive) match to user's input
      const exact = geo.find((g) => String(g.name).toLowerCase() === city.toLowerCase());
      const contains = geo.find((g) => String(g.name).toLowerCase().includes(city.toLowerCase()));
      const chosen = exact || contains || geo[0];
      geocode = { name: chosen.name, country: chosen.country, state: chosen.state, lat: chosen.lat, lon: chosen.lon };
      coords = { lat: geocode.lat, lon: geocode.lon };
    }

    if (!coords) return res.status(400).json({ error: "Provide city or lat/lon" });

    const { lat, lon } = coords;

    // Build URLs
    const currentUrl = `${API_BASE}/data/2.5/weather?lat=${lat}&lon=${lon}&units=${units}&lang=${lang}&appid=${key}`;
    const forecastUrl = `${API_BASE}/data/2.5/forecast?lat=${lat}&lon=${lon}&units=${units}&lang=${lang}&appid=${key}`;
    const airUrl = `${API_BASE}/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${key}`;

    // Fetch in parallel
    const [current, forecast, air] = await Promise.all([
      json<CurrentWeather>(currentUrl),
      json<Forecast5dResponse>(forecastUrl),
      json<AirQualityResponse>(airUrl),
    ]);

    // Helper converters
    const toF = (c: number) => (c * 9) / 5 + 32;
    const toK = (c: number) => c + 273.15;

    // Try to fetch alerts via One Call (may be empty depending on plan/region)
    let alerts: WeatherAlert[] = [];
    try {
      const oneCallUrl = `${API_BASE}/data/3.0/onecall?lat=${lat}&lon=${lon}&units=${units}&lang=${lang}&exclude=minutely&appid=${key}`;
      const oc = await json<any>(oneCallUrl);
      if (Array.isArray(oc.alerts)) {
        alerts = oc.alerts.map((a: any) => ({
          sender_name: a.sender_name,
          event: a.event,
          start: a.start,
          end: a.end,
          description: a.description,
        }));
      }
    } catch {
      // Silently ignore OneCall failures; not critical
    }

    const payload: CombinedWeatherResponse = {
      geocode,
      current,
      forecast,
      air,
      alerts,
    };

    res.json(payload);
  } catch (e: any) {
    // If API key is invalid, return a demo payload so frontend remains usable
    if (e?.status === 401) {
      console.error('OpenWeather 401 during combined request:', e.message || e);
      const now = Math.floor(Date.now() / 1000);
      const reqUnits = String(req.query.units || 'metric');
      const reqLang = String(req.query.lang || 'en');
      const baseTemps = {
        current: 22,
        min: 20,
        max: 24,
      };
      const convertTempFor = (v: number) => {
        if (reqUnits === 'imperial') return Math.round((v * 9) / 5 + 32);
        if (reqUnits === 'standard') return Math.round(v + 273.15);
        return Math.round(v);
      };
      const windFor = (v: number) => {
        // base is m/s; convert to mph for imperial
        if (reqUnits === 'imperial') return Math.round(v * 2.237 * 10) / 10;
        return Math.round(v * 10) / 10;
      };
      const translations: Record<string, Record<string, string>> = {
        'clear sky': { es: 'cielo despejado', fr: 'ciel dégagé', de: 'klarer Himmel', hi: 'साफ़ आकाश', ta: 'தெளிந்த வானம்' },
      };
      const descBase = 'clear sky';
      const localizedDesc = (translations[descBase] && translations[descBase][reqLang]) || descBase;

      const demo: CombinedWeatherResponse = {
        geocode: { name: 'Demo City', country: 'XX', lat: 0, lon: 0 },
        current: {
          dt: now,
          timezone: 0,
          name: 'Demo City',
          coord: { lat: 0, lon: 0 },
          weather: [{ id: 800, main: 'Clear', description: localizedDesc, icon: reqUnits === 'standard' ? '01n' : '01d' }],
          main: { temp: convertTempFor(baseTemps.current), feels_like: convertTempFor(baseTemps.current), temp_min: convertTempFor(baseTemps.min), temp_max: convertTempFor(baseTemps.max), pressure: 1013, humidity: 45 },
          wind: { speed: windFor(3.2), deg: 120 },
          sys: { country: 'XX', sunrise: now - 3600 * 6, sunset: now + 3600 * 6 },
        },
        forecast: {
          city: { name: 'Demo City', country: 'XX', timezone: 0, sunrise: now - 3600 * 6, sunset: now + 3600 * 6, coord: { lat: 0, lon: 0 } },
          list: Array.from({ length: 8 }).map((_, i) => ({
            dt: now + i * 10800,
            main: { temp: convertTempFor(20 + i), humidity: 50, pressure: 1010 },
            weather: [{ id: 800, main: 'Clear', description: localizedDesc, icon: '01d' }],
            wind: { speed: windFor(2 + i * 0.2), deg: 100 },
            pop: 0,
          })),
        },
        air: { list: [{ dt: now, main: { aqi: 1 }, components: { pm2_5: 3.1, pm10: 5 } }] },
        alerts: [],
      };
      return res.json(demo);
    }

    res.status(e.status || 500).json({ error: String(e.message || e) });
  }
};
