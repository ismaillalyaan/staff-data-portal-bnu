"use strict";
/* The labs / faculty form pages: landing (my entries), the multi-step form, and edit requests. */
let DEF = null, MINE = null;
const REQ_ST = { pending: ["قيد المراجعة", "wait"], approved: ["موافق عليه", "ok"], rejected: ["مرفوض", "no"], used: ["استُخدم", ""] };

async function loadDef() {
  const r = await api("/api/forms?action=def&form=" + FORM);
  DEF = r.status === 200 && r.j && r.j.def ? r.j.def : null;
}
async function loadMineData() {
  if (!USER) { MINE = null; return; }
  const r = await api("/api/forms?action=me&form=" + FORM);
  if (r.status === 200 && r.j && r.j.ok) MINE = r.j;
  else { MINE = null; if (r.status === 401) { USER = null; renderChrome(); } }
}
const allQs = def => def.sections.flatMap(s => s.qs);
const qById = (def, id) => allQs(def).find(q => q.id === String(id));
// one answer as plain text (lines separated by \n); also used by the CSV export
function fmtVal(q, v, a) {
  if (q.type === "group") return v && typeof v === "object" ? q.fields.filter(f => v[f.k]).map(f => f.label + ": " + v[f.k]).join("\n") : String(v || "");
  if (q.type === "repeat") {
    if (!v || typeof v !== "object") return String(v || "");
    return ["العدد: " + v.n].concat((v.items || []).map((it, i) => (i + 1) + ") " + q.fields.map(f => it[f.k]).filter(Boolean).join(" — "))).join("\n");
  }
  if (q.groupMap && v) {
    const cat = (a && q.groupKey && a[q.groupKey]) || q.groupMap[v] || "";
    return cat ? cat + "\n(" + v + ")" : String(v);
  }
  return Array.isArray(v) ? v.join("\n") : String(v == null ? "" : v);
}
const titleHtml = () => `<h1>${esc(DEF.title)}</h1>` + (DEF.subtitle || []).map(x => `<p class="band-sub">${esc(x)}</p>`).join("");
// the answers as a readable list (only questions the person actually answered)
function ansHtml(def, a) {
  const rows = allQs(def).filter(q => a[q.id] != null && a[q.id] !== "" && !(Array.isArray(a[q.id]) && !a[q.id].length));
  if (!rows.length) return '<p class="hint">لا توجد إجابات.</p>';
  return '<dl class="ans">' + rows.map(q => `<div><dt>${esc(q.label)}</dt><dd>${esc(fmtVal(q, a[q.id], a)).replace(/\n/g, "<br>")}</dd></div>`).join("") + "</dl>";
}

