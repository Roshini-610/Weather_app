/**
 * Shared code between client and server
 * Useful to share types between client and server
 * and/or small pure JS functions that can be used on both client and server
 */

/**
 * Example response type for /api/demo
 */
export interface DemoResponse {
  message: string;
}

/**
 * Weather domain types used by both client and server
 */
export interface Coordinates {
  lat: number;
  lon: number;
}

export interface GeocodeResult extends Coordinates {
  name: string;
  country: string;
  state?: string;
}

export interface CurrentWeather {
  dt: number; // unix seconds
  timezone: number; // seconds offset
  name: string; // city name
  coord: Coordinates;
  weather: { id: number; main: string; description: string; icon: string }[];
  main: {
    temp: number;
    feels_like: number;
    temp_min: number;
    temp_max: number;
    pressure: number;
    humidity: number;
  };
  wind: { speed: number; deg: number };
  sys: { country: string; sunrise: number; sunset: number };
  visibility?: number;
  clouds?: { all: number };
}

export interface ForecastItem {
  dt: number;
  main: { temp: number; humidity: number; pressure: number };
  weather: { id: number; main: string; description: string; icon: string }[];
  wind: { speed: number; deg: number };
  pop?: number; // probability of precipitation 0..1
}

export interface Forecast5dResponse {
  city: { name: string; country: string; timezone: number; sunrise: number; sunset: number; coord: Coordinates };
  list: ForecastItem[];
}

export interface AirQualityResponse {
  list: { dt: number; main: { aqi: 1 | 2 | 3 | 4 | 5 }; components: Record<string, number> }[];
}

export interface WeatherAlert {
  sender_name?: string;
  event: string;
  start: number;
  end: number;
  description?: string;
}

export interface CombinedWeatherResponse {
  geocode: GeocodeResult | null;
  current: CurrentWeather | null;
  forecast: Forecast5dResponse | null;
  air: AirQualityResponse | null;
  alerts: WeatherAlert[];
}
