import assert from "node:assert/strict";
import { test } from "node:test";
import { cabinet } from "../../scripts/cabinet-parse.ts";

const item = (title: string, name: string, kana: string, extra = "") =>
  `<li class="list-profile__item${extra}"><div class="list-profile__title">${title}</div>
   <p class="list-profile__name"> ${name} <span class="list-profile__name--ruby">（${kana}）</span> </p>
   <p class="label label--default"> 衆議院 </p></li>`;

test("役職と氏名を取り出し、退任した人は期間を分ける", () => {
  const html = "<p>令和８年９月１７日発足　令和８年１１月２日現在</p>" +
    item("総務大臣<br />地域未来戦略担当", "藤井 比早之", "ふじい ひさゆき") +
    item("農林水産大臣<br />令和８年９月１７日～令和８年１０月１５日", '<img alt="やな かずお">', "やな かずお", " list-profile__item--retired");
  assert.deepEqual(cabinet(html), {
    asOf: "令和8年11月2日",
    offices: [
      { title: "総務大臣、地域未来戦略担当", name: "藤井 比早之", kana: "ふじい ひさゆき", house: "衆議院", period: null },
      { title: "農林水産大臣", name: "", kana: "やな かずお", house: "衆議院", period: "令和８年９月１７日～令和８年１０月１５日" },
    ],
  });
});
