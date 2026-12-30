// Only user-entered place names and rounded city coordinates cross this boundary.
export function condition(code: number, wind: number) {
  if (!Number.isInteger(code) || !Number.isFinite(wind) || wind < 0)
    throw Error("天气数据异常");
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (
    [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(
      code,
    )
  )
    return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code < 0 || code > 3) throw Error("未知天气");
  return wind >= 30 ? "wind" : code >= 2 ? "cloud" : "sun";
}
function point(lat: number, lon: number) {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    throw Error("城市坐标异常");
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}
async function request(url: URL) {
  const result = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    redirect: "error",
    credentials: "omit",
  });
  if (!result.ok) throw Error("天气服务暂不可用");
  return result.json();
}
export async function weather(action: string, value: string) {
  if (action === "search") {
    const name = value.trim();
    if (name.length < 2 || name.length > 64) throw Error("请输入城市名");
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({
      name,
      count: "5",
      language: "zh",
    }).toString();
    const data = (await request(url)) as {
      results?: Array<{
        name: string;
        country?: string;
        admin1?: string;
        admin2?: string;
        latitude: number;
        longitude: number;
      }>;
    };
    return (data.results ?? []).map((c) => ({
      label: [
        ...new Set([c.name, c.admin2, c.admin1, c.country].filter(Boolean)),
      ].join(" · "),
      coords: point(c.latitude, c.longitude),
    }));
  }
  if (action !== "current" || !/^-?\d+\.\d{2},-?\d+\.\d{2}$/.test(value))
    throw Error("无效城市");
  const [lat, lon] = value.split(",").map(Number);
  const [latitude, longitude] = point(lat, lon).split(",");
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude,
    longitude,
    current: "weather_code,wind_speed_10m",
    wind_speed_unit: "kmh",
  }).toString();
  const { current } = (await request(url)) as {
    current: { weather_code: number; wind_speed_10m: number };
  };
  return { kind: condition(current.weather_code, current.wind_speed_10m) };
}
