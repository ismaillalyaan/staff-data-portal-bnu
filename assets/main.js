"use strict";
/* Router and the main page (the three forms). */
const FORMS_INFO = [
  { k: "staff", href: "/staff/", tag: "للمعيدين والمدرسين المساعدين", title: "استمارة بيانات الهيئة المعاونة",
    desc: "حصر وتحديث بيانات المعيدين والمدرسين المساعدين: المؤهلات والدراسة الحالية والإنجازات البحثية والاحتياجات التدريبية، لدعم تطوير الدراسات العليا والبحث العلمي.",
    icon: '<path d="M12 3 2 8l10 5 8-4v6h2V8L12 3Zm-6 9.5v3.2c0 1.7 3 3.3 6 3.3s6-1.6 6-3.3v-3.2l-6 3-6-3Z"/>' },
  { k: "faculty", href: "/faculty/", tag: "لأعضاء هيئة التدريس", title: "استمارة بيانات أعضاء هيئة التدريس",
    desc: "قاعدة بيانات محدثة بالخبرات الأكاديمية والتدريسية والبحثية والإشراف العلمي والتعاون مع الصناعة، لدعم تخطيط برامج الدراسات العليا واستثمار مخرجات البحث.",
    icon: '<path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-3.6 0-8 1.8-8 5v2h16v-2c0-3.2-4.4-5-8-5Z"/>' },
  { k: "labs", href: "/labs/", tag: "لمسؤولي المعامل والورش", title: "استمارة حصر المعامل والتجهيزات البحثية",
    desc: "حصر المعامل والورش والأجهزة بالجامعة وحالتها وإتاحتها للبحث والتعليم والتعاون. يمكنك تسجيل أكثر من معمل بحساب واحد.",
    icon: '<path d="M9 2v6.2L3.4 18.3A2.5 2.5 0 0 0 5.6 22h12.8a2.5 2.5 0 0 0 2.2-3.7L15 8.2V2h1V0H8v2h1Zm2 2h2v5l.3.6 2.1 3.9H8.6l2.1-3.9L11 9V4Z" transform="translate(0 1)"/>' }
];
let OV = null;

async function loadOverview() { const r = await api("/api/forms?action=overview"); OV = r.status === 200 && r.j && r.j.ok ? r.j.forms : null; }

function chipFor(f) {
  const o = OV && OV[f.k]; if (!o) return "";
  if (USER && o.count > 0) return `<span class="chip ok">${f.k === "labs" ? o.count + " معمل مسجّل" : "تم الإرسال"}</span>`;
  if (!o.open) return '<span class="chip no">مغلقة حاليًّا</span>';
  return USER ? '<span class="chip">لم تبدأ بعد</span>' : '<span class="chip ok">مفتوحة</span>';
}
function renderHome(box) {
  const cards = FORMS_INFO.map(f => `<article class="pcard"><div class="pc-ic"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">${f.icon}</svg></div>
    <span class="pc-tag">${f.tag}</span><h3>${f.title}</h3><p>${f.desc}</p><div class="pc-f">${chipFor(f)}<a class="btn" href="${f.href}">${USER && OV && OV[f.k] && OV[f.k].count ? "فتح الاستمارة" : "ابدأ التعبئة"}</a></div></article>`).join("");
  const cta = USER
    ? `<a class="btn" href="#account">حسابي</a>${IS_ADM ? `<a class="btn ghost light" href="${adminHref()}">${hasMultiAdmin() ? "لوحات الإدارة" : "لوحة الإدارة"}</a>` : ""}`
    : '<a class="btn" href="#login">تسجيل الدخول</a><a class="btn ghost light" href="#signup">إنشاء حساب</a>';
  box.innerHTML = `<section class="hero2"><div class="container"><span class="eyebrow">Benha National University · Data Platform</span>
    <h1>منصة بيانات جامعة بنها الأهلية</h1>
    <p>بوابة واحدة لحصر البيانات الأكاديمية والبحثية بالجامعة. أنشئ حسابك مرة واحدة، وعبّئ ما يخصّك من الاستمارات الثلاث بحساب موحّد وبيانات محفوظة بأمان.</p>
    <div class="hero-cta">${cta}</div></div></section>
    <div class="container"><h2 class="sec-h">الاستمارات</h2><div class="pgrid">${cards}</div>
    <div class="steps3"><div><b>1</b><span>أنشئ حسابًا واحدًا بالبريد الإلكتروني والرقم القومي.</span></div><div><b>2</b><span>اختر الاستمارة المناسبة لك وعبّئ بياناتك.</span></div><div><b>3</b><span>للتعديل بعد الإرسال أرسل طلبًا وانتظر موافقة المسؤول.</span></div></div></div>`;
}
function renderAccountPage(box) {
  const cs = FORMS_INFO.map(f => `<div class="ent"><div class="ent-h"><div><b>${f.title}</b></div><div>${chipFor(f)}</div></div><div class="row" style="justify-content:flex-start"><a class="btn ghost sm" href="${f.href}">فتح</a></div></div>`).join("");
  box.innerHTML = `<section class="band hero"><div class="container"><h1>أهلاً، ${esc(USER.first)}</h1><p>${esc(USER.email)}</p></div></section>
   <div class="container"><div class="grid2 acc" style="padding:30px 0 8px"><figure class="fig"><h3>استماراتي</h3><p class="sub">حالة كل استمارة على المنصة</p>${cs}${IS_ADM ? '<div class="row" style="justify-content:flex-start;margin-top:12px"><a class="btn admbtn" href="#admin">لوحات الإدارة</a></div>' : ""}</figure>
   <figure class="fig"><h3>بيانات الحساب</h3><p class="sub">الحساب واحد لجميع الاستمارات</p><div id="pfBox"></div></figure></div></div>`;
  renderProfile($("#pfBox"));
}
function renderAdminLinks(box) {
  const allowed = FORMS_INFO.filter(f => canAdminForm(f.k));
  box.innerHTML = `<section class="band"><div class="container"><h1>لوحات الإدارة</h1></div></section><div class="container"><div class="pgrid" style="margin-top:30px">${allowed.map(f => `<article class="pcard"><h3>${f.title}</h3><div class="pc-f"><a class="btn" href="${f.k === "staff" ? "/staff/#admin" : f.href + "#admin"}">فتح لوحة الإدارة</a></div></article>`).join("")}</div></div>`;
}
function renderAuthPage(box, view) {
  box.innerHTML = `<section class="band"><div class="container"><h1 id="authTitle">تسجيل الدخول</h1></div></section><div class="container"><div class="auth-card authbox" id="authBody"></div></div>`;
  renderAuth(view);
}

