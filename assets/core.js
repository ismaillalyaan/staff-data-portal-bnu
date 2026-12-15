"use strict";
/* Shared by the main page and the labs / faculty forms: helpers, session, sign in / sign up, header. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toEn = s => String(s).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0).replace(/٫/g, ".").replace(/[٬،]/g, "");
const initial = n => String(n || "?").trim().charAt(0);
const fmtDate = t => { try { return new Date(t).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" }); } catch (e) { return String(t || ""); } };
const CSHORT = c => String(c || "").replace(/^كلية\s+/, "");
const FORM = document.body.dataset.form || ""; // "" = main page, "labs", "faculty"

async function api(path, body) {
  const o = { credentials: "same-origin", cache: "no-store" };
  if (body) { o.method = "POST"; o.headers = { "Content-Type": "application/json" }; o.body = JSON.stringify(body); }
  try {
    const r = await fetch(path, o); let j = null;
    try { j = await r.json(); } catch (e) { /* not json */ }
    return { status: r.status, j };
  } catch (e) { return { status: 0, j: null }; }
}

/* ---------- session ---------- */
let USER = null, IS_ADM = false, ADM_FORM = null, ADM_FORMS = [], PREVIEW_FORMS = [], CFGERR = false, ME_READY = false;
async function loadMe() {
  const r = await api("/api/auth");
  CFGERR = r.status === 503;
  if (r.status === 200 && r.j) {
    USER = r.j.user || null; IS_ADM = !!r.j.admin; ADM_FORM = r.j.adminForm || null;
    ADM_FORMS = Array.isArray(r.j.adminForms) ? r.j.adminForms : (ADM_FORM && ADM_FORM !== "all" && ADM_FORM !== "multi" ? [ADM_FORM] : []);
    PREVIEW_FORMS = Array.isArray(r.j.previewForms) ? r.j.previewForms : (ADM_FORM === "all" ? ["staff", "labs", "faculty"] : []);
  } else { USER = null; IS_ADM = false; ADM_FORM = null; ADM_FORMS = []; PREVIEW_FORMS = []; }
  ME_READY = true; renderChrome();
}
function renderChrome() {
  const hd = $("#hdUser"); if (!hd) return;
  hd.hidden = !USER;
  if (USER) { $("#hdAv").textContent = initial(USER.first); $("#hdName").textContent = "أهلاً، " + USER.first; }
  const ha = $("#hdAdmin"); ha.hidden = !(USER && IS_ADM); ha.href = adminHref();
}
// admins with multiple forms (or the owner) pick a form first; a single-form admin goes straight to their form's panel
const hasMultiAdmin = () => IS_ADM && (ADM_FORM === "all" || ADM_FORMS.length > 1);
function adminHref() {
  if (!IS_ADM || hasMultiAdmin() || !ADM_FORMS.length) return "/#admin";
  const f = ADM_FORMS[0];
  return (f === "staff" ? "/staff/" : "/" + f + "/") + "#admin";
}
const canAdminForm = f => IS_ADM && (ADM_FORM === "all" || ADM_FORMS.includes(f));
const canPreviewForm = f => PREVIEW_FORMS.includes(f);
const go2 = h => { if (location.hash === "#" + h) route(); else location.hash = h; };
async function doLogout() { await api("/api/auth", { action: "logout" }); USER = null; IS_ADM = false; ADM_FORM = null; ADM_FORMS = []; PREVIEW_FORMS = []; renderChrome(); if (FORM) location.href = "/#login"; else go2("login"); }