/* ---------- landing: introduction and my entries ---------- */
function renderLanding(box) {
  const closed = MINE && !MINE.status.open;
  const head = `<section class="band"><div class="container">${titleHtml()}</div></section>`;
  const intro = `<div class="formwrap"><p class="lead">${esc(DEF.intro)}</p>`;
  if (!USER) {
    box.innerHTML = head + `<div class="container">${intro}<div class="done-box"><h2>سجّل الدخول للبدء</h2><p class="lead">الاستمارة تُحفظ في حسابك. إن كان لديك حساب في أي استمارة أخرى على المنصة فهو نفسه هنا.</p>
      <div class="row" style="justify-content:flex-start"><a class="btn" href="#login" id="goLogin">تسجيل الدخول</a><a class="btn ghost" href="#signup" id="goSignup">إنشاء حساب</a></div></div></div></div>`;
    const keep = () => { try { sessionStorage.setItem("bnu_back", location.pathname); } catch (e) { /* ignore */ } };
    $("#goLogin").onclick = keep; $("#goSignup").onclick = keep;
    return;
  }
  if (!MINE) { box.innerHTML = head + `<div class="container">${intro}<p class="amsg" style="display:block">تعذر تحميل بياناتك. حدّث الصفحة.</p></div></div>`; return; }
  const list = MINE.entries, canAdd = !closed && (DEF.multi ? list.length < MINE.max : !list.length);
  const entry = e => {
    const title = DEF.multi ? String(e.a[DEF.entryNameKey] || "—") : "استمارتي", ed = e.edit;
    let st = '<span class="chip ok">تم الإرسال</span>', act = "";
    if (ed.state === "pending") st += ' <span class="chip wait">طلب التعديل قيد المراجعة</span>';
    if (ed.state === "approved") st += ' <span class="chip ok">وافق المسؤول على تعديلك</span>';
    if (ed.state === "pending") act = `<button type="button" class="btn ghost sm" data-cancel="${e.id}">إلغاء طلب التعديل</button>`;
    else if (ed.state === "approved") act = closed ? "" : `<a class="btn sm" href="#edit/${e.id}">تعديل الآن (مرة واحدة)</a>`;
    else if (!closed) act = `<button type="button" class="btn ghost sm" data-ask="${e.id}">طلب تعديل</button>`;
    const note = ed.state === "none" && ed.last && ed.last.status === "rejected" ? `<p class="hint">رُفض آخر طلب تعديل${ed.last.note ? ": " + esc(ed.last.note) : "."}</p>` : "";
    return `<div class="ent" data-e="${e.id}"><div class="ent-h"><div><b>${esc(title)}</b>${DEF.multi && e.a[DEF.collegeKey] ? `<small>${esc(e.a[DEF.collegeKey])}</small>` : ""}</div><div>${st}</div></div>
      <p class="hint">آخر تحديث: ${esc(fmtDate(e.updatedAt))}</p>${note}
      <div class="row" style="justify-content:flex-start;gap:8px"><button type="button" class="btn ghost sm" data-view="${e.id}">عرض الإجابات</button>${act}</div>
      <div class="ansbox" id="v${e.id}" hidden>${ansHtml(DEF, e.a)}</div>
      <div class="edask" id="ask${e.id}" hidden><p class="hint">الإرسال مرة واحدة؛ لتعديل أي إجابة اكتب سببًا وانتظر موافقة المسؤول.</p><textarea id="why${e.id}" maxlength="500" rows="3" placeholder="سبب طلب التعديل"></textarea><div class="amsg" id="m${e.id}" role="alert"></div><button type="button" class="btn sm" data-send="${e.id}">إرسال الطلب</button></div></div>`;
  };
  const addBtn = canAdd ? `<a class="btn" href="#form" id="newBtn">${DEF.multi ? (list.length ? "تسجيل معمل آخر" : "تسجيل معمل") : "تعبئة الاستمارة"}</a>` : "";
  const closedBox = closed ? `<div class="asec">${esc(MINE.status.message || "الاستمارة مغلقة حاليًّا.")}</div>` : "";
  box.innerHTML = head + `<div class="container">${intro}${closedBox}
    <div class="done-box"><h2>${DEF.multi ? "المعامل التي سجّلتها" : "حالة استمارتك"}${DEF.multi && list.length ? ` (${list.length})` : ""}</h2>
    ${list.length ? list.map(entry).join("") : `<p class="lead">${closed ? "لم تُرسل أي استمارة." : "لم تُرسل أي استمارة حتى الآن."}</p>`}
    <div class="row" style="justify-content:flex-start;margin-top:14px">${addBtn}${canPreviewForm(FORM) ? '<a class="btn ghost" href="#preview">معاينة الاستمارة (بدون تعبئة)</a>' : ""}${canAdminForm(FORM) ? '<a class="btn ghost" href="#admin">لوحة الإدارة</a>' : ""}</div></div></div></div>`;
  $$("[data-view]", box).forEach(b => b.onclick = () => { const d = $("#v" + b.dataset.view); d.hidden = !d.hidden; b.textContent = d.hidden ? "عرض الإجابات" : "إخفاء الإجابات"; });
  $$("[data-ask]", box).forEach(b => b.onclick = () => { $("#ask" + b.dataset.ask).hidden = false; b.hidden = true; });
  $$("[data-send]", box).forEach(b => b.onclick = async () => {
    const id = b.dataset.send, why = $("#why" + id).value.trim();
    if (why.length < 5) { aMsg("m" + id, REASON.reason); return; }
    b.disabled = true; const r = await api("/api/forms", { action: "request_edit", form: FORM, entry: id, reason: why }); b.disabled = false;
    if (r.status === 200 && r.j && r.j.ok) { await loadMineData(); renderLanding(box); return; }
    if (r.status === 401) { USER = null; route(); return; }
    if (r.status === 409) { await loadMineData(); renderLanding(box); return; }
    aMsg("m" + id, reasonText(r));
  });
  $$("[data-cancel]", box).forEach(b => b.onclick = async () => { b.disabled = true; await api("/api/forms", { action: "cancel_edit", form: FORM, entry: b.dataset.cancel }); await loadMineData(); renderLanding(box); });
}

