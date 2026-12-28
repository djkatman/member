"use client";
import Link from "next/link";
import { useState } from "react";

const ITEMS = [
  ["/members/", "議員一覧"], ["/areas/", "都道府県"], ["/parties/", "政党"], ["/hereditary/", "世襲の集計"],
  ["/former/", "退任"], ["/about/", "このサイトについて"], ["/contact/", "お問い合わせ"],
];

// 狭い画面では、ボタンで開閉するメニューにする。リンクは常に HTML に含める。
export default function Nav() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="hamburger" aria-expanded={open} aria-controls="menu" aria-label="メニュー" onClick={() => setOpen(!open)}>
        <span /><span /><span />
      </button>
      <nav id="menu" className={open ? "open" : undefined}>
        {ITEMS.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)}>{label}</Link>)}
      </nav>
    </>
  );
}