/* ---------- small UI helpers ---------- */
const aMsg = (id, t, ok) => { const m = $("#" + id); if (!m) return; m.textContent = t || ""; m.classList.toggle("ok", !!ok); };
const pwField = (id, label, auto) => `<div class="af"><label for="${id}">${label}</label><div class="pw"><input id="${id}" type="password" autocomplete="${auto}" maxlength="72"><button type="button" class="pwt" data-for="${id}">إظهار</button></div></div>`;
const emField = (id, label) => `<div class="af"><label for="${id}">${label}</label><input id="${id}" type="email" dir="ltr" autocomplete="username" maxlength="120"></div>`;
function bindPw(root) { $$(".pwt", root).forEach(b => b.onclick = () => { const i = $("#" + b.dataset.for); i.type = i.type === "password" ? "text" : "password"; b.textContent = i.type === "password" ? "إظهار" : "إخفاء"; }); }
function busy(btn, fn) { return async e => { e.preventDefault(); btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } }; }
const REASON = {
  name: "اكتب اسمك الكامل (كلمتان على الأقل).", email: "أدخل بريدًا إلكترونيًّا صحيحًا.", nid: "الرقم القومي غير صحيح (14 رقمًا).",
  password: "كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي حرفًا ورقمًا.", email_exists: "هذا البريد مسجّل بالفعل. سجّل الدخول.",
  nid_exists: "هذا الرقم القومي مسجّل بحساب آخر.", rate: "عدد المحاولات كبير. حاول بعد قليل.", credentials: "البريد أو كلمة المرور غير صحيحة.",
  locked: "تم إيقاف المحاولات مؤقتًا. حاول بعد قليل.", current: "كلمة المرور الحالية غير صحيحة.", unconfirmed: "هذا الحساب لم يكتمل تفعيله. أنشئ الحساب من جديد بنفس البريد.",
  config: "الخدمة غير مهيّأة بعد. تواصل مع مسؤول الموقع.", reason: "اكتب سبب طلب التعديل (5 أحرف على الأقل).", already_open: "لديك طلب تعديل قائم بالفعل.",
  closed: "الاستمارة مغلقة حاليًّا.", edit_not_approved: "لا يمكن التعديل إلا بعد موافقة المسؤول على طلب تعديل.", exists: "لديك استمارة مُرسلة بالفعل.",
  limit: "وصلت إلى الحد الأقصى المسموح به.", invalid: "راجع الحقول المطلوبة وأعد المحاولة.", db: "تعذر الحفظ الآن. حاول مرة أخرى.", server: "حدث خطأ في الخادم. حاول مرة أخرى."
};
const reasonText = r => REASON[r && r.j && r.j.reason] || (r.status === 0 ? "تعذر الاتصال بالخادم." : "تعذر تنفيذ الطلب. حاول مرة أخرى.");

