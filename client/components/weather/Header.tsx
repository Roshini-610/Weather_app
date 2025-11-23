import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { getFavorites, getHistory, saveHistory, toggleFavorite } from "@/lib/weather";
import { cn } from "@/lib/utils";

export interface HeaderProps {
  onSearch: (q: { city?: string; useGeo?: boolean; lat?: number; lon?: number }) => void;
  city?: string;
  units: "metric" | "imperial" | "standard";
  onUnitsChange: (u: "metric" | "imperial" | "standard") => void;
  lang: string;
  onLangChange: (lang: string) => void;
  isFavorite?: boolean;
  onToggleDark: () => void;
}

const LANGS = [
  { code: "en", label: "EN" },
  { code: "es", label: "ES" },
  { code: "fr", label: "FR" },
  { code: "de", label: "DE" },
  { code: "hi", label: "HI" },
  { code: "ta", label: "TA" },
];

export default function WeatherHeader(props: HeaderProps) {
  const [query, setQuery] = useState(props.city || "");
  const [history, setHistory] = useState<string[]>(getHistory());
  const [favorites, setFavorites] = useState<string[]>(getFavorites());
  const [suggestions, setSuggestions] = useState<{ name: string; country?: string; lat: number; lon: number }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => setQuery(props.city || ""), [props.city]);

  const favSet = useMemo(() => new Set(favorites.map((c) => c.toLowerCase())), [favorites]);

  // Debounced suggestions
  useEffect(() => {
    if (!query || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/weather/search?query=${encodeURIComponent(query)}&limit=5`);
        if (res.ok) {
          const j = await res.json();
          setSuggestions(j.map((s: any) => ({ name: s.name, country: s.country, lat: s.lat, lon: s.lon })));
          setShowSuggestions(true);
        } else {
          setSuggestions([]);
          setShowSuggestions(false);
        }
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  function search() {
    const city = query.trim();
    if (!city) return;
    saveHistory(city);
    setHistory(getHistory());
    setShowSuggestions(false);
    props.onSearch({ city });
  }

  function doGeo() {
    props.onSearch({ useGeo: true });
  }

  function clickHistory(city: string) {
    setQuery(city);
    props.onSearch({ city });
  }

  function toggleFav(city: string) {
    setFavorites(toggleFavorite(city));
  }

  return (
    <header className="sticky top-0 z-40 backdrop-blur supports-[backdrop-filter]:bg-background/60 bg-background/80 border-b border-border">
      <div className="container mx-auto px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <div className="h-9 w-9 rounded-md bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white font-extrabold shadow">
            WX
          </div>
          <h1 className="text-lg sm:text-xl font-semibold">SkyCast</h1>
        </div>
        <div className="flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <input
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shadow-sm"
              placeholder="Search city..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search()}
              aria-label="Search city"
              onFocus={() => query.length >= 2 && setShowSuggestions(true)}
            />
            {showSuggestions && suggestions.length > 0 && (
              <ul className="absolute z-50 left-0 right-0 mt-1 bg-card border rounded-md overflow-hidden max-h-60 overflow-auto">
                {suggestions.map((s, idx) => (
                  <li
                    key={`${s.name}-${s.lat}-${s.lon}-${idx}`}
                    className="px-3 py-2 hover:bg-muted/60 cursor-pointer text-sm"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setQuery(`${s.name}${s.country ? ', ' + s.country : ''}`);
                      setShowSuggestions(false);
                      saveHistory(s.name);
                      setHistory(getHistory());
                      props.onSearch({ lat: s.lat, lon: s.lon });
                    }}
                  >
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-muted-foreground">{s.country}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Button onClick={search} aria-label="Search">Search</Button>
          <Button variant="secondary" onClick={doGeo} title="Use current location" aria-label="Use current location">Use GPS</Button>
          <Button variant="ghost" onClick={props.onToggleDark} aria-label="Toggle dark mode">Dark</Button>
          <select
            className="h-10 rounded-md border border-input bg-background px-2 text-sm"
            value={props.units}
            onChange={(e) => props.onUnitsChange(e.target.value as any)}
            aria-label="Units"
          >
            <option value="metric">°C</option>
            <option value="imperial">°F</option>
            <option value="standard">K</option>
          </select>
          <select
            className="h-10 rounded-md border border-input bg-background px-2 text-sm"
            value={props.lang}
            onChange={(e) => props.onLangChange(e.target.value)}
            aria-label="Language"
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="container mx-auto px-4 pb-3 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {history.map((c) => (
            <button key={c} onClick={() => clickHistory(c)} className="px-3 py-1 rounded-full text-sm bg-muted hover:bg-muted/80">
              {c}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {favorites.map((c) => (
            <button
              key={c}
              onClick={() => clickHistory(c)}
              className={cn(
                "px-3 py-1 rounded-full text-sm border",
                favSet.has(c.toLowerCase()) ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border",
              )}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleFav(c);
              }}
              title="Right-click to remove from favorites"
            >
              ★ {c}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
