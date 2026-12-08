"use strict";
/* Admin console for the labs / faculty forms: overview, records (search, filter, CSV, actions), edit requests, open/close. */
const ADM = { d: null, tab: "over", q: "", col: "", open: "", err: "" };

async function post(body) {
  const r = await api("/api/forms", Object.assign({ form: FORM }, body));
  if (r.status === 401) { ADM.d = null; location.href = "/staff/#admin"; return null; } // the admin session ended: sign in again
  return r;
}
async function loadAdmin() {
  const r = await api("/api/forms?action=admin&form=" + FORM);
  if (r.status === 200 && r.j && r.j.ok) { ADM.d = r.j; ADM.err = ""; }
  else { ADM.d = null; ADM.err = r.status === 403 ? "لا تملك صلاحية عرض البيانات." : r.status === 401 ? "login" : "تعذر تحميل البيانات."; }
}
const has = p => !!(ADM.d && ADM.d.me.permissions.includes(p));
function download(name, type, content) {
  try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (e) { /* ignore */ }
}
function csvOf(def, list) {
  const qs = allQs(def), Q = s => { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ["الاسم", "البريد", "تاريخ الإرسال", "آخر تحديث", ...qs.map(q => q.label)];
  const rows = list.map(e => [e.name, e.email, fmtDate(e.createdAt), fmtDate(e.updatedAt), ...qs.map(q => { const v = e.a[q.id]; return v == null ? "" : Array.isArray(v) ? v.join(" | ") : v; })]);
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
function bars(rows, base) {
  if (!rows.length) return '<div class="none">لا توجد بيانات.</div>';
  const mx = Math.max(...rows.map(r => r[1]), 1);
  return '<div class="hb">' + rows.map(r => `<div class="hb-r"><span class="hb-l">${esc(CSHORT(r[0]))}</span><span class="hb-t"><i style="width:${Math.round(r[1] / mx * 100)}%"></i></span><b>${r[1]}</b></div>`).join("") + "</div>";
}

/* ---------- views ---------- */
function admOverview() {
  const d = ADM.d, en = d.entries, pend = d.requests.filter(x => x.status === "pending").length;
  const people = new Set(en.map(e => e.userId)).size;
  const colleges = new Set(en.map(entryCollege).filter(Boolean)).size;
  const kp = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  const stats = (d.def.stats || []).map(id => { const q = qById(d.def, id); return q ? `<figure class="fig"><h3>${esc(q.label)}</h3>${bars(tally(en, id))}</figure>` : ""; }).join("");
  return `<div class="kpis">${kp(en.length, d.def.multi ? "معمل مسجّل" : "استمارة مرسلة")}${kp(people, "مستخدم")}${kp(colleges, "كلية")}${has("requests") ? kp(pend, "طلب تعديل معلّق") : ""}</div>
   <div class="grid2">${stats}</div>`;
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
  if (!ADM.d) { box.innerHTML = `<section class="band"><div class="container"><h1>لوحة الإدارة</h1></div></section><div class="container"><p class="amsg" style="display:block;margin-top:30px">${esc(ADM.err || "جارٍ التحميل…")}</p></div>`; return; }
  const d = ADM.d, pend = d.requests.filter(x => x.status === "pending").length;
  const tabs = [["over", "نظرة عامة", true], ["rec", "السجلات", true], ["req", "طلبات التعديل" + (pend ? " (" + pend + ")" : ""), has("requests")], ["set", "الفتح والإغلاق", has("settings")]].filter(t => t[2]);
  if (!tabs.some(t => t[0] === ADM.tab)) ADM.tab = "over";
  const body = ADM.tab === "over" ? admOverview() : ADM.tab === "rec" ? admRecords() : ADM.tab === "req" ? admRequests() : admSettings();
  const sc = d.me.colleges ? `<div class="adm-note">تظهر لك بيانات الكليات المسموح بها فقط: ${esc(d.me.colleges.map(CSHORT).join("، "))}.</div>` : "";
  box.innerHTML = `<section class="band"><div class="container"><h1>إدارة: ${esc(d.def.title)}</h1></div></section>
   <div class="container admwrap"><div class="admtabs">${tabs.map(t => `<button type="button" class="${t[0] === ADM.tab ? "on" : ""}" data-tab="${t[0]}">${t[1]}</button>`).join("")}<a href="#" class="admback">← العودة للاستمارة</a></div>${sc}<div id="admBody">${body}</div></div>`;
  $$("[data-tab]", box).forEach(b => b.onclick = () => { ADM.tab = b.dataset.tab; renderAdminPage(box); });
  bindAdmin(box);
}
function bindAdmin(box) {
  const redraw = async msg => { await loadAdmin(); renderAdminPage(box); if (msg) { const m = $("#dM") || $("#reqM") || $("#sM"); if (m) { m.textContent = msg; m.classList.add("ok"); } } };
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
