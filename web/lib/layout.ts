// 点が重ならないように、関係図の位置を決める。
import type { View } from "./graph.ts";

export type Positions = Record<string, { x: number; y: number }>;
const SPACING = 90; // 隣り合う点の間隔(名前が入る幅)

// ids を中心 (cx, cy) の弧に並べる。多い場合は輪を増やす。
function arc(ids: string[], cx: number, cy: number, from: number, to: number, first: number, out: Positions) {
  let rest = ids;
  for (let radius = first; rest.length; radius += SPACING) {
    const full = to - from >= 2 * Math.PI - 0.01;
    const capacity = Math.max(1, Math.floor(((to - from) * radius) / SPACING) + (full ? 0 : 1));
    const ring = rest.slice(0, capacity);
    rest = rest.slice(capacity);
    ring.forEach((id, i) => {
      const angle = from + ((to - from) * (full ? i : i + 0.5)) / ring.length;
      out[id] = { x: Math.round(cx + radius * Math.cos(angle)), y: Math.round(cy + radius * Math.sin(angle)) };
    });
  }
}

export function layout(view: View): Positions {
  const out: Positions = {};
  const hubs = view.nodes.filter((n) => n.type === "hub").map((n) => n.id);
  const others = view.nodes.filter((n) => n.type !== "hub");
  const top = -Math.PI / 2;

  if (hubs.length >= 2) {
    // 左右に2つの集まりを置き、両方に属する人は中央の縦一列にする。
    const [left, right] = hubs;
    const linked = (id: string, hub: string) => view.edges.some((e) => e.source === id && e.target === hub);
    const both = others.filter((n) => linked(n.id, left) && linked(n.id, right)).map((n) => n.id);
    const gap = 260;
    out[left] = { x: -gap, y: 0 };
    out[right] = { x: gap, y: 0 };
    both.forEach((id, i) => (out[id] = { x: 0, y: (i - (both.length - 1) / 2) * 55 }));
    const only = (hub: string) => others.map((n) => n.id).filter((id) => !both.includes(id) && linked(id, hub));
    arc(only(left), -gap, 0, Math.PI * 0.4, Math.PI * 1.6, 150, out);
    arc(only(right), gap, 0, -Math.PI * 0.6, Math.PI * 0.6, 150, out);
    return out;
  }

  const middle = hubs[0] ?? view.nodes.find((n) => n.type === "center")!.id;
  out[middle] = { x: 0, y: 0 };
  // 中心の議員と直接つながる点を内側に、別の議員を介する点を外側に置く。
  const direct = new Set(view.edges.flatMap((e) => (e.source === middle ? [e.target] : e.target === middle ? [e.source] : [])));
  const inner = others.map((n) => n.id).filter((id) => id !== middle && direct.has(id));
  const outer = others.map((n) => n.id).filter((id) => id !== middle && !direct.has(id));
  const radius = Math.max(170, Math.min(inner.length, 24) * (SPACING / (2 * Math.PI)));
  arc(inner, 0, 0, top, top + 2 * Math.PI, radius, out);
  const reach = Math.max(radius, ...Object.values(out).map((p) => Math.hypot(p.x, p.y)));
  arc(outer, 0, 0, top + 0.3, top + 0.3 + 2 * Math.PI, reach + 130, out);
  return out;
}
