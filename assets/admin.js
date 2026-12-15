"use strict";
/* Full admin console for the labs / faculty forms — matches the staff admin console:
   sidebar shell, overview, analytics, records (for multi-entry), people (search/filter/detail),
   edit requests, form open/close, export CSV/JSON, password resets, admins & roles (owner), activity log (owner). */
const ADM = { d: null, sec: "home", col: "", err: "", own: "", editId: "", flash: null, openRec: "", recQ: "", recCol: "" };
const PPL = { q: "", f: "all", s: "new", c: "", page: 0, id: "", det: null, err: "" };
const PPL_PAGE = 25;
const LOG = { rows: [], more: false, cat: "", q: "", busy: false, err: "" };

const IC = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/>',
  toggle: '<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16" cy="12" r="3"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M17 4.5a3.5 3.5 0 010 7M22 20c0-3-1.5-5-4-5.8"/>',
  out: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  log: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
};
const ico = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ""}</svg>`;

const PERM_L = {
  data: ["البيانات والتحليلات", "عرض لوحة المؤشرات والمستخدمين وتصدير الاستجابات"],
  requests: ["طلبات التعديل", "مراجعة طلبات تعديل الاستمارات والموافقة عليها أو رفضها"],
  settings: ["إعدادات الاستمارة", "فتح الاستمارة وإغلاقها وجدولة الإغلاق التلقائي"],
  passwords: ["كلمات المرور", "إعادة تعيين كلمات مرور المستخدمين"],
  preview: ["معاينة الاستمارة", "تصفح جميع أقسام الاستمارة دون تعبئة الحقول الإلزامية"]
};
const FORM_L = [["staff", "استمارة الهيئة المعاونة"], ["labs", "استمارة حصر المعامل"], ["faculty", "استمارة أعضاء هيئة التدريس"]];
const formName = k => k === "all" ? "كل الاستمارات" : ((FORM_L.find(x => x[0] === k) || [])[1] || k);

async function post(body) {
  const r = await api("/api/forms", Object.assign({ form: FORM }, body));
  if (r.status === 401) { ADM.d = null; ADM.err = "login"; renderAdminPage($("#app")); return null; }
  return r;
}
async function loadAdmin() {
  let r = await api("/api/forms?action=admin&form=" + FORM);
  if (r.status === 401 && USER) {
    const m = await api("/api/auth");
    if (m.status === 200 && m.j && m.j.admin) r = await api("/api/forms?action=admin&form=" + FORM);
  }
  if (r.status === 200 && r.j && r.j.ok) { ADM.d = r.j; ADM.err = ""; }
  else if (r.status === 403 && r.j && r.j.error === "forbidden_form") { ADM.d = null; ADM.err = "forbidden"; ADM.own = Array.isArray(r.j.forms) && r.j.forms.length ? r.j.forms : (r.j.form ? [r.j.form] : []); }
  else { ADM.d = null; ADM.err = r.status === 403 ? "لا تملك صلاحية عرض البيانات." : r.status === 401 ? "login" : "تعذر تحميل البيانات."; }
}
const has = p => !!(ADM.d && ADM.d.me && ADM.d.me.permissions && ADM.d.me.permissions.includes(p));
const isOwner = () => !!(ADM.d && ADM.d.me && ADM.d.me.role === "owner");
const pendN = () => (ADM.d && ADM.d.requests ? ADM.d.requests.filter(x => x.status === "pending").length : 0);
const scopeText = () => ADM.d && ADM.d.me && ADM.d.me.colleges ? ADM.d.me.colleges.map(CSHORT).join("، ") : "كل الكليات";
const admFlash = (id, t, ok) => { ADM.flash = [id, t, !!ok]; };
const okRes = r => r && r.status === 200 && r.j && r.j.ok;

function download(name, type, content) {
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (e) { /* ignore */ }
}
function csvOf(def, list) {
  const qs = allQs(def), Q = s => { s = String(s == null ? "" : s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const cols = [];
  qs.forEach(q => {
    if (q.groupMap && q.groupKey) {
      cols.push({ h: q.groupLabel || (q.label + " (التصنيف)"), get: e => e.a[q.groupKey] || q.groupMap[e.a[q.id]] || "" });
      cols.push({ h: q.label, get: e => String(e.a[q.id] || "") });
    } else {
      cols.push({ h: q.label, get: e => { const v = e.a[q.id]; return v == null ? "" : fmtVal(q, v).replace(/\n/g, " | "); } });
    }
  });
  const head = ["الاسم", "البريد", "تاريخ الإرسال", "آخر تحديث", ...cols.map(c => c.h)];
  const rows = list.map(e => [e.name, e.email, fmtDate(e.createdAt), fmtDate(e.updatedAt), ...cols.map(c => c.get(e))]);
  return "\uFEFF" + [head, ...rows].map(r => r.map(Q).join(",")).join("\n");
}
const entryTitle = e => String((e.a && e.a[ADM.d.def.entryNameKey]) || e.name || "—");
const entryCollege = e => (e.a && e.a[ADM.d.def.collegeKey]) || "";
function tally(entries, id) {
  const m = new Map();
  entries.forEach(e => { const v = e.a[id]; (Array.isArray(v) ? v : v ? [v] : []).forEach(x => { x = String(x).startsWith("أخرى:") ? "أخرى" : x; m.set(x, (m.get(x) || 0) + 1); }); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/* ---------- analytics helpers (same look as the staff dashboard) ---------- */
const P = x => Math.round(x * 100) + "%";
const N1 = x => (Math.round(x * 10) / 10).toString();
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
function hbars(ent, base, max = 10) {
  ent = ent.slice(0, max); if (!ent.length) return '<div class="none">لا توجد بيانات كافية.</div>';
  const top = ent[0][1] || 1;
  return "<div>" + ent.map(([l, n], i) => `<div class="hr" title="${esc(l)}: ${n}"><div class="hh"><span class="hl">${esc(l)}</span><span class="hv"><b>${n}</b>${base ? `<em>${Math.round(n / base * 100)}%</em>` : ""}</span></div><span class="ht"><i class="${i === 0 ? "top" : ""}" style="width:${Math.max(2, n / top * 100)}%"></i></span></div>`).join("") + "</div>";
}
function donut(ent) {
  const tot = ent.reduce((s, e) => s + e[1], 0); if (!tot) return '<div class="none">لا توجد بيانات كافية.</div>';
  const R = 46, C = 2 * Math.PI * R; let off = 0;
  const arcs = ent.map(([l, n], i) => { const len = n / tot * C; const x = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="var(--c${i % 6 + 1})" stroke-width="16" stroke-dasharray="${Math.max(0, len - 1.6)} ${C - len + 1.6}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"><title>${esc(l)}: ${n}</title></circle>`; off += len; return x; }).join("");
  return `<div class="dn"><svg viewBox="0 0 120 120" role="img" aria-label="رسم دائري">${arcs}<text x="60" y="58" text-anchor="middle" font-size="20" font-weight="600">${tot}</text><text x="60" y="74" text-anchor="middle" font-size="8" style="fill:var(--muted)">إجابة</text></svg>
  <ul class="leg">${ent.map(([l, n], i) => `<li><i style="background:var(--c${i % 6 + 1})"></i>${esc(l)}<span class="hv"><b>${n}</b><em>${P(n / tot)}</em></span></li>`).join("")}</ul></div>`;
}
function colsChart(ent) {
  if (!ent.length) return '<div class="none">لا توجد بيانات كافية.</div>';
  const max = Math.max(1, ...ent.map(e => e[1])), top = ent.reduce((b, e, i) => e[1] > ent[b][1] ? i : b, 0);
  return `<div class="cols">${ent.map(([l, n], i) => `<div class="col" title="${esc(l)}: ${n}"><b>${n}</b><i class="${i === top && n > 0 ? "top" : ""}" style="height:${n / max * 82}%"></i></div>`).join("")}</div><div class="collab">${ent.map(e => `<span>${esc(e[0])}</span>`).join("")}</div>`;
}
const fig = (t, s, body, cls = "") => `<figure class="fig ${cls}" style="margin:0"><h3>${t}</h3><p class="sub">${s}</p>${body}</figure>`;
const sh = t => `<div class="sh"><h2>${t}</h2></div>`;
const scoped = () => ADM.col ? ADM.d.entries.filter(e => entryCollege(e) === ADM.col) : ADM.d.entries;
function metricOf(e) { const m = ADM.d.def.metric; if (!m) return null; const v = e.a[m.id]; const n = v && typeof v === "object" ? +v.n : +v; return isFinite(n) && v != null && v !== "" ? n : null; }
const isSingle = q => q.type === "select" || q.type === "radio";
function tallyGroup(entries, q) {
  const m = new Map();
  entries.forEach(e => {
    const v = (q.groupKey && e.a[q.groupKey]) || (e.a[q.id] && q.groupMap && q.groupMap[e.a[q.id]]) || "";
    if (v) m.set(v, (m.get(v) || 0) + 1);
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function questionFig(en, q) {
  const rows = tally(en, q.id), answered = en.filter(e => e.a[q.id] != null && e.a[q.id] !== "" && !(Array.isArray(e.a[q.id]) && !e.a[q.id].length)).length;
  if (q.groupMap) {
    const grows = tallyGroup(en, q);
    return fig(esc(q.groupLabel || q.label), "تصنيف المراحل الثلاث · " + answered + " إجابة", donut(grows)) +
      fig(esc(q.label) + " (التفصيل)", "توزيع المستويات التسعة · " + answered + " إجابة", hbars(rows, answered, 10), "wide");
  }
  const sub = isSingle(q) ? "اختيار واحد · " + answered + " إجابة" : "يمكن اختيار أكثر من إجابة · " + answered + " مجيب";
  const body = isSingle(q) && rows.length <= 6 ? donut(rows) : hbars(rows, answered, 10);
  return fig(esc(q.label), sub, body, isSingle(q) && rows.length <= 6 ? "" : "wide");
}
function insightsList(en) {
  const d = ADM.d, out = [], n = en.length, unit = d.def.multi ? "معمل" : "استمارة";
  const col = tally(en, d.def.collegeKey)[0];
  if (col && !ADM.col) out.push(`الكلية الأكثر تمثيلًا هي <b>${esc(col[0])}</b> بـ ${col[1]} ${unit} (${P(col[1] / n)}).`);
  (d.def.groups || []).forEach(g => g.ids.forEach(id => {
    const q = qById(d.def, id); if (!q || !q.opts || out.length >= 7) return;
    const r = (q.groupMap ? tallyGroup(en, q) : tally(en, id))[0]; if (!r) return;
    const base = en.filter(e => e.a[id] != null && e.a[id] !== "" && !(Array.isArray(e.a[id]) && !e.a[id].length)).length || 1;
    if (isSingle(q) || r[1] / base >= 0.4) out.push(`${esc((q.groupLabel || q.label).replace(/[؟?]\s*$/, ""))}: الأعلى <b>${esc(r[0])}</b> (${P(r[1] / base)}).`);
  }));
  const m = d.def.metric, vals = en.map(metricOf).filter(v => v != null);
  if (m && vals.length) out.push(`<b>${vals.reduce((s, x) => s + x, 0)}</b> ${esc(m.unit || "")} إجمالًا، بمتوسط <b>${N1(mean(vals))}</b> لكل عضو، و${P(vals.filter(v => v === 0).length / vals.length)} لم يسجّلوا أي ${esc(m.unit || "")}.`);
  return out.slice(0, 8);
}
function metricBlock(en) {
  const m = ADM.d.def.metric; if (!m) return "";
  const vals = en.map(metricOf).filter(v => v != null); if (!vals.length) return "";
  const tot = vals.reduce((s, x) => s + x, 0), bk = [["0", v => v === 0], ["1–2", v => v >= 1 && v <= 2], ["3–5", v => v >= 3 && v <= 5], ["6–10", v => v >= 6 && v <= 10], ["أكثر من 10", v => v > 10]];
  const dist = bk.map(([l, f]) => [l, vals.filter(f).length]);
  const byCol = [...new Set(en.map(entryCollege).filter(Boolean))].map(c => { const v = en.filter(e => entryCollege(e) === c).map(metricOf).filter(x => x != null); return [c, v.length, v.reduce((s, x) => s + x, 0)]; }).filter(r => r[1]).sort((a, b) => b[2] - a[2]);
  const rows = byCol.map(([c, k, t]) => `<tr><td>${esc(CSHORT(c))}</td><td class="num">${k}</td><td class="num">${t}</td><td class="num">${N1(t / k)}</td></tr>`).join("");
  return sh(esc(m.label)) + `<div class="kpis"><div class="kpi"><b>${tot}</b><span>إجمالي ${esc(m.unit || "")}</span></div><div class="kpi"><b>${N1(mean(vals))}</b><span>المتوسط لكل عضو</span></div><div class="kpi"><b>${Math.max(...vals)}</b><span>أعلى رقم لعضو واحد</span></div><div class="kpi"><b>${P(vals.filter(v => v > 0).length / vals.length)}</b><span>لديهم إنتاج</span></div></div>
   <div class="grid2" style="margin-top:20px">${fig("توزيع الأعضاء حسب العدد", "عدد الأعضاء في كل فئة", colsChart(dist))}${ADM.col ? "" : fig("حسب الكلية", "عدد الأعضاء والإجمالي والمتوسط", `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>الكلية</th><th>الأعضاء</th><th>الإجمالي</th><th>المتوسط</th></tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`;
}
function timeline(en) {
  const m = new Map(); en.forEach(e => { const k = String(e.createdAt || "").slice(0, 10); if (k) m.set(k, (m.get(k) || 0) + 1); });
  const ent = [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-14).map(([k, v]) => [k.slice(8) + "/" + k.slice(5, 7), v]);
  return ent.length > 1 ? fig("الإرسال عبر الزمن", "عدد الاستمارات المرسلة يوميًّا (آخر 14 يوم نشاط)", colsChart(ent), "wide") : "";
}

/* ---------- sections ---------- */
const ADM_SECS = [
  { k: "home", t: "نظرة عامة", i: "home", ok: () => true, v: () => secHome() },
  { k: "analytics", t: "التحليلات", i: "chart", ok: () => has("data"), v: () => secAnalytics() },
  { k: "records", t: "السجلات", i: "list", ok: () => has("data") && ADM.d && ADM.d.def.multi, v: () => secRecords() },
  { k: "people", t: "المستخدمون", i: "users", ok: () => has("data"), v: () => secPeople() },
  { k: "requests", t: "طلبات التعديل", i: "inbox", ok: () => has("requests"), badge: pendN, v: () => secRequests() },
  { k: "form", t: "حالة الاستمارة", i: "toggle", ok: () => has("settings"), v: () => secForm() },
  { k: "export", t: "تصدير البيانات", i: "download", ok: () => has("data"), v: () => secExport() },
  { k: "passwords", t: "كلمات المرور", i: "key", ok: () => has("passwords"), v: () => secPasswords() },
  { k: "admins", t: "المسؤولون والصلاحيات", i: "users", ok: isOwner, v: () => secAdmins() },
  { k: "logs", t: "سجل النشاط", i: "log", ok: isOwner, v: () => secLogs() }
];
function admSecKey() {
  const k = (location.hash || "").replace(/^#\/?admin\/?/, "").split("?")[0];
  const s = ADM_SECS.find(x => x.k === k && x.ok());
  return s ? s.k : "home";
}
function stateText(s) {
  return s.open ? "الاستمارة مفتوحة الآن" : (s.state === "closed" ? "الاستمارة مغلقة الآن" : "أُغلقت تلقائيًّا بعد انتهاء الموعد المحدد");
}

function renderAdminPage(box) {
  if (ADM.err === "login") {
    box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><div class="done-box" style="margin-top:30px"><h2>سجّل الدخول بحساب إداري</h2><p class="lead">لوحة الإدارة متاحة للمسؤولين فقط.</p><a class="btn" href="/#login" id="admLogin">تسجيل الدخول</a></div></div>`;
    $("#admLogin").onclick = () => { try { sessionStorage.setItem("bnu_back", location.pathname + "#admin"); } catch (e) { /* ignore */ } };
    return;
  }
  if (ADM.err === "forbidden") {
    const fs = Array.isArray(ADM.own) ? ADM.own : (ADM.own ? [ADM.own] : []);
    const to = fs.length > 1 ? "/#admin" : (fs[0] === "staff" ? "/staff/" : "/" + (fs[0] || "") + "/") + "#admin";
    box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><div class="done-box" style="margin-top:30px"><h2>هذه اللوحة ليست ضمن صلاحياتك</h2><p class="lead">تم إسنادك لإدارة: ${esc(fs.map(formName).join("، ") || "استمارة أخرى")}.</p><a class="btn" href="${to}">${fs.length > 1 ? "فتح لوحاتي" : "فتح لوحتي"}</a></div></div>`;
    return;
  }
  if (!ADM.d) {
    box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><p class="amsg" style="display:block;margin-top:30px">${esc(ADM.err || "جارٍ التحميل…")}</p></div>`;
    return;
  }
  ADM.sec = admSecKey();
  const d = ADM.d, me = d.me || {}, secs = ADM_SECS.filter(s => s.ok()), cur = secs.find(s => s.k === ADM.sec) || secs[0];
  const nav = secs.map(s => {
    const b = s.badge ? s.badge() : 0;
    const label = s.k === "records" && d.def.multi ? "المعامل المسجّلة" : s.t;
    return `<a class="adm-nav ${s.k === cur.k ? "on" : ""}" href="#admin/${s.k}"${s.k === cur.k ? ' aria-current="page"' : ""}>${ico(s.i)}<span>${label}</span>${b ? `<em class="adm-bd">${b}</em>` : ""}</a>`;
  }).join("");
  const extraLinks = `<a class="adm-nav" href="#"><span>← العودة للاستمارة</span></a>${hasMultiAdmin() ? '<a class="adm-nav" href="/#admin"><span>تبديل الاستمارة</span></a>' : ""}`;
  box.innerHTML = `<div class="adm-shell" id="admShell">
    <aside class="adm-side" id="admSide" aria-label="قائمة الإدارة"><div class="adm-side-in">
      <div class="adm-brand"><b>لوحة الإدارة</b><small>${esc(d.def.short)}</small></div>
      <nav class="adm-navs">${nav}<div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,.14)">${extraLinks}</div></nav>
      <div class="adm-user"><div class="adm-ut"><b>${esc(me.name || "—")}</b><small dir="ltr">${esc(me.email || "")}</small></div><button type="button" class="adm-out" id="admOut" title="تسجيل الخروج" aria-label="تسجيل الخروج">${ico("out")}</button></div>
    </div></aside>
    <div class="adm-scrim" id="admScrim"></div>
    <section class="adm-main"><header class="adm-top"><button type="button" class="adm-burger" id="admBurger" aria-label="فتح القائمة">${ico("menu")}</button><h1>${cur.k === "records" && d.def.multi ? "المعامل المسجّلة" : cur.t}</h1></header><div class="adm-body" id="admSec"></div></section></div>`;
  const shell = $("#admShell"), close = () => shell.classList.remove("open");
  $("#admBurger").onclick = () => shell.classList.toggle("open");
  $("#admScrim").onclick = close;
  $$(".adm-nav", shell).forEach(a => a.addEventListener("click", close));
  $("#admOut").onclick = doLogout;
  cur.v();
  if (ADM.flash) { aMsg(ADM.flash[0], ADM.flash[1], ADM.flash[2]); ADM.flash = null; }
}

async function refreshAdmin() {
  await loadAdmin();
  renderAdminPage($("#app"));
}

/* --- 1. نظرة عامة --- */
function secHome() {
  const d = ADM.d, me = d.me, own = isOwner(), pend = has("requests") ? pendN() : 0;
  const rows = [];
  if (has("data")) rows.push([d.def.multi ? "المعامل المسجّلة" : "الاستجابات", d.entries.length + (me.colleges ? " في كلياتك" : "")]);
  if (has("settings") && d.settings) rows.push(["الاستمارة", d.settings.open ? "مفتوحة" : "مغلقة"]);
  if (own) rows.push(["المسؤولون", d.admins.length]);
  rows.push(["الصلاحيات", own ? "جميعها" : (me.permissions.length ? me.permissions.map(p => (PERM_L[p] || [p])[0]).join("، ") : "لم تُمنح بعد. تواصل مع المالك.")]);
  rows.push(["الكليات", scopeText()]);
  const lead = !has("requests") ? "" : pend ? `<a class="adm-queue" href="#admin/requests"><b>${pend}</b><span>${pend >= 3 && pend <= 10 ? "طلبات تعديل تنتظر قرارك" : "طلب تعديل ينتظر قرارك"}</span></a>` : '<p class="adm-clear">لا توجد طلبات تعديل معلّقة.</p>';
  $("#admSec").innerHTML = lead + `<dl class="adm-dl">${rows.map(r => `<div><dt>${r[0]}</dt><dd>${esc(r[1])}</dd></div>`).join("")}</dl>`;
}

/* --- 2. التحليلات --- */
function secAnalytics() {
  const d = ADM.d, all = d.entries, en = scoped(), pend = d.requests.filter(x => x.status === "pending").length, sc = d.me.colleges;
  const note = sc ? `<div class="adm-note">تظهر لك بيانات الكليات المسموح بها فقط: ${esc(scopeText())}.</div>` : "";
  if (!all.length) {
    $("#admSec").innerHTML = note + `<div class="empty"><h2>لا توجد استجابات بعد</h2><p>ستظهر المؤشرات والرسوم هنا بمجرد إرسال أول استمارة.</p></div>`;
    return;
  }
  const people = new Set(en.map(e => e.userId)).size, cs = tally(all, d.def.collegeKey);
  const kp = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const tile = (c, n, on) => `<button type="button" class="tile${on ? " on" : ""}" data-col="${esc(c)}" aria-pressed="${on ? "true" : "false"}"><span class="ti">${c ? "🏛️" : "📈"}</span><b>${esc(c ? CSHORT(c) : "التحليل العام")}</b><small>${n}</small></button>`;
  const groups = (d.def.groups || []).map(g => {
    const figs = g.ids.map(id => qById(d.def, id)).filter(Boolean).map(q => questionFig(en, q)).join("");
    return figs ? sh(esc(g.t)) + `<div class="grid2">${figs}</div>` : "";
  }).join("");
  const ins = insightsList(en);
  $("#admSec").innerHTML = note +
    `<div class="adm-tools"><p class="src">${ADM.col ? "التحليل مقتصر على: <b>" + esc(ADM.col) + "</b>" : "التحليل يشمل كل الكليات"}</p><button type="button" class="btn ghost sm" id="prt">طباعة / حفظ PDF</button></div>
    <div class="tiles">${tile("", all.length, !ADM.col)}${cs.map(([c, n]) => tile(c, n, ADM.col === c)).join("")}</div>
    <div class="kpis">${kp(en.length, d.def.multi ? "معمل مسجّل" : "استمارة مرسلة")}${kp(people, "مستخدم")}${kp(new Set(en.map(entryCollege).filter(Boolean)).size, "كلية")}${has("requests") ? kp(pend, "طلب تعديل معلّق") : ""}</div>
    ${ins.length ? sh("قراءة سريعة") + `<ol class="ins">${ins.map(t => `<li>${t}</li>`).join("")}</ol>` : ""}
    ${metricBlock(en)}
    ${sh("التوزيع المؤسسي")}<div class="grid2">${ADM.col ? "" : fig("حسب الكلية", "عدد " + (d.def.multi ? "المعامل" : "الاستمارات") + " ونسبتها", hbars(cs, all.length, 12), "wide")}${timeline(en)}</div>
    ${groups}`;
  $$("[data-col]", $("#admSec")).forEach(b => b.onclick = () => { ADM.col = b.dataset.col; secAnalytics(); });
  const pb = $("#prt"); if (pb) pb.onclick = () => window.print();
}

/* --- 2b. السجلات / المعامل المسجّلة (للاستمارات متعددة السجلات مثل المعامل) --- */
function recFiltered() {
  const q = ADM.recQ.trim().toLowerCase();
  return ADM.d.entries.filter(e => (!ADM.recCol || entryCollege(e) === ADM.recCol) && (!q || (e.name + " " + e.email + " " + entryTitle(e) + " " + entryCollege(e)).toLowerCase().includes(q)));
}
function secRecords() {
  const d = ADM.d, cols = [...new Set(d.entries.map(entryCollege).filter(Boolean))].sort(), sc = d.me.colleges;
  $("#admSec").innerHTML = (sc ? `<div class="adm-note">تظهر لك بيانات الكليات المسموح بها فقط: ${esc(scopeText())}.</div>` : "") +
    `<div class="adm-card"><div class="pp-bar">
      <input id="recQ" type="search" placeholder="ابحث باسم المعمل أو المسجِّل أو البريد أو الكلية…" value="${esc(ADM.recQ)}">
      <select id="recC"><option value="">كل الكليات</option>${cols.map(c => `<option value="${esc(c)}"${c === ADM.recCol ? " selected" : ""}>${esc(CSHORT(c))}</option>`).join("")}</select>
      <button type="button" class="btn sm" id="recCsv">تنزيل CSV</button>
    </div><div id="recList"></div></div><div id="recDet"></div>`;
  $("#recQ").oninput = e => { ADM.recQ = e.target.value; drawRecords(); };
  $("#recC").onchange = e => { ADM.recCol = e.target.value; drawRecords(); };
  $("#recCsv").onclick = () => download("records-" + FORM + ".csv", "text/csv;charset=utf-8", csvOf(d.def, recFiltered()));
  drawRecords();
}
function drawRecords() {
  const d = ADM.d, list = recFiltered(), b = $("#recList"); if (!b) return;
  const rows = list.slice(0, 300).map(e => `<tr data-open="${esc(e.id)}"><td><b>${esc(entryTitle(e))}</b></td><td>${esc(e.name)}</td><td>${esc(CSHORT(entryCollege(e)) || "—")}</td><td class="tm">${esc(fmtDate(e.updatedAt))}</td></tr>`).join("");
  b.innerHTML = `<p class="hint">${list.length} سجل${list.length > 300 ? " — يُعرض أول 300 والتنزيل يشمل الكل" : ""}.</p>
    <div class="adm-tw"><table class="adm-tbl"><thead><tr><th>المعمل</th><th>المسجِّل</th><th>الكلية</th><th>آخر تحديث</th></tr></thead><tbody>${rows || '<tr><td colspan="4">لا توجد سجلات.</td></tr>'}</tbody></table></div>`;
  $$("[data-open]", b).forEach(r => r.onclick = () => { ADM.openRec = r.dataset.open; drawRecDetail(); $("#recDet").scrollIntoView({ behavior: "smooth" }); });
  if (ADM.openRec && d.entries.some(e => e.id === ADM.openRec)) drawRecDetail();
  else { const det = $("#recDet"); if (det) det.innerHTML = ""; }
}
function drawRecDetail() {
  const d = ADM.d, e = d.entries.find(x => x.id === ADM.openRec), det = $("#recDet");
  if (!e || !det) return;
  const open = d.requests.find(x => x.entry === e.id && (x.status === "pending" || x.status === "approved"));
  det.innerHTML = `<div class="adm-card"><h3>${esc(entryTitle(e))}</h3><dl class="adm-dl">
    <div><dt>المسجِّل</dt><dd>${esc(e.name)}</dd></div><div><dt>البريد</dt><dd dir="ltr" style="text-align:right">${esc(e.email)}</dd></div>
    <div><dt>الكلية</dt><dd>${esc(entryCollege(e) || "—")}</dd></div><div><dt>أُرسلت</dt><dd>${esc(fmtDate(e.createdAt))}</dd></div></dl>
    ${has("requests") ? `<div class="row" style="justify-content:flex-start;margin-top:12px;gap:8px">
      <button type="button" class="btn sm" id="dGrant"${open && open.status === "approved" ? " disabled" : ""}>${open && open.status === "approved" ? "التعديل ممنوح بالفعل" : "السماح بتعديل واحد"}</button>
      <button type="button" class="btn ghost sm" id="dDel" style="color:#b3261e">حذف السجل</button></div>` : ""}
    <div class="amsg" id="dM" role="status" style="margin-top:10px"></div></div>
    <div class="adm-card"><h3>الإجابات</h3>${ansHtml(d.def, e.a)}</div>`;
  const g = $("#dGrant"), del = $("#dDel");
  if (g) g.onclick = async () => { g.disabled = true; const r = await post({ action: "form_grant", entry: e.id }); if (!r) return; if (okRes(r)) { admFlash("dM", "تم السماح للمستخدم بتعديل واحد.", true); await refreshAdmin(); } else { g.disabled = false; aMsg("dM", "تعذر تنفيذ الإجراء."); } };
  if (del) del.onclick = async () => { if (!confirm("حذف هذا السجل نهائيًّا؟ لا يمكن التراجع، وسيستطيع المستخدم إرسال استمارة جديدة.")) return; const r = await post({ action: "form_delete", entry: e.id }); if (!r) return; if (okRes(r)) { ADM.openRec = ""; await refreshAdmin(); } else aMsg("dM", "تعذر الحذف."); };
}

/* --- 3. المستخدمون (مطابق للوحة الهيئة المعاونة) --- */
const ppSt = u => u.submitted ? `<span class="chip ok">${ADM.d.def.multi ? u.count + " معمل" : "أرسل الاستمارة"}</span>` : '<span class="chip">لم يرسل</span>';
const ppRq = u => u.request === "pending" ? '<span class="chip wait">طلب تعديل معلّق</span>' : u.request === "approved" ? '<span class="chip ok">تعديل مسموح</span>' : "";
function ppFiltered() {
  const q = PPL.q.trim().toLowerCase(), d = q.replace(/\D/g, "");
  return (ADM.d.people || []).filter(u => {
    if (PPL.f === "yes" && !u.submitted) return false;
    if (PPL.f === "no" && u.submitted) return false;
    if (PPL.f === "pending" && u.request !== "pending") return false;
    if (PPL.c && u.college !== PPL.c) return false;
    if (!q) return true;
    return (u.name + " " + u.email + " " + u.college).toLowerCase().includes(q) || (d.length >= 3 && d.length <= 4 && u.last4.endsWith(d));
  });
}
function secPeople() {
  if (PPL.id) { drawPerson(); return; }
  const all = ADM.d.people || [], nonAdm = all.filter(u => !u.role), sub = nonAdm.filter(u => u.submitted).length, admN = all.length - nonAdm.length, sc = ADM.d.me.colleges;
  const cols = [...new Set(all.map(u => u.college).filter(Boolean))].sort();
  $("#admSec").innerHTML = (sc ? `<div class="adm-note">تظهر لك بيانات الكليات المسموح بها فقط: ${esc(scopeText())}.</div>` : "") +
    `<div class="adm-card"><div class="pp-kp"><div><b>${nonAdm.length}</b><span>مستخدم مسجّل (بدون المسؤولين)</span></div><div><b>${sub}</b><span>أرسلوا الاستمارة</span></div><div><b>${nonAdm.length - sub}</b><span>لم يرسلوا بعد</span></div>${admN ? `<div><b>${admN}</b><span>مسؤول</span></div>` : ""}</div>
    <div class="pp-bar"><input type="search" id="ppQ" placeholder="ابحث: اسم، بريد، كلية، أو آخر 4 أرقام" value="${esc(PPL.q)}" aria-label="بحث في المستخدمين">
    <select id="ppF" aria-label="الحالة"><option value="all">كل الحالات</option><option value="yes">أرسلوا الاستمارة</option><option value="no">لم يرسلوا (بلا كلية)</option><option value="pending">طلب تعديل معلّق</option></select>
    <select id="ppS" aria-label="الترتيب"><option value="new">الأحدث تسجيلًا</option><option value="name">الاسم</option>${ADM.d.def.multi ? '<option value="cntD">الأكثر معامل</option>' : ""}</select>
    <select id="ppC" aria-label="الكلية"><option value="">كل الكليات</option>${cols.map(c => `<option value="${esc(c)}">${esc(CSHORT(c))}</option>`).join("")}</select></div>
    <div class="pp-bar"><button class="btn ghost sm" type="button" id="ppCsv">تنزيل القائمة CSV</button></div>
    <div class="amsg" id="ppM" role="status"></div><div id="ppList"></div></div>`;
  $("#ppF").value = PPL.f; $("#ppS").value = PPL.s; $("#ppC").disabled = PPL.f === "no"; $("#ppC").value = PPL.c;
  $("#ppQ").oninput = e => { PPL.q = e.target.value; PPL.page = 0; drawPeople(); };
  $("#ppF").onchange = e => { PPL.f = e.target.value; if (PPL.f === "no") { PPL.c = ""; $("#ppC").value = ""; } $("#ppC").disabled = PPL.f === "no"; PPL.page = 0; drawPeople(); };
  $("#ppS").onchange = e => { PPL.s = e.target.value; PPL.page = 0; drawPeople(); };
  $("#ppC").onchange = e => { PPL.c = e.target.value; PPL.page = 0; drawPeople(); };
  $("#ppCsv").onclick = () => {
    const Q = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const rows = [["الاسم", "البريد", "الكلية", "آخر 4 أرقام", "تاريخ التسجيل", "أرسل الاستمارة", "عدد السجلات", "آخر تعديل", "طلب التعديل"], ...ppFiltered().map(u => [u.name, u.email, u.college, u.last4, u.createdAt, u.submitted ? "نعم" : "لا", u.count || 0, u.updatedAt || "", u.request])];
    download("users-" + FORM + ".csv", "text/csv;charset=utf-8", "\uFEFF" + rows.map(r => r.map(Q).join(",")).join("\n"));
  };
  drawPeople();
}
function drawPeople() {
  const b = $("#ppList"); if (!b) return;
  const list = ppFiltered();
  if (PPL.s === "name") list.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  else if (PPL.s === "cntD") list.sort((a, b) => (b.count || 0) - (a.count || 0));
  const pages = Math.max(1, Math.ceil(list.length / PPL_PAGE)); if (PPL.page >= pages) PPL.page = pages - 1;
  const cur = list.slice(PPL.page * PPL_PAGE, (PPL.page + 1) * PPL_PAGE);
  if (!list.length) { b.innerHTML = '<p class="adm-clear">لا توجد نتائج مطابقة.</p>'; return; }
  b.innerHTML = `<p class="hint">${list.length} نتيجة</p><div class="adm-tw"><table class="adm-tbl"><thead><tr><th>الاسم</th><th>البريد</th><th>الكلية</th><th>الحالة</th><th>التسجيل</th><th></th></tr></thead><tbody>` +
    cur.map(u => `<tr><td><b>${esc(u.name || "—")}</b>${u.role ? ` <span class="chip">${u.role === "owner" ? "مالك" : "مسؤول"}</span>` : ""}</td><td dir="ltr" style="text-align:right">${esc(u.email)}</td><td>${esc(u.college ? CSHORT(u.college) : "—")}</td><td>${ppSt(u)} ${ppRq(u)}</td><td class="tm">${esc(fmtDate(u.createdAt))}</td><td><button class="btn ghost sm" type="button" data-pp="${esc(u.id)}">عرض البيانات</button></td></tr>`).join("") +
    `</tbody></table></div>` + (pages > 1 ? `<div class="row" style="margin-top:12px"><button class="btn ghost sm" type="button" id="ppPrev"${PPL.page ? "" : " disabled"}>السابق</button><span class="hint">صفحة ${PPL.page + 1} من ${pages}</span><button class="btn ghost sm" type="button" id="ppNext"${PPL.page < pages - 1 ? "" : " disabled"}>التالي</button></div>` : "");
  $$("[data-pp]", b).forEach(x => x.onclick = () => openPerson(x.dataset.pp));
  const pv = $("#ppPrev"), nx = $("#ppNext"); if (pv) pv.onclick = () => { PPL.page--; drawPeople(); }; if (nx) nx.onclick = () => { PPL.page++; drawPeople(); };
}
async function openPerson(id) {
  PPL.id = id; PPL.det = null; PPL.err = ""; drawPerson();
  const r = await post({ action: "form_person", id }); if (!r) return;
  if (okRes(r)) PPL.det = r.j; else PPL.err = r.status === 404 ? "لم يعد هذا المستخدم متاحًا لك." : "تعذر تحميل البيانات. حاول مرة أخرى.";
  if (ADM.sec === "people") drawPerson();
}
function drawPerson() {
  const box = $("#admSec"); if (!box) return;
  const back = '<button class="btn ghost sm" type="button" id="ppBack">← رجوع إلى القائمة</button>';
  const done = () => { $("#ppBack").onclick = () => { PPL.id = ""; PPL.det = null; secPeople(); }; };
  if (PPL.err) { box.innerHTML = back + `<p class="amsg" style="display:block;margin-top:14px">${esc(PPL.err)}</p>`; done(); return; }
  if (!PPL.det) { box.innerHTML = back + '<p class="hint" style="margin-top:14px">جارٍ التحميل…</p>'; done(); return; }
  const d = PPL.det, p = d.person, entries = d.entries || [], def = ADM.d.def;
  const nid = p.nid ? `<span dir="ltr">${esc(p.nid)}</span>` : (p.last4 ? `<span dir="ltr">••••••••••${esc(p.last4)}</span>` : "—");
  const lastCol = entries.length ? (entries[entries.length - 1].answers[def.collegeKey] || "—") : "—";
  const reqs = d.requests.length ? `<div class="adm-card"><h3>طلبات التعديل</h3>` + d.requests.map(x => { const st = REQ_ST[x.status] || [x.status, ""]; return `<div class="adm-rq"><div class="adm-rq-h"><span class="chip ${st[1]}">${esc(st[0])}</span><span class="hint">${esc(fmtDate(x.createdAt))}</span></div><div class="why">${esc(x.reason)}</div>${x.note ? `<div class="hint">ملاحظة الإدارة: ${esc(x.note)}</div>` : ""}</div>`; }).join("") + `</div>` : "";
  const entCards = entries.length ? entries.map((en, idx) => {
    const t = def.multi ? String(en.answers[def.entryNameKey] || ("سجل " + (idx + 1))) : "الإجابات";
    const hist = en.history && en.history.length ? `<div style="margin-top:14px"><h4>النسخ السابقة (${en.history.length})</h4>` + en.history.map(h => `<details class="pp-h"><summary>${esc(fmtDate(h.ts))}</summary>${ansHtml(def, h.a || {})}</details>`).join("") + `</div>` : "";
    return `<div class="adm-card"><h3>${esc(t)}</h3><p class="sub">أُرسلت ${esc(fmtDate(en.createdAt))}${en.updatedAt !== en.createdAt ? " · آخر تعديل " + esc(fmtDate(en.updatedAt)) : ""}</p>
      ${has("requests") && (!p.role || isOwner()) ? `<div class="row" style="justify-content:flex-start;margin-bottom:12px;gap:8px">
        <button class="btn sm" type="button" data-pgr="${esc(en.id)}">السماح بتعديل (مرة واحدة)</button>
        <button class="btn ghost sm" type="button" data-pdel="${esc(en.id)}" style="color:#b3261e">حذف السجل</button></div>` : ""}
      ${ansHtml(def, en.answers)}${hist}</div>`;
  }).join("") : '<div class="adm-note">لم يُرسل هذا المستخدم هذه الاستمارة بعد.</div>';

  box.innerHTML = back + `<div class="adm-card" style="margin-top:14px"><h3>${esc(p.name || "—")}</h3><dl class="adm-dl">
    <div><dt>البريد</dt><dd dir="ltr" style="text-align:right">${esc(p.email)}</dd></div>
    <div><dt>الرقم القومي</dt><dd>${nid}</dd></div>
    <div><dt>تاريخ التسجيل</dt><dd>${esc(fmtDate(p.createdAt))}</dd></div>
    <div><dt>الكلية</dt><dd>${esc(lastCol)}</dd></div>
    <div><dt>السجلات</dt><dd>${entries.length ? entries.length + " " + (def.unit || "استمارة") : "لم يرسل بعد"}</dd></div></dl>
    ${entries.length ? '<div class="row" style="margin-top:14px"><button class="btn sm" type="button" id="ppDlC">تنزيل CSV</button><button class="btn ghost sm" type="button" id="ppDlJ">تنزيل JSON</button></div>' : ""}</div>` +
    (has("data") && (!p.role || isOwner()) ? `<div class="adm-card"><h3>إجراءات إدارية</h3><p class="sub">تُسجَّل كل الإجراءات في سجل النشاط.</p>
      <div class="af"><label for="ppNm">الاسم (البيانات الشخصية)</label><div class="row" style="justify-content:flex-start;gap:8px"><input id="ppNm" type="text" maxlength="100" value="${esc(p.name)}" style="flex:1;min-width:200px"><button class="btn sm" type="button" id="ppNmB">حفظ الاسم</button></div></div>
      <div class="af"><label for="ppNi">الرقم القومي</label><div class="row" style="justify-content:flex-start;gap:8px"><input id="ppNi" type="text" dir="ltr" inputmode="numeric" maxlength="14" value="${esc(p.nid || "")}" placeholder="14 رقمًا" style="flex:1;min-width:200px"><button class="btn sm" type="button" id="ppNiB">حفظ الرقم القومي</button></div></div>
      <div class="amsg" id="ppM" role="status" style="margin-top:10px"></div></div>` : '<div class="amsg" id="ppM" role="status"></div>') +
    entCards + reqs;
  done();
  const reloadP = async msg => {
    const w = await post({ action: "form_person", id: p.id }); if (w && okRes(w)) PPL.det = w.j;
    await loadAdmin();
    drawPerson();
    if (msg) aMsg("ppM", msg, true);
  };
  if ($("#ppNmB")) $("#ppNmB").onclick = async () => {
    const n = $("#ppNm").value.trim().replace(/\s+/g, " "); if (n === p.name) { aMsg("ppM", "لا يوجد تغيير."); return; }
    $("#ppNmB").disabled = true;
    const q = await post({ action: "form_person_act", id: p.id, act: "edit_name", name: n }); if (!q) return;
    if (okRes(q)) { await reloadP("تم تعديل الاسم."); return; }
    $("#ppNmB").disabled = false; aMsg("ppM", q.status === 400 ? "الاسم غير صالح (كلمتان على الأقل)." : "تعذر التعديل.");
  };
  if ($("#ppNiB")) $("#ppNiB").onclick = async () => {
    const n = toEn($("#ppNi").value).replace(/\D/g, "");
    if (!/^[23]\d{13}$/.test(n)) { aMsg("ppM", "الرقم القومي غير صالح (14 رقمًا يبدأ بـ 2 أو 3)."); return; }
    if (n === p.nid) { aMsg("ppM", "لا يوجد تغيير."); return; }
    if (!confirm("تغيير الرقم القومي للمستخدم؟")) return;
    $("#ppNiB").disabled = true;
    const q = await post({ action: "form_person_act", id: p.id, act: "edit_nid", nid: n }); if (!q) return;
    if (okRes(q)) { await reloadP("تم تعديل الرقم القومي."); return; }
    $("#ppNiB").disabled = false; aMsg("ppM", q.status === 409 ? "هذا الرقم القومي مسجّل لمستخدم آخر." : "تعذر التعديل.");
  };
  $$("[data-pgr]", box).forEach(b => b.onclick = async () => {
    b.disabled = true;
    const q = await post({ action: "form_grant", entry: b.dataset.pgr }); if (!q) return;
    if (okRes(q)) { await reloadP("تم السماح للمستخدم بتعديل الاستمارة مرة واحدة."); return; }
    b.disabled = false; aMsg("ppM", "تعذر تنفيذ الإجراء.");
  });
  $$("[data-pdel]", box).forEach(b => b.onclick = async () => {
    if (!confirm("حذف هذا السجل نهائيًّا مع كل نسخه السابقة؟ لا يمكن التراجع، وسيستطيع المستخدم إرسال استمارة جديدة.")) return;
    b.disabled = true;
    const q = await post({ action: "form_delete", entry: b.dataset.pdel }); if (!q) return;
    if (okRes(q)) { await reloadP("تم حذف السجل."); return; }
    b.disabled = false; aMsg("ppM", "تعذر الحذف.");
  });
  if (entries.length) {
    const nm = (p.name || "user").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 40) || "user";
    const list = entries.map(en => ({ name: p.name, email: p.email, createdAt: en.createdAt, updatedAt: en.updatedAt, a: en.answers }));
    $("#ppDlC").onclick = () => download("user-" + FORM + "-" + nm + ".csv", "text/csv;charset=utf-8", csvOf(def, list));
    $("#ppDlJ").onclick = () => download("user-" + FORM + "-" + nm + ".json", "application/json", JSON.stringify({ person: p, entries, requests: d.requests }, null, 2));
  }
}

/* --- 4. طلبات التعديل --- */
function secRequests() {
  const d = ADM.d, pend = d.requests.filter(x => x.status === "pending"), done = d.requests.filter(x => x.status !== "pending").slice(0, 15), sc = d.me.colleges;
  const col = x => x.college ? `<span class="col">${esc(CSHORT(x.college))}</span>` : "";
  const item = x => `<div class="adm-rq"><div class="adm-rq-h"><b>${esc(x.name)}</b><span class="hint" dir="ltr">${esc(x.email)}</span>${col(x)}</div>
    ${d.def.multi && x.title ? `<div class="hint">${esc(x.title)}</div>` : ""}<div class="why">${esc(x.reason)}</div><div class="hint">${esc(fmtDate(x.createdAt))}</div>
    <input type="text" id="nt${esc(x.id)}" maxlength="300" placeholder="ملاحظة للمستخدم (اختياري)">
    <div class="row" style="margin-top:8px"><button type="button" class="btn sm" data-dec="approve" data-id="${esc(x.id)}">موافقة (تعديل واحد)</button><button type="button" class="btn ghost sm" data-dec="reject" data-id="${esc(x.id)}">رفض</button></div></div>`;
  const dn = x => {
    const st = REQ_ST[x.status] || [x.status, ""];
    return `<div class="adm-rq"><div class="adm-rq-h"><b>${esc(x.name)}</b><span class="chip ${st[1]}">${esc(st[0])}</span>${col(x)}</div>
      <div class="hint" style="margin-top:6px">${esc(fmtDate(x.decidedAt || x.createdAt))}${x.note ? " — " + esc(x.note) : ""}</div>
      ${x.status === "approved" ? `<div class="row" style="margin-top:8px"><button type="button" class="btn ghost sm" data-dec="reject" data-id="${esc(x.id)}">سحب الموافقة</button></div>` : ""}</div>`;
  };
  $("#admSec").innerHTML = (sc ? `<div class="adm-note">تظهر لك طلبات الكليات المسموح بها فقط: ${esc(scopeText())}.</div>` : "") +
    `<div class="adm-card"><h3>بانتظار قرارك</h3><p class="sub">${pend.length ? pend.length + " طلب" : "لا توجد طلبات معلّقة."}</p>${pend.map(item).join("")}<div class="amsg" id="reqM" role="status"></div></div>` +
    (done.length ? `<div class="adm-card"><h3>آخر القرارات</h3><p class="sub">آخر 15 قرارًا.</p>${done.map(dn).join("")}</div>` : "");
  $$("[data-dec]", $("#admSec")).forEach(b => b.onclick = async () => {
    const id = b.dataset.id, dec = b.dataset.dec, note = (($("#nt" + id) || {}).value || "").trim();
    $$("[data-dec]", $("#admSec")).forEach(x => x.disabled = true);
    const r = await post({ action: "form_decide", id, decision: dec, note }); if (!r) return;
    if (okRes(r)) { admFlash("reqM", dec === "approve" ? "تمت الموافقة: للمستخدم تعديل واحد." : "تم تسجيل القرار.", true); await refreshAdmin(); return; }
    if (r.status === 409) { admFlash("reqM", "تم البتّ في هذا الطلب مسبقًا أو ألغاه صاحبه."); await refreshAdmin(); return; }
    $$("[data-dec]", $("#admSec")).forEach(x => x.disabled = false);
    aMsg("reqM", r.status === 403 ? "لا تملك صلاحية البتّ في هذا الطلب." : "تعذر تنفيذ القرار.");
  });
}

/* --- 5. حالة الاستمارة --- */
function secForm() {
  const s = ADM.d.settings || { open: true, state: "open", closeAtLocal: "", message: "" };
  $("#admSec").innerHTML = `<div class="adm-card adm-narrow"><h3>${esc(stateText(s))}</h3><p class="sub" style="margin-bottom:16px"></p>
    <div class="af"><label class="opt"><input type="radio" name="admState" value="open" ${s.state === "open" ? "checked" : ""}><span>مفتوحة</span></label>
    <label class="opt"><input type="radio" name="admState" value="closed" ${s.state === "closed" ? "checked" : ""}><span>مغلقة</span></label></div>
    <div class="af"><label for="admAt">إغلاق تلقائي في (بتوقيت القاهرة)</label><input id="admAt" type="datetime-local" dir="ltr" value="${esc(s.closeAtLocal || "")}"><p class="hint">اتركه فارغًا لعدم الإغلاق التلقائي.</p></div>
    <div class="af"><label for="admText">رسالة تظهر للزوار عند الإغلاق</label><textarea id="admText" maxlength="500">${esc(s.message || "")}</textarea></div>
    <div class="amsg" id="admSaveMsg" role="status"></div>
    <button class="btn" id="admSave" type="button">حفظ</button></div>`;
  $("#admSave").onclick = async () => {
    const st = ($$("input[name=admState]").find(i => i.checked) || {}).value;
    const b = $("#admSave"); b.disabled = true; aMsg("admSaveMsg", "");
    const r = await post({ action: "form_settings", state: st, closeAtLocal: $("#admAt").value, message: $("#admText").value.trim() }); if (!r) return;
    b.disabled = false;
    if (okRes(r)) { admFlash("admSaveMsg", "تم الحفظ.", true); await refreshAdmin(); return; }
    aMsg("admSaveMsg", r.j && r.j.error === "bad_date" ? "صيغة التاريخ غير صحيحة." : r.status === 403 ? "لا تملك صلاحية تعديل الإعدادات." : "تعذر الحفظ.");
  };
}

/* --- 6. تصدير البيانات --- */
function secExport() {
  const d = ADM.d, n = d.entries.length, sc = d.me.colleges;
  $("#admSec").innerHTML = `<div class="adm-card adm-narrow"><h3>${n} ${d.def.multi ? "معمل مسجّل" : "استجابة"}</h3><p class="sub">${sc ? "ضمن الكليات المسموح بها لك: " + esc(scopeText()) : "من جميع الكليات"}</p>
    <div class="row"><button class="btn" id="admCsv" type="button">تصدير CSV</button><button class="btn ghost" id="admJson" type="button">تصدير JSON</button><button class="btn ghost" id="admRef" type="button">تحديث البيانات</button></div>
    <p class="adm-note warn" style="margin:16px 0 0">الملفات المصدّرة تحتوي بيانات شخصية. احفظها في مكان آمن.</p></div>`;
  $("#admRef").onclick = refreshAdmin;
  $("#admCsv").onclick = () => download("responses-" + FORM + ".csv", "text/csv;charset=utf-8", csvOf(d.def, d.entries));
  $("#admJson").onclick = () => download("responses-" + FORM + ".json", "application/json", JSON.stringify({ form: FORM, questions: Object.fromEntries(allQs(d.def).map(q => [q.id, q.label])), responses: d.entries }, null, 2));
}

/* --- 7. كلمات المرور --- */
function secPasswords() {
  const sc = ADM.d.me.colleges;
  $("#admSec").innerHTML = `<div class="adm-card adm-narrow"><h3>إعادة تعيين كلمة المرور</h3><p class="sub">سلّم المستخدم الكلمة الجديدة بنفسك.${sc ? " تقتصر على مستخدمي كلياتك." : ""}</p>
    <div class="af"><label for="rpE">بريد المستخدم</label><input id="rpE" type="email" dir="ltr" autocomplete="off" maxlength="120"></div>
    <div class="af"><label for="rpP">كلمة المرور الجديدة</label><input id="rpP" type="text" dir="ltr" autocomplete="off" maxlength="72"><p class="hint">8 أحرف على الأقل وتحتوي حرفًا ورقمًا.</p></div>
    <div class="amsg" id="rpM" role="status"></div>
    <button class="btn" id="rpB" type="button">إعادة التعيين</button></div>`;
  $("#rpB").onclick = async () => {
    const e = $("#rpE").value.trim(), p = $("#rpP").value, b = $("#rpB"); aMsg("rpM", "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { aMsg("rpM", "أدخل بريدًا صحيحًا."); return; }
    if (p.length < 8 || !/[A-Za-z؀-ۿ]/.test(p) || !/\d/.test(p)) { aMsg("rpM", "كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي حرفًا ورقمًا."); return; }
    b.disabled = true;
    const r = await post({ action: "form_resetpw", email: e, password: p }); if (!r) return;
    b.disabled = false;
    if (okRes(r)) { $("#rpE").value = ""; $("#rpP").value = ""; aMsg("rpM", "تم تغيير كلمة المرور.", true); return; }
    aMsg("rpM", r.status === 404 ? "لا يوجد مستخدم بهذا البريد ضمن نطاقك." : r.status === 403 ? (r.j && r.j.error === "forbidden" ? "لا تملك صلاحية إعادة تعيين كلمات المرور." : "لا يمكن تغيير كلمة مرور حساب مسؤول من هنا.") : "تعذر التنفيذ. حاول مرة أخرى.");
  };
}

/* --- 8. المسؤولون والصلاحيات (للمالك فقط) --- */
function grantForm(p, g) {
  const all = !g.colleges, cols = ADM.d.colleges || [];
  const fset = Array.isArray(g.forms) && g.forms.length ? g.forms : (g.form && g.form !== "all" && g.form !== "multi" ? [g.form] : [FORM]);
  return `<fieldset class="gf"><legend>الاستمارات المُسندة</legend>
    <div class="gf-pre"><span>اختيار سريع:</span>
      <button type="button" class="adm-pill" data-fpre="${p}" data-fset="staff,labs,faculty">كل الاستمارات</button>
      <button type="button" class="adm-pill" data-fpre="${p}" data-fset="${FORM}">هذه الاستمارة فقط</button></div>
    ${FORM_L.map(f => `<label class="opt"><input type="checkbox" name="${p}form" value="${f[0]}" ${fset.includes(f[0]) ? "checked" : ""}><span>${f[1]}</span></label>`).join("")}
    <p class="hint" style="margin:8px 0 0">يمكن إسناد استمارة واحدة أو أكثر للمسؤول. المالك وحده يدير جميع الاستمارات وإدارة المسؤولين.</p></fieldset>
  <fieldset class="gf"><legend>الصلاحيات</legend>
    <div class="gf-pre"><span>قوالب:</span>
      <button type="button" class="adm-pill" data-pre="${p}" data-set="data,requests,settings,passwords,preview">صلاحيات كاملة</button>
      <button type="button" class="adm-pill" data-pre="${p}" data-set="requests">مراجع طلبات</button>
      <button type="button" class="adm-pill" data-pre="${p}" data-set="data">محلل بيانات</button>
      <button type="button" class="adm-pill" data-pre="${p}" data-set="preview">معاينة فقط</button>
      <button type="button" class="adm-pill" data-pre="${p}" data-set="">مسح</button></div>
    ${Object.keys(PERM_L).map(k => `<label class="gf-opt"><input type="checkbox" name="${p}perm" value="${k}" ${g.permissions.includes(k) ? "checked" : ""}><span><b>${PERM_L[k][0]}</b><small>${PERM_L[k][1]}</small></span></label>`).join("")}
  </fieldset>
  <fieldset class="gf"><legend>الكليات المسموح بها</legend>
    <label class="opt"><input type="radio" name="${p}scope" value="all" ${all ? "checked" : ""}><span>كل الكليات</span></label>
    <label class="opt"><input type="radio" name="${p}scope" value="sel" ${all ? "" : "checked"}><span>كليات محددة فقط</span></label>
    <div class="gf-cols" id="${p}cols" ${all ? "hidden" : ""}>${cols.map(c => `<label class="opt"><input type="checkbox" name="${p}col" value="${esc(c)}" ${g.colleges && g.colleges.includes(c) ? "checked" : ""}><span>${esc(c)}</span></label>`).join("")}</div>
    <p class="hint" style="margin:8px 0 0">يرى المسؤول المحدود بكليات بيانات هذه الكليات وطلباتها ومستخدميها فقط.</p>
  </fieldset>`;
}
function bindGrant(p) {
  $$(`[data-fpre="${p}"]`).forEach(b => b.onclick = () => { const set = b.dataset.fset.split(",").filter(Boolean); $$(`input[name=${p}form]`).forEach(i => i.checked = set.includes(i.value)); });
  $$(`[data-pre="${p}"]`).forEach(b => b.onclick = () => { const set = b.dataset.set.split(",").filter(Boolean); $$(`input[name=${p}perm]`).forEach(i => i.checked = set.includes(i.value)); });
  $$(`input[name=${p}scope]`).forEach(i => i.onchange = () => { $("#" + p + "cols").hidden = ($(`input[name=${p}scope]:checked`) || {}).value !== "sel"; });
}
function readGrantForm(p) {
  const forms = $$(`input[name=${p}form]:checked`).map(i => i.value);
  const permissions = $$(`input[name=${p}perm]:checked`).map(i => i.value);
  const all = ($(`input[name=${p}scope]:checked`) || {}).value !== "sel";
  const colleges = $$(`input[name=${p}col]:checked`).map(i => i.value);
  if (!forms.length) return "اختر استمارة واحدة على الأقل.";
  if (!permissions.length) return "اختر صلاحية واحدة على الأقل.";
  if (!all && !colleges.length) return "اختر كلية واحدة على الأقل أو اجعل النطاق «كل الكليات».";
  return { permissions, allColleges: all, colleges: all ? [] : colleges, forms };
}
function secAdmins() {
  const perms = a => a.role === "owner" ? "جميع الصلاحيات" : (a.permissions.length ? a.permissions.map(k => (PERM_L[k] || [k])[0]).join("، ") : '<span class="chip wait">بلا صلاحيات</span>');
  const cols = a => a.colleges ? a.colleges.map(CSHORT).join("، ") : "كل الكليات";
  const fms = a => a.role === "owner" ? "كل الاستمارات" : (Array.isArray(a.forms) && a.forms.length ? (a.forms.length === FORM_L.length ? "كل الاستمارات" : a.forms.map(formName).join("، ")) : formName(a.form));
  const rows = (ADM.d.admins || []).map(a => {
    const own = a.role === "owner", editing = ADM.editId === a.id;
    return `<tr><td class="who"><b>${esc(a.name)}</b>${own ? '<span class="own">المالك</span>' : ""}<small>${esc(a.email)}</small></td><td>${esc(fms(a))}</td><td>${perms(a)}</td><td>${esc(cols(a))}</td>
      <td class="act">${own ? "" : `<button class="btn ghost sm" type="button" data-edit="${esc(a.id)}">${editing ? "إغلاق" : "تعديل"}</button><button class="btn ghost sm" type="button" data-rm="${esc(a.id)}">إزالة</button>`}</td></tr>` +
      (editing ? `<tr class="ed"><td colspan="5">${grantForm("e", a)}<div class="amsg" id="eM" role="status"></div><button class="btn sm" type="button" id="eSave" data-id="${esc(a.id)}">حفظ التعديلات</button></td></tr>` : "");
  }).join("");
  $("#admSec").innerHTML = `<div class="adm-tw"><table class="adm-tbl"><thead><tr><th>المسؤول</th><th>الاستمارات</th><th>الصلاحيات</th><th>الكليات</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` +
    `<div class="adm-card"><h3>إضافة مسؤول</h3><p class="sub">يجب أن يكون للشخص حساب في الموقع.</p>
      <div class="af adm-narrow"><label for="adE">بريد الحساب</label><input id="adE" type="email" dir="ltr" autocomplete="off" maxlength="120"></div>
      ${grantForm("n", { permissions: [], colleges: null, forms: [FORM] })}
      <div class="amsg" id="adM" role="status"></div><button class="btn" id="adB" type="button">إضافة مسؤول</button></div>`;
  bindGrant("n"); if (ADM.editId) bindGrant("e");
  $("#adB").onclick = async () => {
    const e = $("#adE").value.trim(), g = readGrantForm("n"); aMsg("adM", "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { aMsg("adM", "أدخل بريدًا صحيحًا."); return; }
    if (typeof g === "string") { aMsg("adM", g); return; }
    const b = $("#adB"); b.disabled = true;
    const r = await post(Object.assign({ action: "form_addadmin", email: e }, g)); if (!r) return;
    b.disabled = false;
    if (okRes(r)) { ADM.d.admins = r.j.admins || []; admFlash("adM", "تمت الإضافة.", true); renderAdminPage($("#app")); return; }
    aMsg("adM", r.j && r.j.error === "need_migration" ? "لتفعيل أكثر من استمارة لمسؤول واحد، شغّل تحديث supabase.sql في Supabase أولًا." : r.status === 404 ? "لا يوجد حساب بهذا البريد. اطلب منه إنشاء حساب أولًا." : r.status === 409 ? "هذا الحساب مسؤول بالفعل. استخدم «تعديل»." : r.status === 403 ? "هذا الإجراء للمالك فقط." : "تعذر التنفيذ. حاول مرة أخرى.");
  };
  $$("[data-edit]").forEach(b => b.onclick = () => { ADM.editId = ADM.editId === b.dataset.edit ? "" : b.dataset.edit; secAdmins(); });
  const es = $("#eSave"); if (es) es.onclick = async () => {
    const g = readGrantForm("e"); aMsg("eM", "");
    if (typeof g === "string") { aMsg("eM", g); return; }
    es.disabled = true;
    const r = await post(Object.assign({ action: "form_updateadmin", id: es.dataset.id }, g)); if (!r) return;
    es.disabled = false;
    if (okRes(r)) { ADM.d.admins = r.j.admins || []; ADM.editId = ""; renderAdminPage($("#app")); return; }
    aMsg("eM", r.j && r.j.error === "need_migration" ? "لتفعيل أكثر من استمارة لمسؤول واحد، شغّل تحديث supabase.sql في Supabase أولًا." : r.status === 404 ? "لم يعد هذا الحساب مسؤولًا." : "تعذر الحفظ. حاول مرة أخرى.");
  };
  $$("[data-rm]").forEach(b => b.onclick = async () => {
    if (!confirm("إزالة صلاحية المسؤول من هذا الحساب؟")) return;
    b.disabled = true; const r = await post({ action: "form_removeadmin", id: b.dataset.rm }); if (!r) return;
    if (okRes(r)) { ADM.d.admins = r.j.admins || []; ADM.editId = ""; renderAdminPage($("#app")); return; }
    b.disabled = false; aMsg("adM", "تعذر التنفيذ. حاول مرة أخرى.");
  });
}

/* --- 9. سجل النشاط (للمالك فقط) --- */
const LOG_CATS = [["", "كل الأنشطة"], ["accounts", "الحسابات"], ["form", "الاستمارة"], ["requests", "طلبات التعديل"], ["admin", "الإدارة"]];
const LOG_L = {
  signup: ["أنشأ حسابًا", "ok"], login: ["سجّل الدخول", ""], login_failed: ["محاولة دخول فاشلة", "no"], logout: ["سجّل الخروج", ""], profile_update: ["عدّل بيانات حسابه", ""],
  form_ack: ["اطّلع على تنبيه الإرسال لمرة واحدة", ""], form_submit: ["أرسل الاستمارة", "ok"], form_edit: ["عدّل استمارته المرسلة", "ok"],
  edit_request: ["أرسل طلب تعديل", "wait"], edit_cancel: ["ألغى طلب التعديل", ""], edit_decide: ["قرّر في طلب تعديل", ""],
  user_view: ["اطّلع على بيانات مستخدم", ""], person_act: ["إجراء إداري على مستخدم", ""], admin_login: ["دخل لوحة الإدارة", ""], admin_login_failed: ["محاولة دخول فاشلة للوحة الإدارة", "no"], admin_logout: ["خرج من لوحة الإدارة", ""],
  settings_update: ["غيّر حالة الاستمارة", ""], admin_add: ["أضاف مسؤولًا", "ok"], admin_update: ["عدّل صلاحيات مسؤول", ""], admin_remove: ["أزال مسؤولًا", "no"], password_reset: ["أعاد تعيين كلمة مرور مستخدم", ""]
};
const logWhen = t => { try { return new Date(t).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "medium", timeZone: "Africa/Cairo" }); } catch (e) { return String(t || ""); } };
const logWho = p => p && (p.name || p.email) ? `<div class="who"><b>${esc(p.name || p.email)}</b>${p.name && p.email ? `<small>${esc(p.email)}</small>` : ""}</div>` : "—";
function logNote(x) {
  const d = x.detail || {}, fp = d.form ? "[" + formName(d.form) + "] " : "";
  switch (x.action) {
    case "person_act": return fp + (({ delete_form: "حذف الاستمارة", grant_edit: "منح تعديل للاستمارة", edit_name: "تعديل الاسم", edit_nid: "تعديل الرقم القومي" })[d.act] || "");
    case "edit_decide": return fp + (d.decision === "approve" ? "موافقة" : "رفض") + (d.note ? " — " + d.note : "");
    case "edit_request": return fp + (d.reason || "");
    case "settings_update": return fp + (d.state === "open" ? "مفتوحة" : "مغلقة") + (d.closeAt ? " · إغلاق تلقائي: " + logWhen(d.closeAt) : "") + (d.message ? " · " + d.message : "");
    case "admin_add": case "admin_update": return (Array.isArray(d.forms) && d.forms.length ? d.forms.map(formName).join("، ") + " · " : (d.form ? formName(d.form) + " · " : "")) + ((d.permissions || []).map(k => (PERM_L[k] || [k])[0]).join("، ") || "بلا صلاحيات") + " · " + (Array.isArray(d.colleges) ? d.colleges.map(CSHORT).join("، ") : "كل الكليات");
    case "profile_update": return [d.name && "الاسم", d.password && "كلمة المرور"].filter(Boolean).join("، ");
    case "form_ack": return d.mode === "edit" ? "تعديل واحد مسموح" : "إرسال أول";
    case "form_submit": case "form_edit": return fp + (d.fields ? d.fields + " إجابة" : "");
    default: return fp.trim();
  }
}
async function loadLogs(reset) {
  if (LOG.busy) return;
  LOG.busy = true; LOG.err = ""; if (reset) { LOG.rows = []; LOG.more = false; } drawLogs();
  const before = reset || !LOG.rows.length ? "" : LOG.rows[LOG.rows.length - 1].id;
  const r = await post({ action: "form_logs", category: LOG.cat, q: LOG.q, before }); LOG.busy = false;
  if (!r) return;
  if (okRes(r)) { LOG.rows = LOG.rows.concat(r.j.logs || []); LOG.more = !!r.j.more; }
  else LOG.err = r.status === 200 && r.j && r.j.error === "no_table" ? "no_table" : "fail";
  if (ADM.sec === "logs") drawLogs();
}
function drawLogs() {
  const b = $("#logBody"); if (!b) return;
  if (LOG.err === "no_table") { b.innerHTML = '<div class="adm-note">سجل النشاط غير مفعّل بعد: شغّل ملف supabase.sql مرة أخرى في Supabase (SQL Editor) لإنشاء جدول activity_logs.</div>'; return; }
  if (LOG.err) { b.innerHTML = '<p class="amsg">تعذر تحميل السجل. حاول مرة أخرى.</p>'; return; }
  if (LOG.busy && !LOG.rows.length) { b.innerHTML = '<p class="hint">جارٍ التحميل…</p>'; return; }
  if (!LOG.rows.length) { b.innerHTML = '<p class="adm-clear">لا توجد أنشطة مسجّلة بعد.</p>'; return; }
  const rows = LOG.rows.map(x => {
    const l = LOG_L[x.action] || [x.action, ""];
    return `<tr><td class="tm">${esc(logWhen(x.at))}</td><td>${logWho(x.actor)}</td><td><span class="chip ${l[1]}">${esc(l[0])}</span></td><td>${logWho(x.target)}</td><td class="nt">${esc(logNote(x))}</td><td class="ip">${esc(x.ip)}</td></tr>`;
  }).join("");
  b.innerHTML = `<div class="adm-tw"><table class="adm-tbl adm-lg"><thead><tr><th>الوقت</th><th>المنفّذ</th><th>النشاط</th><th>المعنيّ</th><th>تفاصيل</th><th>IP</th></tr></thead><tbody>${rows}</tbody></table></div>` +
    (LOG.more ? `<button type="button" class="btn ghost" id="logMore"${LOG.busy ? " disabled" : ""}>عرض المزيد</button>` : "");
  const m = $("#logMore"); if (m) m.onclick = () => loadLogs(false);
}
function secLogs() {
  $("#admSec").innerHTML = `<div class="adm-note">يسجّل الموقع كل ما يحدث: إنشاء الحسابات وتسجيل الدخول والخروج، وإرسال الاستمارات وتعديلها، وطلبات التعديل وقراراتها، وإجراءات المسؤولين. لا تُحفظ كلمات المرور ولا إجابات الاستمارة في السجل.</div>
    <div class="adm-lf"><select id="logCat" aria-label="نوع النشاط">${LOG_CATS.map(c => `<option value="${c[0]}"${c[0] === LOG.cat ? " selected" : ""}>${c[1]}</option>`).join("")}</select>
    <input id="logQ" type="search" dir="ltr" maxlength="60" placeholder="بحث بالبريد الإلكتروني" value="${esc(LOG.q)}">
    <button type="button" class="btn" id="logGo">بحث</button><button type="button" class="btn ghost" id="logRef">تحديث</button></div><div id="logBody"></div>`;
  const go = () => { LOG.cat = $("#logCat").value; LOG.q = $("#logQ").value.trim(); loadLogs(true); };
  $("#logCat").onchange = go; $("#logGo").onclick = go; $("#logRef").onclick = go;
  $("#logQ").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); go(); } };
  loadLogs(true);
}