/* ---------- the form itself ---------- */
function askOnce(host, edit, onBack) {
  const m = document.createElement("div");
  m.className = "modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true");
  const items = edit ? [
    ["وافق المسؤول على طلبك، ويحق لك الآن <b>تعديل واحد فقط</b>.", 1], ["بعد حفظ التعديلات تُقفل الاستمارة من جديد.", 0],
    ["لأي تعديل آخر ستحتاج إلى <b>طلب تعديل جديد</b> وموافقة المسؤول.", 0], ["راجع إجاباتك جيدًا قبل الضغط على «حفظ التعديلات».", 0]
  ] : [
    ["الاستمارة <b>تُرسل مرة واحدة فقط</b>، وبعد الإرسال تُقفل ولا يمكنك تغيير إجاباتك بنفسك.", 1], ["راجع كل إجاباتك جيدًا قبل الضغط على «إرسال».", 0],
    ["إذا احتجت إلى تعديل أي شيء بعد الإرسال فأرسل <b>طلب تعديل</b> مع ذكر السبب وانتظر موافقة المسؤول.", 0], ["كل موافقة تسمح بتعديل واحد فقط.", 0]
  ];
  m.innerHTML = `<div class="modal-card"><h2><span class="mi" aria-hidden="true">!</span><span>${edit ? "لديك تعديل واحد فقط" : "تنبيه مهم قبل أن تبدأ"}</span></h2>
    <ul>${items.map(x => `<li${x[1] ? ' class="em"' : ""}>${x[0]}</li>`).join("")}</ul>
    <label class="modal-ck" for="onceCk"><input type="checkbox" id="onceCk"><span>قرأت التنبيه وأفهم ما جاء فيه.</span></label>
    <div class="modal-act"><button type="button" class="btn" id="onceGo" disabled>متابعة</button><button type="button" class="btn ghost" id="onceBack">رجوع</button></div></div>`;
  host.appendChild(m);
  const ck = $("#onceCk", m), go = $("#onceGo", m);
  ck.onchange = () => { go.disabled = !ck.checked; };
  go.onclick = () => { m.remove(); window.scrollTo(0, 0); };
  $("#onceBack", m).onclick = () => { m.remove(); onBack(); };
  ck.focus();
}

