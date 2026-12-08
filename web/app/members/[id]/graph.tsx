"use client";
import type { Core } from "cytoscape";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { View } from "../../../lib/graph.ts";
import { layout } from "../../../lib/layout.ts";

export default function Graph({ views }: { views: View[] }) {
  const [key, setKey] = useState<View["key"]>("family");
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<Core | undefined>(undefined);
  const router = useRouter();
  const view = views.find((v) => v.key === key)!;

  useEffect(() => {
    let graph: Core | undefined;
    let cancelled = false;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    // そのままのホイールはページのスクロールに使う。⌘ / Ctrl を押すか、ピンチ操作で拡大・縮小する。
    const frame = box.current?.parentElement;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    };
    frame?.addEventListener("wheel", wheel, { capture: true });
    const draw = async () => {
      const { default: cytoscape } = await import("cytoscape");
      if (cancelled || !box.current || !view.edges.length) return;
      graph?.destroy();
      const dark = media.matches;
      // globals.css の色に合わせる。
      const ink = dark ? "#eceef4" : "#171a23";
      const muted = dark ? "#7d8496" : "#9298a8";
      const surface = dark ? "#181b22" : "#ffffff";
      const accent = dark ? "#93a5ff" : "#3b53c4";
      const positions = layout(view);
      graph = cytoscape({
        container: box.current,
        elements: [
          ...view.nodes.map((n) => ({ data: { id: n.id, label: n.label, type: n.type, href: n.href } })),
          ...view.edges.map((e, i) => ({ data: { id: `edge-${i}`, ...e }, classes: [e.label && "kin", e.unverified && "unverified"].filter(Boolean).join(" ") })),
        ],
        style: [
          { selector: "node", style: { label: "data(label)", color: ink, "font-size": 12, "text-valign": "bottom", "text-margin-y": 4,
            "text-wrap": "wrap", "text-background-color": surface, "text-background-opacity": 0.9, "background-color": accent, width: 18, height: 18 } },
          { selector: "node[type = 'center']", style: { width: 30, height: 30, "border-width": 3, "border-color": ink, "font-weight": "bold" } },
          { selector: "node[type = 'other']", style: { shape: "round-rectangle", "background-color": surface, "border-width": 2, "border-color": muted } },
          { selector: "node[type = 'hub']", style: { shape: "diamond", "background-color": muted, width: 26, height: 26 } },
          { selector: "edge", style: { width: 1.5, "line-color": muted, "curve-style": "bezier" } },
          { selector: "edge.kin", style: { label: "data(label)", color: ink, "font-size": 10, "text-background-color": surface,
            "text-background-opacity": 1, "text-background-padding": "2px", "target-arrow-shape": "triangle", "target-arrow-color": muted } },
          { selector: "edge.unverified", style: { "line-style": "dashed" } },
        ],
        layout: { name: "preset", positions, padding: 40 },
        maxZoom: 1.5, // 開いたときに拡大しすぎないようにする
      });
      graph.minZoom(0.2);
      graph.maxZoom(4);
      chart.current = graph;
      graph.on("tap", "node[?href]", (event) => router.push(event.target.data("href")));
    };
    draw();
    media.addEventListener("change", draw);
    return () => {
      cancelled = true;
      frame?.removeEventListener("wheel", wheel, { capture: true });
      media.removeEventListener("change", draw);
      graph?.destroy();
      chart.current = undefined;
    };
  }, [view, router]);

  // 図の中心を基準に拡大・縮小する。
  const zoom = (factor: number) => {
    const graph = chart.current;
    graph?.zoom({ level: graph.zoom() * factor, renderedPosition: { x: graph.width() / 2, y: graph.height() / 2 } });
  };

  const listed = view.nodes.filter((n) => n.type === "member" || n.type === "other");
  const relation = (id: string) =>
    view.edges.filter((e) => e.label && (e.source === id || e.target === id)).map((e) => {
      const name = (x: string) => view.nodes.find((n) => n.id === x)!.label;
      return `${name(e.source)}の${e.label}: ${name(e.target)}`;
    });

  return (
    <>
      <div className="tabs" role="group" aria-label="関係図の種類">
        {views.map((v) => (
          <button key={v.key} type="button" aria-pressed={v.key === key} onClick={() => setKey(v.key)}>{v.title}</button>
        ))}
      </div>
      {view.notes.map((n) => <p className="note" key={n}>{n}</p>)}
      {view.edges.length > 0 && (
        <>
          <div className="graph-frame">
            <div className="graph" ref={box} role="img" aria-label={`${view.title}の関係図。内容は下の一覧にあります。`} />
            <div className="zoom" role="group" aria-label="関係図の表示">
              <button type="button" aria-label="拡大" onClick={() => zoom(1.3)}>+</button>
              <button type="button" aria-label="縮小" onClick={() => zoom(1 / 1.3)}>−</button>
              <button type="button" onClick={() => chart.current?.fit(undefined, 40)}>全体</button>
            </div>
          </div>
          <p className="note">● 現職の国会議員(押すとそのページへ) ▢ その他の政治家 ◆ 政党・地域。図はドラッグで移動、ボタンやピンチ、⌘(Ctrl)+ホイールで拡大・縮小できます。</p>
          <details>
            <summary>図の内容を一覧で見る({listed.length}人)</summary>
            <ul>
              {listed.map((n) => (
                <li key={n.id}>
                  {n.href ? <Link href={n.href} prefetch={false}>{n.label}</Link> : n.label}
                  {relation(n.id).length > 0 && ` — ${relation(n.id).join("、")}`}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </>
  );
}
