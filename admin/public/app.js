// 値はすべて textContent で表示する(HTML として解釈させない)。
const FIELDS = { birth_date: "生年月日", birthplace: "出生地", party: "政党", relative: "親族", link: "公式サイト・SNS", photo: "顔写真" };
const ACTIONS = { set: "直す", add: "追加する", hide: "非表示にする" };
const ALLOWED = { birth_date: ["set"], birthplace: ["set"], party: ["set"], relative: ["add", "hide"], link: ["add", "hide"], photo: ["hide"] };
const KINDS = ["父", "母", "祖父", "祖母", "伯父", "叔父", "兄", "弟", "姉", "妹", "配偶者", "義父", "公式サイト", "X", "Instagram", "Facebook", "YouTube"];

const $ = (id) => document.getElementById(id);
const form = $("form");
let members = [];
let corrections = [];
let editing = null;

const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const option = (value, text) => Object.assign(element("option", text), { value });
const row = (cells) => {
  const tr = document.createElement("tr");
  for (const cell of cells) {
    const td = document.createElement("td");
    td.append(cell);
    tr.append(td);
  }
  return tr;
};
const button = (text, onClick) => Object.assign(element("button", text), { type: "button", onclick: onClick });
const selected = () => members.find((m) => m.qid === $("member").value);

async function api(method, path, body) {
  const response = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const result = await response.json().catch(() => ({ error: "ログインし直してください(ページを再読み込み)" }));
  if (!response.ok) throw new Error(result.error);
  return result;
}

function actions() {
  form.action_.replaceChildren(...ALLOWED[form.field.value].map((a) => option(a, ACTIONS[a])));
}

function reset() {
  editing = null;
  form.reset();
  actions();
  $("heading").textContent = "訂正を追加";
}

function fill(values) {
  form.field.value = values.field;
  actions();
  form.action_.value = values.action;
  form.value.value = values.value ?? "";
  form.kind.value = values.kind ?? "";
  form.diet.checked = Boolean(values.diet);
  form.url.value = values.url ?? "";
  form.note.value = values.note ?? "";
  form.scrollIntoView();
}

function show() {
  const m = selected();
  $("current").replaceChildren(...(m?.values ?? []).map((v) =>
    row([FIELDS[v.field], [v.kind, v.value].filter(Boolean).join(": "), button(v.field === "photo" || v.field === "relative" || v.field === "link" ? "非表示にする" : "直す", () => {
      reset();
      fill({ ...v, action: ALLOWED[v.field].includes("hide") ? "hide" : "set", url: "" });
    })])));
  $("list").replaceChildren(...corrections.filter((c) => c.qid === m?.qid).map((c) => {
    const controls = document.createElement("span");
    if (!c.revoked_at) {
      controls.append(
        button("編集", () => { reset(); editing = c.id; $("heading").textContent = `訂正 ${c.id} を編集`; fill(c); }),
        button("取り消す", () => run(() => api("DELETE", `/api/corrections/${c.id}`))),
      );
    }
    const tr = row([FIELDS[c.field], ACTIONS[c.action], [c.kind, c.value].filter(Boolean).join(": "), c.url, `${c.created_at} ${c.created_by}`, controls]);
    if (c.revoked_at) tr.className = "revoked";
    return tr;
  }));
}

async function run(task) {
  $("message").textContent = "";
  try {
    await task();
    corrections = await api("GET", "/api/corrections");
    show();
    return true;
  } catch (e) {
    $("message").textContent = e.message;
    return false;
  }
}

function search() {
  const q = $("search").value.trim();
  $("member").replaceChildren(...members.filter((m) => m.name.includes(q) || m.kana.includes(q)).map((m) => option(m.qid, `${m.name}(${m.house}・${m.district})`)));
  show();
}

// form.action は送信先の属性と同じ名前になるため、別名で参照する
form.action_ = form.elements.namedItem("action");
form.field.replaceChildren(...Object.entries(FIELDS).map(([value, text]) => option(value, text)));
$("kinds").replaceChildren(...KINDS.map((k) => option(k, k)));
form.field.onchange = actions;
$("cancel").onclick = reset;
$("search").oninput = search;
$("member").onchange = () => { reset(); show(); };
form.onsubmit = async (event) => {
  event.preventDefault();
  const m = selected();
  if (!m) return void ($("message").textContent = "議員を選んでください");
  const body = {
    qid: m.qid, field: form.field.value, action: form.action_.value, value: form.value.value,
    kind: form.kind.value, diet: form.diet.checked, url: form.url.value, note: form.note.value,
  };
  if (await run(() => (editing ? api("PUT", `/api/corrections/${editing}`, body) : api("POST", "/api/corrections", body)))) reset();
};

reset();
members = await (await fetch("members.json")).json();
search();
await run(async () => {});

// 問い合わせは公開サイトの誰でも送れるので、必ず文字として表示する(row は textContent を使う)。
$("messages").replaceChildren(...(await api("GET", "/api/messages")).map((m) => row([`${m.created_at}(UTC)`, m.kind ?? "", m.name ?? "", m.reply, m.body, m.page])));