function renderFormPage(box, entryId, preview) {
  const entry = entryId ? MINE.entries.find(e => e.id === entryId) : null;
  const editing = !!entry, freeNav = !!preview || canPreviewForm(FORM);
  const secs = DEF.sections;
  const prevNote = freeNav ? `<div class="adm-note">${preview ? "وضع المعاينة فقط: يمكنك تصفح جميع الأقسام بحرية دون تعبئة الحقول الإلزامية، ولن يتم إرسال أي بيانات." : "لديك صلاحية التصفح الحر: يمكنك التنقل بين الأقسام دون تعبئة الحقول الإلزامية."}</div>` : "";
  box.innerHTML = `<section class="band"><div class="container">${titleHtml()}</div></section>
   <div class="container"><div class="whoami"><span class="wav">${esc(initial(USER.first))}</span><span class="wtx"><b>${esc(USER.name)}</b><small>${esc(USER.email)}</small></span><span class="wst">${preview ? "معاينة الاستمارة" : editing ? "تعديل استمارة مُرسلة" : (DEF.multi ? "تسجيل معمل جديد" : "استمارة جديدة")}</span></div></div>
   <div class="container"><div class="formwrap" id="formwrap">${prevNote}
    <div class="steps" id="steps"></div><div class="bar"><i id="bar"></i></div>
    <form id="f" novalidate></form>
    <div class="hpw" aria-hidden="true"><label for="hp">اترك هذا الحقل فارغًا</label><input id="hp" type="text" tabindex="-1" autocomplete="off"></div>
    <p class="amsg" id="fmsg" role="alert"></p>
    <div class="fnav"><button type="button" class="btn ghost" id="back" hidden>السابق</button><button type="button" class="btn" id="next">التالي</button>${preview ? '<a class="btn ghost" id="send" href="#" hidden>إنهاء المعاينة</a>' : `<button type="button" class="btn" id="send" hidden>${editing ? "حفظ التعديلات" : "إرسال"}</button>`}</div>
    <div id="done" hidden></div>
    <p class="note">الحقول التي تحمل علامة <span class="req">*</span> إلزامية.</p></div></div>`;
  const form = $("#f"), stepsEl = $("#steps"), ALL = [];
  let cur = 0, maxStep = (editing || freeNav) ? secs.length - 1 : 0;

  const field = q => {
    const nm = "q" + q.id, o = q.opts || [];
    switch (q.type) {
      case "text": case "email": case "tel":
        return `<input type="${q.type}" name="${nm}" ${q.type === "tel" ? 'inputmode="tel" dir="ltr" style="text-align:right"' : ""} ${q.type === "email" ? 'dir="ltr" style="text-align:right"' : ""}>`;
      case "number": return `<input type="text" name="${nm}" inputmode="numeric" dir="ltr" style="text-align:right" autocomplete="off">`;
      case "date": return `<input type="date" name="${nm}">`;
      case "textarea": return `<textarea name="${nm}"></textarea>`;
      case "select": return `<select name="${nm}"><option value="">اختر…</option>${o.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select>` +
        (q.groupMap ? `<div class="trl-cat" data-gmap="${esc(q.id)}" hidden></div>` : "");
      case "radio": return o.map(x => `<label class="opt"><input type="radio" name="${nm}" value="${esc(x)}"><span>${esc(x)}</span></label>`).join("");
      case "checks": return o.map(x => `<label class="opt"><input type="checkbox" name="${nm}" value="${esc(x)}"><span>${esc(x)}</span></label>`).join("") +
        (o.includes("أخرى") ? `<input type="text" class="other" name="${nm}_other" placeholder="حدد…" hidden>` : "");
      case "group": return `<div class="grp">${q.fields.map(f => `<div class="sf"><label>${esc(f.label)}</label><input type="text" data-g="${f.k}" maxlength="400"></div>`).join("")}</div>`;
      case "repeat": return `<div class="sf"><label>${esc(q.countLabel || "العدد")}</label><input type="text" inputmode="numeric" dir="ltr" style="text-align:right;max-width:150px" data-rc autocomplete="off" maxlength="3"></div><div class="rep" data-rep></div>`;
      case "multiselect": return `<details class="dd"><summary>اختر من القائمة…</summary><div class="ddlist">${o.map(x => `<label class="opt"><input type="checkbox" name="${nm}" value="${esc(x)}"><span>${esc(x)}</span></label>`).join("")}</div></details>`;
    }
    return "";
  };
  secs.forEach((s, si) => {
    const sec = document.createElement("section"); sec.className = "sec" + (si === 0 ? " on" : "");
    let h = `<h2>القسم ${si + 1} | ${esc(s.title)}</h2>` + (s.intro ? `<p class="intro">${esc(s.intro)}</p>` : "");
    s.qs.forEach(q => {
      q.sec = si; ALL.push(q);
      h += `<div class="q" data-q="${q.id}" ${q.show ? "hidden" : ""}><div class="l"><span class="n"></span>${esc(q.label)}${q.req ? '<span class="req">*</span>' : ""}</div>${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ""}${field(q)}<div class="msg"></div></div>`;
    });
    sec.innerHTML = h; form.appendChild(sec);
  });
  const qEl = q => form.querySelector(`.q[data-q="${q.id}"]`), byKey = k => ALL.find(x => x.id === String(k));
  const names = q => form.querySelectorAll(`[name="q${q.id}"]`);
  const ORD = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
  const readItems = q => [...qEl(q).querySelectorAll("fieldset.repi")].map(fs => { const o = {}; q.fields.forEach(f => { const e = fs.querySelector(`[data-k="${f.k}"]`); o[f.k] = e ? e.value.trim() : ""; }); return o; });
  function drawItems(q, n, keep) { // n sub-forms (البحث الأول ...), keeping what was already typed
    const box = qEl(q).querySelector("[data-rep]"); n = Math.max(0, Math.min(q.max || 30, n | 0));
    box.innerHTML = Array.from({ length: n }, (_, i) => `<fieldset class="repi"><legend>${esc(q.itemLabel || "العنصر")} ${ORD[i] || "رقم " + (i + 1)}</legend>${q.fields.map(f => `<div class="sf"><label>${esc(f.label)}${f.req ? '<span class="req">*</span>' : ""}</label><input type="${f.type === "date" ? "date" : "text"}" data-r="${i}" data-k="${f.k}" maxlength="400" ${f.type === "url" ? 'dir="ltr" style="text-align:right" placeholder="https://"' : ""}></div>`).join("")}</fieldset>`).join("");
    (keep || []).forEach((it, i) => { if (i < n) q.fields.forEach(f => { const e = box.querySelector(`[data-r="${i}"][data-k="${f.k}"]`); if (e && it[f.k] != null) e.value = it[f.k]; }); });
  }
  function val(q) {
    if (q.type === "group") { const o = {}; q.fields.forEach(f => { const e = qEl(q).querySelector(`[data-g="${f.k}"]`), v = e ? e.value.trim() : ""; if (v) o[f.k] = v; }); return Object.keys(o).length ? o : ""; }
    if (q.type === "repeat") { const c = toEn(qEl(q).querySelector("[data-rc]").value).replace(/\D/g, ""); return c === "" ? "" : { n: c, items: readItems(q) }; }
    const els = names(q); if (!els.length) return "";
    const t = els[0];
    if (t.type === "radio") { const c = [...els].find(e => e.checked); return c ? c.value : ""; }
    if (t.type === "checkbox") {
      const v = [...els].filter(e => e.checked).map(e => e.value), ot = form.querySelector(`[name="q${q.id}_other"]`);
      return v.map(x => x === "أخرى" && ot && ot.value.trim() ? "أخرى: " + ot.value.trim() : x);
    }
    return ((t.type === "tel" || t.getAttribute("inputmode") === "numeric") ? toEn(t.value) : t.value).trim();
  }
  const visible = q => !qEl(q).hidden;
  function refresh() {
    ALL.forEach(q => {
      const w = qEl(q);
      if (q.show) { const p = byKey(q.show.q), v = val(p); w.hidden = !(visible(p) && (Array.isArray(v) ? v.some(x => q.show.in.includes(x)) : q.show.in.includes(v))); }
      if (q.filterBy && q.type === "select") {
        const pv = val(byKey(q.filterBy)), sel = form.querySelector(`select[name="q${q.id}"]`);
        if (sel) {
          const curVal = sel.value, prefix = pv ? pv + " - " : "";
          const list = prefix ? (q.opts || []).filter(x => x.startsWith(prefix) || !x.includes(" - ")) : (q.opts || []);
          const key = list.join("\n");
          if (sel.dataset.fk !== key) {
            sel.dataset.fk = key;
            sel.innerHTML = `<option value="">اختر…</option>` + list.map(x => `<option>${esc(x)}</option>`).join("");
            sel.value = list.includes(curVal) ? curVal : "";
          }
        }
      }
      const ot = form.querySelector(`[name="q${q.id}_other"]`);
      if (ot) { const c = form.querySelector(`[name="q${q.id}"][value="أخرى"]`); ot.hidden = !(c && c.checked); }
      if (q.groupMap) {
        const gm = w.querySelector(`[data-gmap="${q.id}"]`), cat = q.groupMap[val(q)] || "";
        if (gm) { gm.hidden = !cat; gm.innerHTML = cat ? `التصنيف المقابل: <b>${esc(cat)}</b>` : ""; }
      }
      if (q.type === "multiselect") { const v = val(q); w.querySelector("summary").textContent = v.length ? v.join("، ") : "اختر من القائمة…"; }
    });
    let k = 0; ALL.forEach(q => { const w = qEl(q); if (!w.hidden) { k++; w.querySelector(".n").textContent = k; } });
    progress();
  }
  function check(q) {
    const w = qEl(q); if (w.hidden) return true;
    const v = val(q), empty = Array.isArray(v) ? !v.length : !v; let m = "";
    if (q.req && empty) m = "هذا الحقل مطلوب.";
    else if (!empty) {
      if (q.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) m = "أدخل بريدًا إلكترونيًّا صحيحًا.";
      if (q.type === "tel" && !/^\+?[0-9\s\-]{8,15}$/.test(v)) m = "أدخل رقم هاتف صحيحًا.";
      if (q.type === "number") { const n = Number(v); if (isNaN(n) || (q.min != null && n < q.min) || (q.max != null && n > q.max)) m = `أدخل رقمًا بين ${q.min} و${q.max}.`; }
    }
    if (!m && q.type === "group" && q.req && empty) m = "اكتب في أحد الحقلين على الأقل.";
    if (!m && q.type === "repeat" && !empty) {
      let badIn = false;
      $$("fieldset.repi", w).forEach(fs => q.fields.forEach(f => {
        const e = fs.querySelector(`[data-k="${f.k}"]`), x = e.value.trim();
        const no = (f.req && !x) || (x && f.type === "url" && !/^(https?:\/\/|www\.|10\.\d{4,}\/)\S+$/i.test(x));
        e.classList.toggle("er", !!no); if (no) badIn = true;
      }));
      if (badIn) m = "أكمل بيانات كل بحث (عنوان البحث واسم المجلة وتاريخ النشر والرابط)، وليكن الرابط صحيحًا يبدأ بـ http.";
    }
    if (!m && q.type === "checks" && Array.isArray(v) && v.some(x => String(x).startsWith("أخرى"))) { const ot = form.querySelector(`[name="q${q.id}_other"]`); if (ot && !ot.value.trim()) m = "حدد الخيار الآخر."; }
    w.classList.toggle("bad", !!m); w.querySelector(".msg").textContent = m; return !m;
  }
  function validateSection(si) {
    const bad = ALL.filter(q => q.sec === si).filter(q => !check(q));
    if (bad.length) qEl(bad[0]).scrollIntoView({ behavior: "smooth", block: "center" });
    return !bad.length;
  }
  function progress() {
    const vis = ALL.filter(q => q.req && visible(q)), done = vis.filter(q => { const v = val(q); return Array.isArray(v) ? v.length : v; });
    $("#bar").style.width = (vis.length ? Math.round(done.length / vis.length * 100) : 0) + "%";
  }
  secs.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = (i + 1) + ". " + s.title; b.onclick = () => { if (i <= maxStep) go(i); }; stepsEl.appendChild(b); });
  function go(i) {
    cur = i; maxStep = Math.max(maxStep, i);
    $$(".sec", form).forEach((s, k) => s.classList.toggle("on", k === i));
    [...stepsEl.children].forEach((b, k) => { b.classList.toggle("on", k === i); b.classList.toggle("done", k < i); });
    $("#back").hidden = i === 0; $("#next").hidden = i === secs.length - 1; $("#send").hidden = i !== secs.length - 1;
    try { stepsEl.children[i].scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) { /* ignore */ }
    window.scrollTo({ top: 0, behavior: "smooth" }); progress();
  }
  function fill(a) {
    ALL.forEach(q => {
      const v = a[q.id]; if (v == null) return;
      if (q.type === "group") { if (typeof v === "object") q.fields.forEach(f => { const e = qEl(q).querySelector(`[data-g="${f.k}"]`); if (e && v[f.k]) e.value = v[f.k]; }); return; }
      if (q.type === "repeat") { if (typeof v === "object") { qEl(q).querySelector("[data-rc]").value = v.n; drawItems(q, +v.n, v.items); } return; }
      const els = [...names(q)]; if (!els.length) return; const t = els[0];
      if (t.type === "radio") { const e = els.find(x => x.value === v); if (e) e.checked = true; }
      else if (t.type === "checkbox") {
        const ot = form.querySelector(`[name="q${q.id}_other"]`);
        (Array.isArray(v) ? v : [v]).forEach(x => {
          x = String(x);
          if (x.startsWith("أخرى:")) { const e = els.find(y => y.value === "أخرى"); if (e) e.checked = true; if (ot) ot.value = x.slice(5).trim(); }
          else { const e = els.find(y => y.value === x); if (e) e.checked = true; }
        });
      } else t.value = Array.isArray(v) ? v.join("\n") : String(v);
    });
  }
  const collect = () => { const a = {}; ALL.forEach(q => { if (!visible(q)) return; const v = val(q); if (Array.isArray(v) ? v.length : v) a[q.id] = v; }); return a; };

  form.addEventListener("input", e => { const t = e.target; if (t && t.matches && t.matches("input[inputmode=numeric],input[type=tel]")) { const n = toEn(t.value); if (n !== t.value) t.value = n; } }, true);
  form.addEventListener("input", e => {
    const t = e.target; if (!t || !t.matches || !t.matches("[data-rc]")) return;
    const q = byKey(t.closest(".q").dataset.q), n = parseInt(toEn(t.value).replace(/\D/g, ""), 10);
    t.value = isNaN(n) ? "" : String(Math.min(n, q.max || 30)); drawItems(q, isNaN(n) ? 0 : n, readItems(q));
  });
  form.addEventListener("input", refresh);
  form.addEventListener("change", e => {
    const t = e.target, q = t && t.name ? byKey(t.name.replace(/^q/, "").replace(/_other$/, "")) : null;
    if (q && q.exclusive && t.type === "checkbox" && t.checked) { // "none of the above" excludes the other options and the other way round
      names(q).forEach(x => { if (x !== t && ((t.value === q.exclusive) || x.value === q.exclusive)) x.checked = false; });
    }
    refresh();
  });
  form.addEventListener("input", e => { const w = e.target.closest(".q"); if (w && w.classList.contains("bad")) check(byKey(w.dataset.q)); });
  form.addEventListener("submit", e => e.preventDefault());
  $("#next").onclick = () => { if (freeNav || validateSection(cur)) go(cur + 1); };
  $("#back").onclick = () => go(cur - 1);

  // prefill: the person's name / email, and for labs the contact section of their previous lab
  if (entry) fill(entry.a);
  else if (!preview && MINE) {
    const pre = {};
    Object.entries(DEF.prefill || {}).forEach(([id, k]) => { if (MINE.profile && MINE.profile[k]) pre[id] = MINE.profile[k]; });
    if (DEF.multi && MINE.entries && MINE.entries.length) { const last = MINE.entries[MINE.entries.length - 1].a; DEF.sections[0].qs.forEach(q => { if (last[q.id] != null) pre[q.id] = last[q.id]; }); }
    fill(pre);
  }
  refresh(); go(0);
  const opened = Date.now();
  if (!preview) $("#send").onclick = async () => {
    for (let i = 0; i < secs.length; i++) if (!validateSection(i)) { go(i); validateSection(i); aMsg("fmsg", "راجع الحقول المطلوبة في هذا القسم."); return; }
    if ($("#hp").value || (!editing && Date.now() - opened < 4000)) { aMsg("fmsg", "أعد المحاولة بعد لحظات."); return; }
    aMsg("fmsg", ""); const btn = $("#send"); btn.disabled = true;
    const r = await api("/api/forms", { action: "submit", form: FORM, entry: entry ? entry.id : undefined, a: collect() });
    btn.disabled = false;
    if (r.status === 200 && r.j && r.j.ok) {
      await loadMineData();
      $("#formwrap").innerHTML = `<div class="done-box"><h2>${editing ? "تم حفظ التعديلات" : "تم استلام استمارتك"}</h2><p class="lead">شكرًا لك. ${editing ? "أُقفلت الاستمارة من جديد." : "يمكنك الاطلاع على إجاباتك وطلب التعديل عند الحاجة من صفحة الاستمارة."}</p>
        <div class="row" style="justify-content:flex-start"><a class="btn" href="#">العودة إلى الاستمارة</a>${DEF.multi && !editing && MINE && MINE.entries.length < MINE.max ? '<a class="btn ghost" href="#form" id="another">تسجيل معمل آخر</a>' : ""}</div></div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
      const an = $("#another"); if (an) an.onclick = e => { e.preventDefault(); location.hash = "#form"; route(); };
      return;
    }
    if (r.status === 401) { USER = null; route(); return; }
    if (r.status === 400 && r.j && r.j.fields && r.j.fields.length) { const q = byKey(r.j.fields[0]); if (q) { go(q.sec); check(q); } }
    if (r.status === 403 || r.status === 409) { await loadMineData(); }
    aMsg("fmsg", r.j && r.j.closed ? (r.j.message || REASON.closed) : reasonText(r));
  };
  if (!preview && !MINE.status.open) { $("#formwrap").innerHTML = `<div class="done-box"><h2>الاستمارة مغلقة</h2><p class="lead">${esc(MINE.status.message || REASON.closed)}</p></div>`; return; }
  if (!preview) askOnce(box, editing, () => { location.hash = ""; });
}
