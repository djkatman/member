import assert from "node:assert/strict";
import { test } from "node:test";
import { partyView, regionView, type Person } from "./graph.ts";
import { layout } from "./layout.ts";

const people: Person[] = Array.from({ length: 50 }, (_, i) => ({
  qid: `P${i}`, name: `P${i}`, party: "党", relatives: [],
  district: i % 2 ? "福岡1" : "東京1", birthplace: i % 3 ? "福岡県" : "東京都",
}));

test("どの点にも位置があり、重ならない", () => {
  for (const view of [partyView(people[1], people), regionView(people[1], people)]) {
    const points = view.nodes.map((n) => layout(view)[n.id]);
    assert.ok(points.every(Boolean));
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        assert.ok(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) >= 40, `${view.key} ${i}-${j}`);
      }
    }
  }
});
