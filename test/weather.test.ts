import { expect, test } from "bun:test";
import { weather, condition } from "../src/weather";

test("weather distinguishes precipitation, fog and dry wind", () => {
  for (const [code, wind, expected] of [
    [0, 0, "sun"],
    [1, 29, "sun"],
    [2, 10, "cloud"],
    [3, 30, "wind"],
    [45, 41, "fog"],
    [61, 31, "rain"],
    [95, 0, "rain"],
    [85, 31, "snow"],
  ] as const)
    expect(condition(code, wind)).toBe(expected);
  expect(() => condition(999, 0)).toThrow();
  expect(() => condition(1, NaN)).toThrow();
});
test("invalid inputs cannot select a remote URL", async () => {
  for (const value of [
    "91.00,0.00",
    "0.00,181.00",
    "31,121&key=x",
    "https://example.org",
  ])
    await expect(weather("current", value)).rejects.toThrow();
  await expect(weather("search", " ")).rejects.toThrow();
});
test("fixed endpoints, city rounding and failure fallback", async () => {
  const original = globalThis.fetch;
  const urls: URL[] = [];
  try {
    globalThis.fetch = Object.assign(async (input: URL) => {
      urls.push(input);
      return Response.json(
        [
          { results: [{ name: "上海", latitude: 31.222, longitude: 121.458 }] },
          { current: { weather_code: 71, wind_speed_10m: 1 } },
          {},
        ][urls.length - 1],
      );
    }, original) as typeof fetch;
    expect(await weather("search", "上海&x=1")).toEqual([
      { label: "上海", coords: "31.22,121.46" },
    ]);
    expect(urls[0].hostname).toBe("geocoding-api.open-meteo.com");
    expect(urls[0].searchParams.has("x")).toBe(false);
    expect(await weather("current", "31.22,121.46")).toEqual({ kind: "snow" });
    expect(urls[1].hostname).toBe("api.open-meteo.com");
    expect(urls[1].searchParams.get("latitude")).toBe("31.22");
    await expect(weather("current", "31.22,121.46")).rejects.toThrow();
  } finally {
    globalThis.fetch = original;
  }
});
