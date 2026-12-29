export const tokens = (n: number) =>
  n >= 1e8
    ? (n / 1e8).toFixed(2) + "亿"
    : n >= 1e4
      ? (n / 1e4).toFixed(n >= 1e6 ? 0 : 1) + "万"
      : n.toLocaleString("en-US");
export const usd = (value: number) =>
  "$" +
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
