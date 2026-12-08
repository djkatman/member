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
  const router = useRouter();
  const view = views.find((v) => v.key === key)!;

  useEffect(() => {
    let graph: Core | undefined;
    let cancelled = false;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const draw = async () => {
      const { default: cytoscape } = await import("cytoscape");
      if (cancelled || !box.current || !view.edges.length) return;
      graph?.destroy();
      const dark = media.matches;
      const ink = dark ? "#ffffff" : "#0b0b0b";
      const muted = dark ? "#8a8983" : "#898781";
      const surface = dark ? "#1a1a19" : "#fcfcfb";
      const accent = dark ? "#3987e5" : "#2a78d6";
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
        maxZoom: 1.5,
        userZoomingEnabled: false,
      });
      graph.on("tap", "node[?href]", (event) => router.push(event.target.data("href")));
    };
    draw();
    media.addEventListener("change", draw);
    return () => { cancelled = true; media.removeEventListener("change", draw); graph?.destroy(); };
  }, [view, router]);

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
          <div className="graph" ref={box} role="img" aria-label={`${view.title}の関係図。内容は下の一覧にあります。`} />
          <p className="note">● 現職の国会議員(押すとそのページへ) ▢ その他の政治家 ◆ 政党・地域。図はドラッグで動かせます。</p>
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
