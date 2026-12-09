"use strict";
/* Admin console for the labs / faculty forms: overview, records (search, filter, CSV, actions), edit requests, open/close. */
const ADM = { d: null, tab: "over", q: "", col: "", open: "", err: "", own: "" };

async function post(body) {
  const r = await api("/api/forms", Object.assign({ form: FORM }, body));
  if (r.status === 401) { ADM.d = null; location.href = "/staff/#admin"; return null; } // the admin session ended: sign in again
  return r;
}
async function loadAdmin() {
  const r = await api("/api/forms?action=admin&form=" + FORM);
  if (r.status === 200 && r.j && r.j.ok) { ADM.d = r.j; ADM.err = ""; }
  else if (r.status === 403 && r.j && r.j.error === "forbidden_form") { ADM.d = null; ADM.err = "forbidden"; ADM.own = r.j.form || ""; }
  else { ADM.d = null; ADM.err = r.status === 403 ? "لا تملك صلاحية عرض البيانات." : r.status === 401 ? "login" : "تعذر تحميل البيانات."; }
}
const has = p => !!(ADM.d && ADM.d.me.permissions.includes(p));
function download(name, type, content) {
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (e) { /* ignore */ }
}
function csvOf(def, list) {
  const qs = allQs(def), Q = s => { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ["الاسم", "البريد", "تاريخ الإرسال", "آخر تحديث", ...qs.map(q => q.label)];
  const rows = list.map(e => [e.name, e.email, fmtDate(e.createdAt), fmtDate(e.updatedAt), ...qs.map(q => { const v = e.a[q.id]; return v == null ? "" : fmtVal(q, v).replace(/\n/g, " | "); })]);
  return "﻿" + [head, ...rows].map(r => r.map(Q).join(",")).join("\n");
}
const entryTitle = e => String(e.a[ADM.d.def.entryNameKey] || e.name || "—");
const entryCollege = e => e.a[ADM.d.def.collegeKey] || "";
function filtered() {
  const q = ADM.q.trim().toLowerCase();
  return ADM.d.entries.filter(e => (!ADM.col || entryCollege(e) === ADM.col) && (!q || (e.name + " " + e.email + " " + entryTitle(e)).toLowerCase().includes(q)));
}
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
function cols(ent) {
  if (!ent.length) return '<div class="none">لا توجد بيانات كافية.</div>';
  const max = Math.max(1, ...ent.map(e => e[1])), top = ent.reduce((b, e, i) => e[1] > ent[b][1] ? i : b, 0);
  return `<div class="cols">${ent.map(([l, n], i) => `<div class="col" title="${esc(l)}: ${n}"><b>${n}</b><i class="${i === top && n > 0 ? "top" : ""}" style="height:${n / max * 82}%"></i></div>`).join("")}</div><div class="collab">${ent.map(e => `<span>${esc(e[0])}</span>`).join("")}</div>`;
}
const fig = (t, s, body, cls = "") => `<figure class="fig ${cls}" style="margin:0"><h3>${t}</h3><p class="sub">${s}</p>${body}</figure>`;
const sh = t => `<div class="sh"><h2>${t}</h2></div>`;
const scoped = () => ADM.col ? ADM.d.entries.filter(e => entryCollege(e) === ADM.col) : ADM.d.entries;
// numeric value of the form's headline metric (a "repeat" answer stores {n,items}; older answers are plain numbers)
function metricOf(e) { const m = ADM.d.def.metric; if (!m) return null; const v = e.a[m.id]; const n = v && typeof v === "object" ? +v.n : +v; return isFinite(n) && v != null && v !== "" ? n : null; }
function tallyEnt(en, q) {
  const rows = tally(en, q.id); if (q.opts && q.opts.length) { const o = q.opts.map(x => String(x)); rows.sort((a, b) => (o.indexOf(a[0]) < 0 ? 99 : o.indexOf(a[0])) - (o.indexOf(b[0]) < 0 ? 99 : o.indexOf(b[0])) || b[1] - a[1]); }
  return rows;
}
const isSingle = q => q.type === "select" || q.type === "radio";
function questionFig(en, q) {
  const rows = tally(en, q.id), answered = en.filter(e => e.a[q.id] != null && e.a[q.id] !== "" && !(Array.isArray(e.a[q.id]) && !e.a[q.id].length)).length;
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
    const r = tally(en, id)[0]; if (!r) return;
    const base = en.filter(e => e.a[id] != null && e.a[id] !== "" && !(Array.isArray(e.a[id]) && !e.a[id].length)).length || 1;
    if (isSingle(q) || r[1] / base >= 0.4) out.push(`${esc(q.label.replace(/[؟?]\s*$/, ""))}: الأعلى <b>${esc(r[0])}</b> (${P(r[1] / base)}).`);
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
   <div class="grid2" style="margin-top:20px">${fig("توزيع الأعضاء حسب العدد", "عدد الأعضاء في كل فئة", cols(dist))}${ADM.col ? "" : fig("حسب الكلية", "عدد الأعضاء والإجمالي والمتوسط", `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>الكلية</th><th>الأعضاء</th><th>الإجمالي</th><th>المتوسط</th></tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`;
}
function timeline(en) {
  const m = new Map(); en.forEach(e => { const k = String(e.createdAt || "").slice(0, 10); if (k) m.set(k, (m.get(k) || 0) + 1); });
  const ent = [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-14).map(([k, v]) => [k.slice(8) + "/" + k.slice(5, 7), v]);
  return ent.length > 1 ? fig("الإرسال عبر الزمن", "عدد الاستمارات المرسلة يوميًّا (آخر 14 يوم نشاط)", cols(ent), "wide") : "";
}

/* ---------- views ---------- */
function admOverview() {
  const d = ADM.d, all = d.entries, en = scoped(), pend = d.requests.filter(x => x.status === "pending").length;
  if (!all.length) return `<div class="empty"><h2>لا توجد استجابات بعد</h2><p>ستظهر المؤشرات والرسوم هنا بمجرد إرسال أول استمارة.</p></div>`;
  const people = new Set(en.map(e => e.userId)).size, cs = tally(all, d.def.collegeKey);
  const kp = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const tile = (c, n, on) => `<button type="button" class="tile${on ? " on" : ""}" data-col="${esc(c)}"${on ? ' aria-pressed="true"' : ' aria-pressed="false"'}><span class="ti">${c ? "🏛️" : "📈"}</span><b>${esc(c ? CSHORT(c) : "التحليل العام")}</b><small>${n}</small></button>`;
  const groups = (d.def.groups || []).map(g => {
    const figs = g.ids.map(id => qById(d.def, id)).filter(Boolean).map(q => questionFig(en, q)).join("");
    return figs ? sh(esc(g.t)) + `<div class="grid2">${figs}</div>` : "";
  }).join("");
  const ins = insightsList(en);
  return `<div class="adm-tools"><p class="src">${ADM.col ? "التحليل مقتصر على: <b>" + esc(ADM.col) + "</b>" : "التحليل يشمل كل الكليات"}</p><button type="button" class="btn ghost sm" id="prt">طباعة / حفظ PDF</button></div>
   <div class="tiles">${tile("", all.length, !ADM.col)}${cs.map(([c, n]) => tile(c, n, ADM.col === c)).join("")}</div>
   <div class="kpis">${kp(en.length, d.def.multi ? "معمل مسجّل" : "استمارة مرسلة")}${kp(people, "مستخدم")}${kp(new Set(en.map(entryCollege).filter(Boolean)).size, "كلية")}${has("requests") ? kp(pend, "طلب تعديل معلّق") : ""}</div>
   ${ins.length ? sh("قراءة سريعة") + `<ol class="ins">${ins.map(t => `<li>${t}</li>`).join("")}</ol>` : ""}
   ${metricBlock(en)}
   ${sh("التوزيع المؤسسي")}<div class="grid2">${ADM.col ? "" : fig("حسب الكلية", "عدد " + (d.def.multi ? "المعامل" : "الاستمارات") + " ونسبتها", hbars(cs, all.length, 12), "wide")}${timeline(en)}</div>
   ${groups}`;
}
function admRecords() {
  const d = ADM.d, list = filtered(), cols = [...new Set(d.entries.map(entryCollege).filter(Boolean))].sort();
  const rows = list.slice(0, 300).map(e => `<tr data-open="${e.id}"><td>${esc(entryTitle(e))}</td>${d.def.multi ? `<td>${esc(e.name)}</td>` : ""}<td>${esc(CSHORT(entryCollege(e)) || "—")}</td><td>${esc(fmtDate(e.updatedAt))}</td></tr>`).join("");
  return `<div class="adm-card"><div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
    <input id="aq" type="search" placeholder="بحث بالاسم أو البريد…" value="${esc(ADM.q)}" style="flex:1;min-width:180px">
    <select id="ac"><option value="">كل الكليات</option>${cols.map(c => `<option${c === ADM.col ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <button type="button" class="btn sm" id="acsv">تنزيل CSV (${list.length})</button></div>
    <p class="hint">${list.length} سجل${list.length > 300 ? " — يُعرض أول 300 والتنزيل يشمل الكل" : ""}.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>${d.def.multi ? "المعمل" : "الاسم"}</th>${d.def.multi ? "<th>المسجِّل</th>" : ""}<th>الكلية</th><th>آخر تحديث</th></tr></thead><tbody>${rows || '<tr><td colspan="4">لا توجد سجلات.</td></tr>'}</tbody></table></div></div>
    <div id="admDetail"></div>`;
}
function admDetail(id) {
  const d = ADM.d, e = d.entries.find(x => x.id === id); if (!e) return "";
  const open = d.requests.find(x => x.entry === id && (x.status === "pending" || x.status === "approved"));
  return `<div class="adm-card"><h3>${esc(entryTitle(e))}</h3><dl class="adm-dl">
    <div><dt>المسجِّل</dt><dd>${esc(e.name)}</dd></div><div><dt>البريد</dt><dd dir="ltr" style="text-align:right">${esc(e.email)}</dd></div>
    <div><dt>الكلية</dt><dd>${esc(entryCollege(e) || "—")}</dd></div><div><dt>أُرسلت</dt><dd>${esc(fmtDate(e.createdAt))}</dd></div></dl>
    ${has("requests") ? `<div class="row" style="justify-content:flex-start;margin-top:12px;gap:8px">
      <button type="button" class="btn sm" id="dGrant"${open && open.status === "approved" ? " disabled" : ""}>${open && open.status === "approved" ? "التعديل ممنوح بالفعل" : "السماح بتعديل واحد"}</button>
      <button type="button" class="btn ghost sm" id="dDel" style="color:#b3261e">حذف السجل</button></div>` : ""}
    <div class="amsg" id="dM" role="status" style="margin-top:10px"></div></div>
    <div class="adm-card"><h3>الإجابات</h3>${ansHtml(d.def, e.a)}</div>`;
}
function admRequests() {
  const pend = ADM.d.requests.filter(x => x.status === "pending"), done = ADM.d.requests.filter(x => x.status !== "pending").slice(0, 15);
  const item = x => `<div class="adm-rq"><div class="adm-rq-h"><b>${esc(x.name)}</b><span class="hint" dir="ltr">${esc(x.email)}</span>${x.college ? `<span class="col">${esc(CSHORT(x.college))}</span>` : ""}</div>
    ${ADM.d.def.multi ? `<div class="hint">${esc(x.title)}</div>` : ""}<div class="why">${esc(x.reason)}</div><div class="hint">${esc(fmtDate(x.createdAt))}</div>
    <input type="text" id="nt${x.id}" maxlength="300" placeholder="ملاحظة للمستخدم (اختياري)">
    <div class="row" style="justify-content:flex-start;gap:8px"><button type="button" class="btn sm" data-dec="approve" data-id="${x.id}">موافقة (تعديل واحد)</button><button type="button" class="btn ghost sm" data-dec="reject" data-id="${x.id}">رفض</button></div></div>`;
  const dn = x => { const st = REQ_ST[x.status] || [x.status, ""]; return `<div class="adm-rq"><div class="adm-rq-h"><b>${esc(x.name)}</b><span class="chip ${st[1]}">${esc(st[0])}</span></div><div class="hint">${esc(fmtDate(x.decidedAt || x.createdAt))}${x.note ? " — " + esc(x.note) : ""}</div></div>`; };
  return `<div class="adm-card"><h3>بانتظار قرارك</h3><p class="sub">${pend.length ? pend.length + " طلب" : "لا توجد طلبات معلّقة."}</p>${pend.map(item).join("")}<div class="amsg" id="reqM" role="status"></div></div>
   ${done.length ? `<div class="adm-card"><h3>آخر القرارات</h3>${done.map(dn).join("")}</div>` : ""}`;
}
function admSettings() {
  const s = ADM.d.settings;
  return `<div class="adm-card"><h3>فتح الاستمارة وإغلاقها</h3><p class="sub">الحالة الحالية: <b>${s.open ? "مفتوحة" : "مغلقة"}</b></p>
   <div class="af"><label for="sSt">الحالة</label><select id="sSt"><option value="open"${s.state === "open" ? " selected" : ""}>مفتوحة</option><option value="closed"${s.state === "closed" ? " selected" : ""}>مغلقة</option></select></div>
   <div class="af"><label for="sAt">إغلاق تلقائي في (توقيت القاهرة، اختياري)</label><input id="sAt" type="datetime-local" value="${esc(s.closeAtLocal || "")}"></div>
   <div class="af"><label for="sMs">رسالة الإغلاق</label><input id="sMs" type="text" maxlength="500" value="${esc(s.message || "")}"></div>
   <div class="amsg" id="sM" role="status"></div><button type="button" class="btn" id="sSave">حفظ</button></div>`;
}

function renderAdminPage(box) {
  if (ADM.err === "login") { box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><div class="done-box" style="margin-top:30px"><h2>سجّل الدخول بحساب إداري</h2><p class="lead">لوحة الإدارة متاحة للمسؤولين فقط.</p><a class="btn" href="/#login" id="admLogin">تسجيل الدخول</a></div></div>`; $("#admLogin").onclick = () => { try { sessionStorage.setItem("bnu_back", location.pathname + "#admin"); } catch (e) { /* ignore */ } }; return; }
  if (ADM.err === "forbidden") { const to = ADM.own === "all" ? "/#admin" : (ADM.own === "staff" ? "/staff/" : "/" + ADM.own + "/") + "#admin"; box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><div class="done-box" style="margin-top:30px"><h2>هذه اللوحة ليست ضمن صلاحياتك</h2><p class="lead">حسابك مُسند إلى استمارة أخرى.</p><a class="btn" href="${to}">فتح لوحتي</a></div></div>`; return; }
  if (!ADM.d) { box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><p class="amsg" style="display:block;margin-top:30px">${esc(ADM.err || "جارٍ التحميل…")}</p></div>`; return; }
  const d = ADM.d, pend = d.requests.filter(x => x.status === "pending").length;
  const tabs = [["over", "نظرة عامة", true], ["rec", "السجلات", true], ["req", "طلبات التعديل" + (pend ? " (" + pend + ")" : ""), has("requests")], ["set", "الفتح والإغلاق", has("settings")]].filter(t => t[2]);
  if (!tabs.some(t => t[0] === ADM.tab)) ADM.tab = "over";
  const body = ADM.tab === "over" ? admOverview() : ADM.tab === "rec" ? admRecords() : ADM.tab === "req" ? admRequests() : admSettings();
  const sc = d.me.colleges ? `<div class="adm-note">تظهر لك بيانات الكليات المسموح بها فقط: ${esc(d.me.colleges.map(CSHORT).join("، "))}.</div>` : "";
  box.innerHTML = `<section class="band"><div class="container"><h1>إدارة: ${esc(d.def.title)}</h1></div></section>
   <div class="container admwrap"><div class="admtabs">${tabs.map(t => `<button type="button" class="${t[0] === ADM.tab ? "on" : ""}" data-tab="${t[0]}">${t[1]}</button>`).join("")}<a href="#" class="admback">← العودة للاستمارة</a>${ADM_FORM === "all" ? '<a href="/#admin" class="admback">تبديل الاستمارة</a>' : ""}</div>${sc}<div id="admBody">${body}</div></div>`;
  $$("[data-tab]", box).forEach(b => b.onclick = () => { ADM.tab = b.dataset.tab; renderAdminPage(box); });
  bindAdmin(box);
}
function bindAdmin(box) {
  const redraw = async msg => { await loadAdmin(); renderAdminPage(box); if (msg) { const m = $("#dM") || $("#reqM") || $("#sM"); if (m) { m.textContent = msg; m.classList.add("ok"); } } };
  if (ADM.tab === "over") {
    $$("[data-col]", box).forEach(b => b.onclick = () => { ADM.col = b.dataset.col; renderAdminPage(box); });
    const pb = $("#prt"); if (pb) pb.onclick = () => window.print();
  }
  if (ADM.tab === "rec") {
    $("#aq").oninput = e => { ADM.q = e.target.value; const pos = e.target.selectionStart; renderAdminPage(box); const n = $("#aq"); n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } };
    $("#ac").onchange = e => { ADM.col = e.target.value; renderAdminPage(box); };
    $("#acsv").onclick = () => download("records-" + FORM + ".csv", "text/csv;charset=utf-8", csvOf(ADM.d.def, filtered()));
    $$("[data-open]", box).forEach(r => r.onclick = () => {
      ADM.open = r.dataset.open; $("#admDetail").innerHTML = admDetail(ADM.open); $("#admDetail").scrollIntoView({ behavior: "smooth" }); bindDetail(box, redraw);
    });
    if (ADM.open && ADM.d.entries.some(e => e.id === ADM.open)) { $("#admDetail").innerHTML = admDetail(ADM.open); bindDetail(box, redraw); }
  }
  if (ADM.tab === "req") $$("[data-dec]", box).forEach(b => b.onclick = async () => {
    $$("[data-dec]", box).forEach(x => x.disabled = true);
    const r = await post({ action: "form_decide", id: b.dataset.id, decision: b.dataset.dec, note: (($("#nt" + b.dataset.id) || {}).value || "").trim() }); if (!r) return;
    if (r.status === 200 && r.j && r.j.ok) { await redraw(b.dataset.dec === "approve" ? "تمت الموافقة: للمستخدم تعديل واحد." : "تم تسجيل القرار."); return; }
    if (r.status === 409) { await redraw(); return; }
    $$("[data-dec]", box).forEach(x => x.disabled = false); aMsg("reqM", r.status === 403 ? "لا تملك صلاحية هذا الإجراء." : "تعذر تنفيذ القرار.");
  });
  if (ADM.tab === "set") $("#sSave").onclick = async () => {
    const r = await post({ action: "form_settings", state: $("#sSt").value, closeAtLocal: $("#sAt").value, message: $("#sMs").value.trim() }); if (!r) return;
    if (r.status === 200 && r.j && r.j.ok) { await redraw("تم الحفظ."); return; }
    aMsg("sM", r.status === 403 ? "لا تملك صلاحية تغيير الإعدادات." : "تعذر الحفظ.");
  };
}
function bindDetail(box, redraw) {
  const g = $("#dGrant"), del = $("#dDel");
  if (g) g.onclick = async () => { g.disabled = true; const r = await post({ action: "form_grant", entry: ADM.open }); if (!r) return; if (r.status === 200 && r.j && r.j.ok) { await redraw("تم السماح للمستخدم بتعديل واحد."); } else { g.disabled = false; aMsg("dM", "تعذر تنفيذ الإجراء."); } };
  if (del) del.onclick = async () => {
    if (!confirm("حذف هذا السجل نهائيًّا؟ لا يمكن التراجع، وسيستطيع المستخدم إرسال استمارة جديدة.")) return;
    const r = await post({ action: "form_delete", entry: ADM.open }); if (!r) return;
    if (r.status === 200 && r.j && r.j.ok) { ADM.open = ""; await redraw(); } else aMsg("dM", "تعذر الحذف.");
  };
}