let seq = 0;
async function route() {
  const my = ++seq, app = $("#app");
  let h = (location.hash || "").replace(/^#\/?/, "");
  if (!ME_READY) return;
  if (!FORM && (h === "form" || h === "edit" || h.indexOf("edit/") === 0)) { location.replace("/staff/#" + h); return; } // old links of the staff form
  window.scrollTo(0, 0);
  if (h === "login" || h === "signup") { if (USER) { afterAuth(); return; } renderAuthPage(app, h); return; }
  if (!FORM) {
    if (h === "account") { if (!USER) { location.hash = "#login"; return; } renderAccountPage(app); return; }
    if (h === "admin" || h.indexOf("admin") === 0) {
      if (!USER) { location.hash = "#login"; return; }
      if (!IS_ADM) { location.replace("/"); return; }
      if (!hasMultiAdmin()) { location.replace(adminHref()); return; } // single-form admin: straight to their own form
      renderAdminLinks(app); return;
    }
    renderHome(app); return;
  }
  if (!DEF) { app.innerHTML = '<div class="container"><p class="lead" style="text-align:center;padding:70px 0">تعذر تحميل الاستمارة. حدّث الصفحة.</p></div>'; return; }
  if (h === "admin" || h.indexOf("admin/") === 0) {
    if (!ADM.d) {
      app.innerHTML = '<div class="adm-load"><span class="spin"></span><p>جارٍ تحميل لوحة الإدارة…</p></div>';
      await loadAdmin(); if (my !== seq) return;
    }
    renderAdminPage(app); return;
  }
  if (h === "preview" && USER && canPreviewForm(FORM)) { renderFormPage(app, null, true); return; }
  const em = /^edit\/([0-9a-f-]{36})$/i.exec(h);
  if ((h === "form" || em) && USER && MINE) {
    if (em && MINE.entries.some(e => e.id === em[1] && e.edit.state === "approved")) { renderFormPage(app, em[1]); return; }
    if (h === "form" && !MINE.status.open) { renderLanding(app); return; }
    if (h === "form" && (DEF.multi ? MINE.entries.length < MINE.max : !MINE.entries.length)) { renderFormPage(app, null); return; }
    location.replace(location.pathname); return; // locked: back to the landing
  }
  renderLanding(app);
}
async function boot() {
  const app = $("#app");
  await Promise.all([FORM ? loadDef() : loadOverview(), loadMe()]);
  if (FORM && USER) await loadMineData();
  if (!FORM && USER) await loadOverview();
  route();
}
window.addEventListener("hashchange", async () => {
  if (FORM && USER && !/^(admin)/.test((location.hash || "").replace(/^#\/?/, ""))) await loadMineData();
  if (!FORM && USER) await loadOverview();
  route();
});
document.addEventListener("DOMContentLoaded", () => { const o = $("#hdOut"); if (o) o.onclick = doLogout; });
if (FORM && DEF === null) document.title = document.title; // title is set in the page
boot();
