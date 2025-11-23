import type { CombinedWeatherResponse } from "@shared/api";

export type Units = "metric" | "imperial" | "standard";

export const DEFAULT_LANG = (typeof navigator !== "undefined" && navigator.language?.slice(0, 2)) || "en";

/**
 * Fetch combined weather from our backend. Pass either city or lat/lon.
 */
export async function fetchCombined(params: { city?: string; lat?: number; lon?: number; units?: Units; lang?: string }): Promise<CombinedWeatherResponse> {
  const url = new URL("/api/weather/combined", window.location.origin);
  if (params.city) url.searchParams.set("city", params.city);
  if (params.lat != null) url.searchParams.set("lat", String(params.lat));
  if (params.lon != null) url.searchParams.set("lon", String(params.lon));
  url.searchParams.set("units", params.units || "metric");
  url.searchParams.set("lang", params.lang || DEFAULT_LANG);

  const res = await fetch(url.toString());
  if (!res.ok) {
    let text = `Request failed with ${res.status}`;
    try {
      const j = await res.clone().json();
      if (j && typeof j === "object") text = j.message || j.error || JSON.stringify(j);
    } catch {
      try {
        text = await res.clone().text();
      } catch {}
    }
    throw new Error(text || `Request failed with ${res.status}`);
  }
  return (await res.json()) as CombinedWeatherResponse;
}

export function cToF(c: number) {
  return (c * 9) / 5 + 32;
}

export function fToC(f: number) {
  return ((f - 32) * 5) / 9;
}

export function formatTime(ts: number, tzOffset: number) {
  const d = new Date((ts + tzOffset) * 1000);
  return d.toUTCString().slice(17, 22);
}

export function getThemeByWeather(code: number, isDay: boolean): string {
  if (code >= 200 && code < 300) return "storm";
  if (code >= 300 && code < 600) return "rain";
  if (code >= 600 && code < 700) return "snow";
  if (code >= 700 && code < 800) return "mist";
  if (code === 800) return isDay ? "clear-day" : "clear-night";
  if (code > 800) return isDay ? "clouds-day" : "clouds-night";
  return isDay ? "clear-day" : "clear-night";
}

export function setRootTheme(theme: string) {
  const el = document.documentElement;
  el.setAttribute("data-theme", theme);
}

export function toggleDarkMode(explicit?: boolean) {
  const el = document.documentElement;
  const enabled = explicit ?? !el.classList.contains("dark");
  if (enabled) {
    el.classList.add("dark");
    localStorage.setItem("theme:dark", "1");
  } else {
    el.classList.remove("dark");
    localStorage.removeItem("theme:dark");
  }
}

export function initDarkMode() {
  const saved = localStorage.getItem("theme:dark");
  if (saved) document.documentElement.classList.add("dark");
}

export function saveHistory(city: string) {
  const key = "weather:history";
  const list = JSON.parse(localStorage.getItem(key) || "[]") as string[];
  const next = [city, ...list.filter((c) => c.toLowerCase() !== city.toLowerCase())].slice(0, 8);
  localStorage.setItem(key, JSON.stringify(next));
}

export function getHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem("weather:history") || "[]");
  } catch {
    return [];
  }
}

export function getFavorites(): string[] {
  try {
    return JSON.parse(localStorage.getItem("weather:favorites") || "[]");
  } catch {
    return [];
  }
}

export function toggleFavorite(city: string): string[] {
  const favs = new Set(getFavorites());
  const has = Array.from(favs).some((c) => c.toLowerCase() === city.toLowerCase());
  if (has) {
    for (const c of favs) if (c.toLowerCase() === city.toLowerCase()) favs.delete(c);
  } else {
    favs.add(city);
  }
  const arr = Array.from(favs).slice(0, 16);
  localStorage.setItem("weather:favorites", JSON.stringify(arr));
  return arr;
}

// Simple translation map for common weather descriptions. Used as a client-side fallback
const TRANSLATIONS: Record<string, Record<string, string>> = {
  "clear sky": { es: "cielo despejado", fr: "ciel dégagé", de: "klarer Himmel", hi: "साफ़ आकाश", ta: "தெளிந்த வானம்" },
  "few clouds": { es: "pocas nubes", fr: "quelques nuages", de: "wenige Wolken", hi: "कुछ बादल", ta: "குறைந்த மேகங்கள்" },
  "scattered clouds": { es: "nubes dispersas", fr: "nuages épars", de: "vereinzelte Wolken", hi: "छटे हुए बादल", ta: "பிரிக்��ப்பட்ட மேகங்கள்" },
  "broken clouds": { es: "nubes rotas", fr: "nuages brisés", de: "aufgelockerte Bewölkung", hi: "टूटे हुए बादल", ta: "மருந்து மேகங்கள்" },
  "overcast clouds": { es: "nublado", fr: "couvert", de: "bedeckt", hi: "बादल छाए हुए", ta: "முழு மேகமாய்" },
  "shower rain": { es: "lluvia", fr: "averse", de: "Schauer", hi: "झड़ी", ta: "மழை" },
  "light rain": { es: "lluvia ligera", fr: "pluie légère", de: "leichter Regen", hi: "हल्की बारिश", ta: "ஜன்கிற மழை" },
  "moderate rain": { es: "lluvia moderada", fr: "pluie modérée", de: "mäßiger Regen", hi: "मध्यम वर्षा", ta: "இடைநிலை மழை" },
  "heavy intensity rain": { es: "lluvia intensa", fr: "pluie forte", de: "starker Regen", hi: "भारी वर्षा", ta: "கிறது கனமழை" },
  "thunderstorm": { es: "tormenta", fr: "orage", de: "Gewitter", hi: "तूफ़ान", ta: "மின்னல் மழை" },
  "snow": { es: "nieve", fr: "neige", de: "Schnee", hi: "बर्फ", ta: "பனித்துளிகள்" },
  "mist": { es: "niebla", fr: "brume", de: "Nebel", hi: "कुहासा", ta: "மூஞ்சல்" },
  "haze": { es: "calina", fr: "brume sèche", de: "Dunst", hi: "ह्यूज़", ta: "மண்டலம்" },
};

export function translateDescription(desc: string | undefined, lang: string) {
  if (!desc) return "";
  const key = String(desc).toLowerCase();
  const code = (lang || "en").slice(0, 2);
  if (code === "en") return desc;
  const t = TRANSLATIONS[key];
  if (t && t[code]) return t[code];
  return desc; // fallback to original
}