/* ---------- sign in / sign up ---------- */
function renderAuth(view) {
  const box = $("#authBody"), title = $("#authTitle");
  if (CFGERR) { title.textContent = "الخدمة غير متاحة"; box.innerHTML = '<p class="lead">لم يتم إعداد خدمة الحسابات بعد. تواصل مع مسؤول الموقع.</p>'; return; }
  ({ login: rLogin, signup: rSignup })[view === "signup" ? "signup" : "login"](box, title);
}
function rLogin(box, title) {
  title.textContent = "تسجيل الدخول";
  box.innerHTML = `<form id="liF" novalidate>${emField("liE", "البريد الإلكتروني")}${pwField("liP", "كلمة المرور", "current-password")}<div class="amsg" id="liM" role="alert"></div><button class="btn" id="liB" type="submit">دخول</button></form>
   <p class="alt">حساب واحد يفتح لك جميع استمارات المنصة.</p>
   <p class="alt">نسيت كلمة المرور؟ تواصل مع مسؤول الموقع.</p><p class="alt">ليس لديك حساب؟ <a href="#signup">إنشاء حساب جديد</a></p>`;
  bindPw(box);
  $("#liF").onsubmit = busy($("#liB"), async () => {
    aMsg("liM", "");
    const email = $("#liE").value.trim(), password = $("#liP").value;
    if (!email || !password) { aMsg("liM", "أدخل البريد وكلمة المرور."); return; }
    const r = await api("/api/auth", { action: "login", email, password });
    if (r.status === 200) { await loadMe(); afterAuth(); return; }
    aMsg("liM", reasonText(r));
  });
}
function rSignup(box, title) {
  title.textContent = "إنشاء حساب جديد";
  box.innerHTML = `<form id="suF" novalidate autocomplete="off">
   <div class="af"><label for="suN">الاسم الكامل</label><input id="suN" type="text" autocomplete="name" maxlength="100"></div>
   <div class="af"><label for="suI">الرقم القومي (14 رقمًا)</label><input id="suI" type="text" inputmode="numeric" dir="ltr" maxlength="20" autocomplete="off"></div>
   ${emField("suE", "البريد الإلكتروني")}
   ${pwField("suP", "كلمة المرور", "new-password")}<p class="rules">8 أحرف على الأقل وتحتوي حرفًا ورقمًا.</p>
   ${pwField("suP2", "تأكيد كلمة المرور", "new-password")}
   <div class="hpw" aria-hidden="true"><label for="suW">اترك فارغًا</label><input id="suW" type="text" tabindex="-1" autocomplete="off"></div>
   <div class="asec">الرقم القومي يُستخدم فقط لمنع تكرار الحسابات، ويُحفظ بصيغة مشفّرة. والحساب واحد لجميع استمارات المنصة.</div>
   <div class="amsg" id="suM" role="alert" style="margin-top:12px"></div><button class="btn" id="suB" type="submit">إنشاء الحساب</button></form>
   <p class="alt">لديك حساب؟ <a href="#login">تسجيل الدخول</a></p>`;
  bindPw(box); const opened = Date.now();
  $("#suI").addEventListener("input", e => { const n = toEn(e.target.value).replace(/\D/g, "").slice(0, 14); if (n !== e.target.value) e.target.value = n; });
  $("#suF").onsubmit = busy($("#suB"), async () => {
    aMsg("suM", "");
    const name = $("#suN").value.trim().replace(/\s+/g, " "), nid = toEn($("#suI").value).replace(/\D/g, ""), email = $("#suE").value.trim(), p = $("#suP").value, p2 = $("#suP2").value;
    if (name.length < 6 || name.split(" ").filter(x => x.length > 1).length < 2) { aMsg("suM", REASON.name); return; }
    if (!/^[23]\d{13}$/.test(nid)) { aMsg("suM", REASON.nid); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { aMsg("suM", REASON.email); return; }
    if (p.length < 8 || !/[A-Za-z؀-ۿ]/.test(p) || !/\d/.test(p)) { aMsg("suM", REASON.password); return; }
    if (p !== p2) { aMsg("suM", "كلمتا المرور غير متطابقتين."); return; }
    if ($("#suW").value || Date.now() - opened < 2500) { aMsg("suM", "أعد المحاولة بعد لحظات."); return; }
    const r = await api("/api/auth", { action: "signup", name, nid, email, password: p, hp: $("#suW").value });
    if (r.status === 200 && r.j && r.j.ok) { await loadMe(); afterAuth(); return; }
    aMsg("suM", reasonText(r));
  });
}
// after a successful sign in go where the person was heading (a form page remembers it in sessionStorage)
function afterAuth() {
  let back = ""; try { back = sessionStorage.getItem("bnu_back") || ""; sessionStorage.removeItem("bnu_back"); } catch (e) { /* ignore */ }
  if (back && back !== location.pathname + location.hash) { location.href = back; return; }
  go2(FORM ? "" : "account");
}

/* ---------- account (main page only): profile + status of every form ---------- */
function renderProfile(box) {
  box.innerHTML = `<form id="pfF" novalidate>
   <div class="af"><label for="pfN">الاسم الكامل</label><input id="pfN" type="text" maxlength="100" value="${esc(USER.name)}"></div>
   <div class="af"><label>البريد الإلكتروني</label><input type="text" dir="ltr" value="${esc(USER.email)}" disabled></div>
   <div class="af"><label>الرقم القومي</label><input type="text" dir="ltr" value="${"•".repeat(10)}${esc(USER.nidLast4)}" disabled></div>
   <details class="dd"><summary>تغيير كلمة المرور</summary><div style="padding:12px">${pwField("pfC", "كلمة المرور الحالية", "current-password")}${pwField("pfP", "كلمة المرور الجديدة", "new-password")}</div></details>
   <div class="amsg" id="pfM" role="status" style="margin-top:12px"></div>
   <div class="row" style="justify-content:flex-start"><button class="btn" id="pfB" type="submit">حفظ التعديلات</button><button class="btn ghost" id="outB" type="button">تسجيل الخروج</button></div></form>`;
  bindPw(box);
  $("#outB").onclick = doLogout;
  $("#pfF").onsubmit = busy($("#pfB"), async () => {
    aMsg("pfM", "");
    const body = { action: "profile" }, name = $("#pfN").value.trim().replace(/\s+/g, " ");
    if (name !== USER.name) { if (name.length < 6 || name.split(" ").filter(x => x.length > 1).length < 2) { aMsg("pfM", REASON.name); return; } body.name = name; }
    const np = $("#pfP").value;
    if (np) { if (np.length < 8 || !/[A-Za-z؀-ۿ]/.test(np) || !/\d/.test(np)) { aMsg("pfM", REASON.password); return; } body.newPassword = np; body.currentPassword = $("#pfC").value; }
    if (!body.name && !body.newPassword) { aMsg("pfM", "لا توجد تغييرات للحفظ."); return; }
    const r = await api("/api/auth", body);
    if (r.status === 200 && r.j && r.j.ok) { await loadMe(); renderProfile(box); aMsg("pfM", "تم حفظ التعديلات.", true); return; }
    if (r.status === 401 && !(r.j && r.j.reason === "current")) { USER = null; route(); return; }
    aMsg("pfM", reasonText(r));
  });
}
