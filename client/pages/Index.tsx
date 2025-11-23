import { useEffect, useMemo, useState } from "react";
import WeatherHeader from "@/components/weather/Header";
import { Button } from "@/components/ui/button";
import type { CombinedWeatherResponse, ForecastItem } from "@shared/api";
import {
  DEFAULT_LANG,
  fetchCombined,
  getThemeByWeather,
  initDarkMode,
  saveHistory,
  setRootTheme,
  toggleDarkMode,
  translateDescription,
  Units,
} from "@/lib/weather";
import { toast } from "sonner";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Area, AreaChart, CartesianGrid, BarChart, Bar } from "recharts";

export default function Index() {
  const [units, setUnits] = useState<Units>(() => (localStorage.getItem("weather:units") as Units) || "metric");
  const [lang, setLang] = useState<string>(() => localStorage.getItem("weather:lang") || DEFAULT_LANG);
  const [city, setCity] = useState<string>(() => localStorage.getItem("weather:lastCity") || "San Francisco");
  const [data, setData] = useState<CombinedWeatherResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initDarkMode();
  }, []);

  useEffect(() => {
    localStorage.setItem("weather:units", units);
  }, [units]);

  useEffect(() => {
    localStorage.setItem("weather:lang", lang);
  }, [lang]);

  useEffect(() => {
    if (city) localStorage.setItem("weather:lastCity", city);
  }, [city]);

  // Refetch when units or language changes to apply conversions / translations
  useEffect(() => {
    if (!data) return;
    // If we have coordinates, prefer to fetch by coords to avoid geocoding ambiguity
    const lat = data.current?.coord?.lat;
    const lon = data.current?.coord?.lon;
    if (lat != null && lon != null) {
      fetchCombined({ lat, lon, units, lang })
        .then((res) => setData(res))
        .catch((e) => console.warn('Refetch failed', e));
    } else if (city) {
      loadByCity(city).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [units, lang]);

  useEffect(() => {
    if (!data?.current) return;
    const code = data.current.weather?.[0]?.id || 800;
    const isDay = Date.now() / 1000 > data.current.sys.sunrise && Date.now() / 1000 < data.current.sys.sunset;
    const theme = getThemeByWeather(code, isDay);
    setRootTheme(theme);
  }, [data]);

  async function loadByCity(targetCity?: string) {
    try {
      const c = (targetCity ?? city).trim();
      if (!c) throw new Error("Please enter a city");
      setLoading(true);
      setError(null);
      const res = await fetchCombined({ city: c, units, lang });
      setData(res);
      setCity(res.current?.name || c);
      saveHistory(res.current?.name || c);
    } catch (e: any) {
      const msg = String(e?.message || e || "Failed to load weather");
      if (/invalid openweather|invalid openweather api key|invalid api key|401/i.test(msg)) {
        const friendly =
          "OpenWeather rejected the API key (401). Please verify your OPENWEATHER_API_KEY: generate or paste a valid key in project settings, and ensure there are no IP restrictions.";
        setError(friendly);
        toast.error(friendly);
      } else {
        setError(msg);
        toast.error(msg || "Failed to load weather");
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadByGeo() {
  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        maximumAge: 0,      // ❗ Forces fresh GPS location (fixes Alattur issue)
        timeout: 10000
      });
    });

    const lat = position.coords.latitude;
    const lon = position.coords.longitude;

    console.log("Your location:", lat, lon);

    // Fetch weather with these coordinates
    await loadWeatherByCoordinates(lat, lon);

  } catch (error) {
    console.error("Geolocation error:", error);
    // You can show toast/snackbar here if needed
  }
}

  useEffect(() => {
    // Initial load
    loadByCity(city).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived datasets
  const hourly = useMemo(() => {
    const list: ForecastItem[] = data?.forecast?.list || [];
    return list.slice(0, 8); // next 24 hours at 3h intervals
  }, [data]);

  const daily = useMemo(() => {
    const list: ForecastItem[] = data?.forecast?.list || [];
    // Group by date
    const byDay: Record<string, ForecastItem[]> = {};
    list.forEach((i) => {
      const d = new Date((i.dt + (data?.forecast?.city.timezone || 0)) * 1000);
      const key = d.toISOString().slice(0, 10);
      (byDay[key] ||= []).push(i);
    });
    return Object.entries(byDay)
      .slice(0, 5)
      .map(([date, items]) => {
        const temps = items.map((i) => i.main.temp);
        const humid = items.map((i) => i.main.humidity);
        const wind = items.map((i) => i.wind.speed);
        const pop = items.map((i) => i.pop || 0);
        const icon = items[Math.floor(items.length / 2)].weather[0].icon;
        const desc = items[Math.floor(items.length / 2)].weather[0].description;
        return {
          date,
          min: Math.min(...temps),
          max: Math.max(...temps),
          humidity: Math.round(humid.reduce((a, b) => a + b, 0) / humid.length),
          wind: Math.round((wind.reduce((a, b) => a + b, 0) / wind.length) * 10) / 10,
          pop: Math.round((pop.reduce((a, b) => a + b, 0) / pop.length) * 100),
          icon,
          desc,
        };
      });
  }, [data]);

  const sunriseCountdown = useCountdown(data?.current?.sys.sunrise || 0, data?.current?.timezone || 0);
  const sunsetCountdown = useCountdown(data?.current?.sys.sunset || 0, data?.current?.timezone || 0);

  function onSearch(q: { city?: string; useGeo?: boolean; lat?: number; lon?: number }) {
    if (q.useGeo) return loadByGeo();
    if (q.lat != null && q.lon != null) {
      // fetch by coordinates
      (async () => {
        try {
          setLoading(true);
          setError(null);
          const res = await fetchCombined({ lat: q.lat, lon: q.lon, units, lang });
          setData(res);
          setCity(res.current?.name || city);
          saveHistory(res.current?.name || city);
        } catch (e: any) {
          const msg = String(e?.message || e || "Failed to load weather");
          if (/invalid openweather|invalid openweather api key|invalid api key|401/i.test(msg)) {
            const friendly =
              "OpenWeather rejected the API key (401). Please verify your OPENWEATHER_API_KEY: generate or paste a valid key in project settings, and ensure there are no IP restrictions.";
            setError(friendly);
            toast.error(friendly);
          } else {
            setError(msg);
            toast.error(msg || "Failed to load weather");
          }
        } finally {
          setLoading(false);
        }
      })();
      return;
    }
    if (q.city) return loadByCity(q.city);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[radial-gradient(1200px_600px_at_50%_-200px,theme(colors.blue.300/20),transparent)] dark:bg-[radial-gradient(1200px_600px_at_50%_-200px,theme(colors.indigo.700/25),transparent)]">
      <WeatherHeader
        onSearch={onSearch}
        city={city}
        units={units}
        onUnitsChange={setUnits}
        lang={lang}
        onLangChange={setLang}
        onToggleDark={() => toggleDarkMode()}
      />

      <main className="container mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Current weather card */}
        <section className="lg:col-span-2 rounded-xl border bg-card text-card-foreground shadow-sm p-5 relative overflow-hidden">
          <div className="absolute -right-16 -top-20 w-72 h-72 rounded-full bg-gradient-to-br from-blue-400/30 to-cyan-400/20 blur-3xl" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold flex items-center gap-2">
                {data?.current?.name || city}
                {data?.current?.sys.country && <span className="text-muted-foreground text-base">{data.current.sys.country}</span>}
              </h2>
              <p className="text-muted-foreground capitalize">{translateDescription(data?.current?.weather?.[0]?.description || "", lang)}</p>
            </div>
            <div className="flex items-center gap-3">
              {data?.current?.weather?.[0]?.icon && (
                <img
                  alt={data.current.weather[0].description}
                  className="h-12 w-12 animate-float"
                  src={`https://openweathermap.org/img/wn/${data.current.weather[0].icon}@2x.png`}
                />
              )}
              <div className="text-5xl font-bold">
                {data?.current ? Math.round(data.current.main.temp) : "--"}°{units === "metric" ? "C" : units === "imperial" ? "F" : "K"}
              </div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
            <Info label="Humidity" value={`${data?.current?.main.humidity ?? "--"}%`} />
            <Info label="Wind" value={`${data?.current?.wind.speed ?? "--"} ${units === "imperial" ? "mph" : "m/s"}`} />
            <Info label="Sunrise" value={formatClock(data?.current?.sys.sunrise || 0, data?.current?.timezone || 0)} hint={`in ${sunriseCountdown}`} />
            <Info label="Sunset" value={formatClock(data?.current?.sys.sunset || 0, data?.current?.timezone || 0)} hint={`in ${sunsetCountdown}`} />
          </div>
          {data?.alerts?.length ? (
            <div className="mt-6 p-4 rounded-lg border border-amber-400/50 bg-amber-100/40 dark:bg-amber-900/20">
              <div className="font-medium">Weather alerts</div>
              <ul className="list-disc pl-5 text-sm mt-2 space-y-1">
                {data.alerts.map((a, i) => (
                  <li key={i}>
                    <span className="font-semibold">{a.event}</span> — {a.description?.slice(0, 180) || "Alert"}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {/* AQI */}
        <section className="rounded-xl border bg-card text-card-foreground shadow-sm p-5">
          <h3 className="font-semibold mb-2">Air Quality Index</h3>
          <AQI value={data?.air?.list?.[0]?.main?.aqi ?? 0} />
          <p className="text-xs text-muted-foreground mt-2">1 = Good, 5 = Very Poor</p>
        </section>

        {/* Hourly forecast */}
        <section className="rounded-xl border bg-card text-card-foreground shadow-sm p-5 lg:col-span-2">
          <h3 className="font-semibold mb-3">Next 24 hours</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {hourly.map((h) => (
              <div key={h.dt} className="rounded-lg border p-3 bg-background text-center">
                <div className="text-xs text-muted-foreground">{hourLabel(h.dt, data?.forecast?.city.timezone || 0)}</div>
                <img alt={h.weather[0].description} className="mx-auto h-10 w-10" src={`https://openweathermap.org/img/wn/${h.weather[0].icon}@2x.png`} />
                <div className="text-lg font-semibold">{Math.round(h.main.temp)}°{units === 'metric' ? 'C' : units === 'imperial' ? 'F' : 'K'}</div>
                <div className="text-xs capitalize text-muted-foreground">{translateDescription(h.weather[0].description, lang)}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Daily forecast */}
        <section className="rounded-xl border bg-card text-card-foreground shadow-sm p-5">
          <h3 className="font-semibold mb-3">5-day forecast</h3>
          <div className="space-y-2">
            {daily.map((d) => (
              <div key={d.date} className="flex items-center justify-between gap-3 rounded-lg border p-3 bg-background">
                <div className="w-28 flex items-center gap-2 text-sm text-muted-foreground">
                  <img alt={d.desc} className="h-8 w-8" src={`https://openweathermap.org/img/wn/${d.icon}.png`} />
                  {new Date(d.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </div>
                <div className="flex-1">
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-blue-500 to-emerald-500" style={{ width: `${Math.min(100, (d.max - d.min) * 5)}%` }} />
                  </div>
                </div>
                <div className="w-44 text-right text-sm">
                  <div className="text-xs text-muted-foreground">{translateDescription(d.desc, lang)}</div>
                  <span className="font-semibold mr-2">{Math.round(d.max)}°{units === 'metric' ? 'C' : units === 'imperial' ? 'F' : 'K'}</span>
                  <span className="text-muted-foreground">{Math.round(d.min)}°{units === 'metric' ? 'C' : units === 'imperial' ? 'F' : 'K'}</span>
                  <span className="ml-3 text-muted-foreground">💧 {d.pop}%</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Charts */}
        <section className="rounded-xl border bg-card text-card-foreground shadow-sm p-5 lg:col-span-3">
          <h3 className="font-semibold mb-4">Trends</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={hourly.map((h) => ({ x: hourLabel(h.dt, data?.forecast?.city.timezone || 0), t: Math.round(h.main.temp) }))}>
                  <defs>
                    <linearGradient id="gtemp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis dataKey="x" />
                  <YAxis />
                  <Tooltip />
                  <Area type="monotone" dataKey="t" stroke="#3b82f6" fill="url(#gtemp)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily.map((d) => ({ x: new Date(d.date).toLocaleDateString(undefined, { weekday: "short" }), w: d.wind }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                  <XAxis dataKey="x" />
                  <YAxis />
                  <Tooltip formatter={(value: any) => `${value} ${units === 'imperial' ? 'mph' : 'm/s'}`} />
                  <Bar dataKey="w" fill="#f97316" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </main>

      {loading && (
        <div className="fixed inset-0 bg-black/10 dark:bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="px-4 py-2 rounded-md bg-background border shadow">Loading...</div>
        </div>
      )}

      {error && (
        <div className="container mx-auto px-4 pb-6 text-red-600">{error}</div>
      )}

      <footer className="border-t border-border mt-auto">
        <div className="container mx-auto px-4 py-6 text-xs text-muted-foreground flex items-center justify-between">
          <div>Data by OpenWeather · Built by SkyCast</div>
          <div>
            <Button variant="ghost" size="sm" onClick={() => loadByCity(city)}>Refresh</Button>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Info(props: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="text-xs text-muted-foreground">{props.label}</div>
      <div className="text-lg font-semibold">{props.value}</div>
      {props.hint ? <div className="text-xs text-muted-foreground">{props.hint}</div> : null}
    </div>
  );
}

function hourLabel(ts: number, tz: number) {
  const d = new Date((ts + tz) * 1000);
  return d.toUTCString().slice(17, 22);
}

function formatClock(ts: number, tz: number) {
  if (!ts) return "--:--";
  const d = new Date((ts + tz) * 1000);
  return d.toUTCString().slice(17, 22);
}

function useCountdown(target: number, tz: number) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  const diff = target ? target - (now - tz) : 0;
  if (diff <= 0) return "--";
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  return `${h}h ${m}m`;
}

function AQI({ value }: { value: number }) {
  const labels = ["--", "Good", "Fair", "Moderate", "Poor", "Very Poor"];
  const colors = ["bg-muted", "bg-emerald-500", "bg-lime-500", "bg-yellow-400", "bg-orange-500", "bg-red-500"];
  const v = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className={"h-3 w-3 rounded-full " + colors[v]} />
        <div className="text-sm font-medium">{labels[v]}</div>
      </div>
      <div className="mt-3 h-2 bg-muted rounded-full overflow-hidden">
        <div className={"h-full " + colors[v]} style={{ width: `${(v / 5) * 100}%` }} />
      </div>
    </div>
  );
}
