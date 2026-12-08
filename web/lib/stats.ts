// 集計に使う小さな統計。
export function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

// 割合の95%信頼区間(Wilson)。人数が少ないほど幅が広くなる。
export function wilson(hits: number, n: number): [number, number] {
  const z = 1.96;
  const p = hits / n;
  const center = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (center - margin) / (1 + (z * z) / n)), (center + margin) / (1 + (z * z) / n)];
}
