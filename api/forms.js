// Extra forms on the main platform (labs, faculty). Accounts are the same ones used by the staff form (api/auth.js).
// A form is described by api/formdefs/<form>.json; the same file drives the browser form and the checks here.
// Rules: first submission is free; any later edit needs an approved edit request and one approval allows one edit
// (same model as api/submit.js). "faculty" has one entry per person, "labs" has as many as the person needs.
const crypto = require("crypto");
const L = require("./_lib.js");
const S = require("./_sb.js");

const DEFS = { labs: require("./formdefs/labs.json"), faculty: require("./formdefs/faculty.json") };
const FORMS = Object.keys(DEFS);
const UUID = /^[0-9a-f-]{36}$/i;
const enc = encodeURIComponent;
const MAX_BODY = 100 * 1024;
const MAX_LABS = 30;
const DEFAULT_CLOSED = "تم إغلاق الاستمارة. شكرًا لمشاركتكم.";

/* ---------- tiny rate limiter ---------- */
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { buckets.set(key, list); return true; }
  list.push(now); buckets.set(key, list);
  if (buckets.size > 6000) for (const [k, v] of buckets) if (!v.some(t => now - t < 3600000)) buckets.delete(k);
  return false;
}

/* ---------- form definition helpers ---------- */
const flat = def => def.sections.flatMap(s => s.qs);
const strip = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, "").trim();
const toEn = s => String(s == null ? "" : s).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0);


// One object of sub-fields (used by "group" and each item of "repeat"). bad = a required field is empty or a value is malformed.
function cleanFields(src, fields) {
  const out = {}; let bad = false;
  src = src && typeof src === "object" && !Array.isArray(src) ? src : {};
  for (const f of fields) {
    let s = typeof src[f.k] === "string" ? strip(src[f.k]) : typeof src[f.k] === "number" ? String(src[f.k]) : "";
    if (f.type === "date") s = toEn(s);
    s = s.slice(0, 400);
    if (s) {
      if (f.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s)))) bad = true;
      else if (f.type === "url" && !/^(https?:\/\/|www\.|10\.\d{4,}\/)\S+$/i.test(s)) bad = true;
      out[f.k] = s;
    } else if (f.req) bad = true;
  }
  return { out, bad };
}

// Validates answers against the definition. Returns { stored, bad } where bad lists the question ids that failed.
function validate(def, a) {
  const stored = {}, bad = [], shown = {};
  for (const q of flat(def)) {
    let vis = true;
    if (q.show) { const p = shown[q.show.q] && stored[q.show.q]; vis = !!p && (Array.isArray(p) ? p.some(x => q.show.in.includes(x)) : q.show.in.includes(p)); }
    shown[q.id] = vis;
    if (!vis) continue;
    const raw = a[q.id];
    let v = "";
    const t = q.type, o = q.opts || [];
    if (t === "checks" || t === "multiselect") {
      const arr = Array.isArray(raw) ? raw : (raw ? [raw] : []);
      const out = [];
      for (const x of arr.slice(0, 40)) {
        const s = strip(typeof x === "string" ? x : "").slice(0, 220);
        if (!s) continue;
        if (o.includes(s) || (o.includes("أخرى") && /^أخرى: .+/.test(s))) { if (!out.includes(s)) out.push(s); } else bad.push(q.id);
      }
      if (q.exclusive && out.includes(q.exclusive) && out.length > 1) bad.push(q.id);
      v = out.length ? out : "";
    } else if (t === "group") { // fixed set of sub-fields; with anyOf, one filled field is enough
      const r = cleanFields(raw, q.fields.map(f => q.anyOf ? Object.assign({}, f, { req: false }) : f));
      if (r.bad) bad.push(q.id);
      v = Object.keys(r.out).length ? r.out : "";
    } else if (t === "repeat") { // a count, then that many items of the same sub-fields
      const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      const ns = toEn(src.n == null ? "" : String(src.n)).trim();
      if (ns !== "") {
        const n = /^\d{1,3}$/.test(ns) ? +ns : -1, arr = Array.isArray(src.items) ? src.items : [];
        if (n < 0 || n > (q.max || 30) || arr.length < n) bad.push(q.id);
        else {
          const items = [];
          for (let i = 0; i < n; i++) { const r = cleanFields(arr[i], q.fields); if (r.bad) bad.push(q.id); items.push(r.out); }
          v = { n: String(n), items };
        }
      }
    } else {
      let s = typeof raw === "number" && Number.isFinite(raw) ? String(raw) : typeof raw === "string" ? strip(raw) : "";
      if (t === "number" || t === "tel" || t === "date") s = toEn(s);
      s = s.slice(0, t === "textarea" ? 3000 : 400);
      if (s) {
        if ((t === "select" || t === "radio") && !o.includes(s)) bad.push(q.id);
        else if (t === "email" && !S.validEmail(s)) bad.push(q.id);
        else if (t === "tel" && !/^\+?[0-9\s\-]{8,15}$/.test(s)) bad.push(q.id);
        else if (t === "number" && (!/^\d{1,7}(\.\d+)?$/.test(s) || (q.min != null && +s < q.min) || (q.max != null && +s > q.max))) bad.push(q.id);
        else if (t === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s)))) bad.push(q.id);
        v = s;
      }
    }
    if (q.req && !v) bad.push(q.id);
    if (v) stored[q.id] = v;
  }
  return { stored, bad: [...new Set(bad)] };
}

/* ---------- form open / closed (public.form_settings) ---------- */
async function readSettings(form) {
  const s = { state: "open", closeAt: "", message: DEFAULT_CLOSED };
  const r = await S.db("form_settings?form=eq." + enc(form) + "&select=state,close_at,message&limit=1");
  if (!r.ok) throw new Error("form settings read failed");
  const row = r.j && r.j[0];
  if (row) { s.state = row.state === "closed" ? "closed" : "open"; s.closeAt = row.close_at || ""; if (row.message) s.message = row.message; }
  return s;
}
const status = s => ({ open: L.isOpen(s), message: s.message || DEFAULT_CLOSED, closeAt: s.closeAt || null });

/* ---------- lookups ---------- */
async function profile(uid) {
  const r = await S.db("profiles?id=eq." + enc(uid) + "&select=id,full_name,email,nid_last4&limit=1");
  return r.ok && r.j[0] ? r.j[0] : null;
}
async function chunked(table, col, ids, select) {
  const uniq = [...new Set(ids.filter(i => UUID.test(String(i))))], out = [];
  for (let i = 0; i < uniq.length; i += 80) {
    const r = await S.db(table + "?" + col + "=in.(" + uniq.slice(i, i + 80).join(",") + ")&select=" + select);
    if (!r.ok) throw new Error(table + " read failed");
    out.push(...r.j);
  }
  return out;
}
const bodyOf = req => {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  return b && typeof b === "object" && !Array.isArray(b) ? b : null;
};
const reqView = x => x ? { id: x.id, status: x.status, reason: x.reason, note: x.admin_note || "", createdAt: x.created_at, decidedAt: x.decided_at, usedAt: x.used_at } : null;

/* ---------- GET ---------- */
async function getDef(res, form) { return L.send(res, 200, { ok: true, def: DEFS[form] }); }

// Everything one signed-in user has in one form.
async function getMine(req, res, form, uid) {
  const p = await profile(uid);
  if (!p) return L.send(res, 401, { ok: false });
  const [er, rr] = await Promise.all([
    S.db("form_entries?form=eq." + form + "&user_id=eq." + enc(uid) + "&select=id,answers,history,created_at,updated_at&order=created_at.asc&limit=100"),
    S.db("form_edit_requests?form=eq." + form + "&user_id=eq." + enc(uid) + "&select=id,entry_id,reason,status,admin_note,created_at,decided_at,used_at&order=created_at.desc&limit=300")
  ]);
  if (!er.ok || !rr.ok) return L.send(res, 502, { ok: false });
  let st = { open: true, message: "", closeAt: null };
  try { st = status(await readSettings(form)); } catch (e) { /* keep default */ }
  const entries = er.j.map(e => {
    const mine = rr.j.filter(x => x.entry_id === e.id);
    const open = mine.find(x => x.status === "pending" || x.status === "approved") || null;
    const last = mine.find(x => x.status === "rejected" || x.status === "used") || null;
    return {
      id: e.id, a: e.answers || {}, createdAt: e.created_at, updatedAt: e.updated_at, history: Array.isArray(e.history) ? e.history : [],
      edit: { state: open ? open.status : "none", request: reqView(open), last: reqView(last) }
    };
  });
  return L.send(res, 200, { ok: true, status: st, entries, profile: { name: p.full_name || "", email: p.email || "" }, max: DEFS[form].multi ? MAX_LABS : 1 });
}

// Hub: open/closed state of each form and, when signed in, what the person has already done in each.
async function getOverview(req, res) {
  const uid = L.userId(req);
  const out = { ok: true, forms: {} };
  for (const f of FORMS) { let st = { open: true }; try { st = status(await readSettings(f)); } catch (e) { /* keep */ } out.forms[f] = { open: st.open, message: st.message || "" }; }
  let sst = { open: true };
  try { sst = L.publicStatus(await L.readSettings(false)); } catch (e) { /* keep */ }
  out.forms.staff = { open: sst.open, message: sst.message || "" };
  if (uid) {
    const [lr, fr, sr] = await Promise.all([
      S.db("form_entries?form=eq.labs&user_id=eq." + enc(uid) + "&select=id"),
      S.db("form_entries?form=eq.faculty&user_id=eq." + enc(uid) + "&select=id"),
      S.db("responses?user_id=eq." + enc(uid) + "&select=id")
    ]);
    out.forms.labs.count = lr.ok ? lr.j.length : 0;
    out.forms.faculty.count = fr.ok ? fr.j.length : 0;
    out.forms.staff.count = sr.ok ? sr.j.length : 0;
  }
  return L.send(res, 200, out);
}

// Admin view of one form: entries and requests limited to the admin's colleges.
async function getAdmin(req, res, form, me) {
  const def = DEFS[form], ck = def.collegeKey;
  const PAGE = 1000, rows = [];
  for (let off = 0; off < 5000; off += PAGE) {
    const r = await S.db("form_entries?form=eq." + form + "&select=id,user_id,answers,created_at,updated_at&order=created_at.asc&limit=" + PAGE + "&offset=" + off);
    if (!r.ok) return L.send(res, 502, { ok: false });
    rows.push(...r.j);
    if (r.j.length < PAGE) break;
  }
  const mine = rows.filter(x => L.inScope(me, (x.answers || {})[ck] || ""));
  const people = {};
  for (const p of await chunked("profiles", "id", mine.map(x => x.user_id), "id,full_name,email")) people[p.id] = p;
  const entries = mine.map(x => ({ id: x.id, userId: x.user_id, name: (people[x.user_id] || {}).full_name || "—", email: (people[x.user_id] || {}).email || "", a: x.answers || {}, createdAt: x.created_at, updatedAt: x.updated_at }));
  let requests = [];
  if (L.can(me, "requests")) {
    const rr = await S.db("form_edit_requests?form=eq." + form + "&select=id,entry_id,user_id,reason,status,admin_note,created_at,decided_at,used_at&order=created_at.desc&limit=300");
    if (!rr.ok) return L.send(res, 502, { ok: false });
    const byId = Object.fromEntries(entries.map(e => [e.id, e]));
    requests = rr.j.filter(x => byId[x.entry_id]).map(x => Object.assign(reqView(x), { entry: x.entry_id, name: byId[x.entry_id].name, email: byId[x.entry_id].email, title: String(byId[x.entry_id].a[def.entryNameKey] || ""), college: byId[x.entry_id].a[ck] || "" }));
  }
  let st = { state: "open", closeAt: "", message: DEFAULT_CLOSED };
  try { st = await readSettings(form); } catch (e) { /* keep */ }
  const p = await profile(me.uid);
  return L.send(res, 200, {
    ok: true, def, entries, requests,
    settings: { state: st.state, closeAtLocal: L.isoToCairo(st.closeAt), message: st.message, open: L.isOpen(st) },
    me: { id: me.uid, role: me.role, name: p ? p.full_name : "", permissions: me.permissions, colleges: me.colleges }
  });
}

/* ---------- POST: user ---------- */
async function submit(req, res, b, uid) {
  const form = b.form, def = DEFS[form];
  if (!b.a || typeof b.a !== "object" || Array.isArray(b.a)) return L.send(res, 400, { ok: false });
  if (limited("fs:" + uid, 15, 600000)) return L.send(res, 429, { ok: false, reason: "rate" });
  try { const st = status(await readSettings(form)); if (!st.open) return L.send(res, 403, { ok: false, closed: true, message: st.message }); } catch (e) { /* keep accepting */ }
  const v = validate(def, b.a);
  if (v.bad.length) return L.send(res, 400, { ok: false, reason: "invalid", fields: v.bad });
  if (!(await profile(uid))) return L.send(res, 401, { ok: false });
  const now = new Date().toISOString();
  const entryId = b.entry ? String(b.entry) : "";

  if (!entryId) {
    const ex = await S.db("form_entries?form=eq." + form + "&user_id=eq." + enc(uid) + "&select=id&limit=" + (MAX_LABS + 1));
    if (!ex.ok) return L.send(res, 502, { ok: false, reason: "db" });
    if (!def.multi && ex.j.length) return L.send(res, 409, { ok: false, reason: "exists" });
    if (def.multi && ex.j.length >= MAX_LABS) return L.send(res, 409, { ok: false, reason: "limit" });
    const ins = await S.db("form_entries", { method: "POST", headers: { Prefer: "return=representation" }, body: { id: crypto.randomUUID(), form, user_id: uid, answers: v.stored, history: [], created_at: now, updated_at: now } });
    if (!ins.ok) return L.send(res, ins.status === 409 ? 409 : 502, { ok: false, reason: ins.status === 409 ? "exists" : "db" });
    await L.logEvent(req, { uid, action: "form_submit", detail: { form, entry: ins.j && ins.j[0] && ins.j[0].id } });
    return L.send(res, 200, { ok: true, updated: false, id: ins.j && ins.j[0] && ins.j[0].id });
  }

  if (!UUID.test(entryId)) return L.send(res, 400, { ok: false });
  const old = await S.db("form_entries?id=eq." + enc(entryId) + "&form=eq." + form + "&user_id=eq." + enc(uid) + "&select=id,answers,history,updated_at&limit=1");
  if (!old.ok) return L.send(res, 502, { ok: false, reason: "db" });
  const prev = old.j[0];
  if (!prev) return L.send(res, 404, { ok: false, reason: "not_found" });
  // claim the approval first (approved -> used); the conditional PATCH is atomic, so one approval gives one edit
  const claim = await S.db("form_edit_requests?entry_id=eq." + enc(entryId) + "&status=eq.approved&select=id", { method: "PATCH", headers: { Prefer: "return=representation" }, body: { status: "used", used_at: now } });
  if (!claim.ok) return L.send(res, 502, { ok: false, reason: "db" });
  if (!claim.j.length) return L.send(res, 403, { ok: false, reason: "edit_not_approved" });
  let history = Array.isArray(prev.history) ? prev.history : [];
  if (JSON.stringify(prev.answers) !== JSON.stringify(v.stored)) history = [{ ts: prev.updated_at, a: prev.answers }, ...history].slice(0, 10);
  const u = await S.db("form_entries?id=eq." + enc(entryId), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { answers: v.stored, history, updated_at: now } });
  if (!u.ok) {
    await S.db("form_edit_requests?id=eq." + enc(claim.j[0].id), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { status: "approved", used_at: null } });
    return L.send(res, 502, { ok: false, reason: "db" });
  }
  await L.logEvent(req, { uid, action: "form_edit", detail: { form, entry: entryId } });
  return L.send(res, 200, { ok: true, updated: true, id: entryId });
}

async function requestEdit(req, res, b, uid) {
  const form = b.form, entryId = String(b.entry || "");
  if (!UUID.test(entryId)) return L.send(res, 400, { ok: false });
  const reason = L.cleanText(b.reason, 500);
  if (reason.length < 5) return L.send(res, 400, { ok: false, reason: "reason" });
  if (limited("fe:" + uid, 12, 24 * 3600000)) return L.send(res, 429, { ok: false, reason: "rate" });
  try { if (!status(await readSettings(form)).open) return L.send(res, 403, { ok: false, reason: "closed" }); } catch (e) { /* keep going */ }
  const e = await S.db("form_entries?id=eq." + enc(entryId) + "&form=eq." + form + "&user_id=eq." + enc(uid) + "&select=id&limit=1");
  if (!e.ok) return L.send(res, 502, { ok: false, reason: "db" });
  if (!e.j[0]) return L.send(res, 404, { ok: false, reason: "not_found" });
  const open = await S.db("form_edit_requests?entry_id=eq." + enc(entryId) + "&status=in.(pending,approved)&select=id&limit=1");
  if (!open.ok) return L.send(res, 502, { ok: false, reason: "db" });
  if (open.j[0]) return L.send(res, 409, { ok: false, reason: "already_open" });
  const ins = await S.db("form_edit_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: { form, entry_id: entryId, user_id: uid, reason } });
  if (!ins.ok) return L.send(res, ins.status === 409 ? 409 : 502, { ok: false, reason: ins.status === 409 ? "already_open" : "db" });
  await L.logEvent(req, { uid, action: "edit_request", detail: { form, entry: entryId, reason: reason.slice(0, 200) } });
  return L.send(res, 200, { ok: true });
}
async function cancelEdit(req, res, b, uid) {
  const entryId = String(b.entry || "");
  if (!UUID.test(entryId)) return L.send(res, 400, { ok: false });
  const d = await S.db("form_edit_requests?entry_id=eq." + enc(entryId) + "&user_id=eq." + enc(uid) + "&status=eq.pending", { method: "DELETE", headers: { Prefer: "return=minimal" } });
  if (!d.ok) return L.send(res, 502, { ok: false, reason: "db" });
  await L.logEvent(req, { uid, action: "edit_cancel", detail: { form: b.form, entry: entryId } });
  return L.send(res, 200, { ok: true });
}

/* ---------- POST: admin ---------- */
// The entry (and its college) an admin acts on; null when it does not exist or is outside their colleges.
async function scopedEntry(me, form, id) {
  if (!UUID.test(String(id || ""))) return null;
  const r = await S.db("form_entries?id=eq." + enc(id) + "&form=eq." + form + "&select=id,user_id,answers&limit=1");
  if (!r.ok || !r.j[0]) return null;
  return L.inScope(me, (r.j[0].answers || {})[DEFS[form].collegeKey] || "") ? r.j[0] : null;
}
async function adminAct(req, res, b, me) {
  const form = b.form, act = String(b.action);
  const need = { form_settings: "settings", form_decide: "requests", form_grant: "requests", form_delete: "requests" }[act];
  if (!L.can(me, need)) return L.send(res, 403, { ok: false, error: "forbidden" });
  const now = new Date().toISOString();

  if (act === "form_settings") {
    const state = b.state === "closed" ? "closed" : b.state === "open" ? "open" : null;
    if (!state) return L.send(res, 400, { ok: false });
    let closeAt = "";
    if (b.closeAtLocal) { closeAt = L.cairoToISO(String(b.closeAtLocal)); if (!closeAt) return L.send(res, 400, { ok: false, error: "bad_date" }); }
    const message = L.cleanText(b.message, 500) || DEFAULT_CLOSED;
    const w = await S.db("form_settings", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: { form, state, close_at: closeAt, message, updated_at: now } });
    if (!w.ok) return L.send(res, 502, { ok: false });
    await L.logEvent(req, { uid: me.uid, action: "settings_update", detail: { form, state, closeAt, message: message.slice(0, 120) } });
    return L.send(res, 200, { ok: true });
  }

  if (act === "form_decide") {
    const id = String(b.id || "");
    if (!UUID.test(id)) return L.send(res, 400, { ok: false });
    const approve = b.decision === "approve";
    if (!approve && b.decision !== "reject") return L.send(res, 400, { ok: false });
    const q = await S.db("form_edit_requests?id=eq." + enc(id) + "&form=eq." + form + "&select=entry_id,user_id&limit=1");
    if (!q.ok) return L.send(res, 502, { ok: false });
    if (!q.j[0]) return L.send(res, 409, { ok: false, error: "not_pending" });
    if (!(await scopedEntry(me, form, q.j[0].entry_id))) return L.send(res, 403, { ok: false, error: "forbidden" });
    const u = await S.db("form_edit_requests?id=eq." + enc(id) + "&status=" + (approve ? "eq.pending" : "in.(pending,approved)") + "&select=id,user_id", {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: { status: approve ? "approved" : "rejected", admin_note: L.cleanText(b.note, 300), decided_at: now, decided_by: me.uid }
    });
    if (!u.ok) return L.send(res, 502, { ok: false });
    if (!u.j.length) return L.send(res, 409, { ok: false, error: "not_pending" });
    await L.logEvent(req, { uid: me.uid, action: "edit_decide", target: u.j[0].user_id, detail: { form, decision: approve ? "approve" : "reject" } });
    return L.send(res, 200, { ok: true });
  }

  const ent = await scopedEntry(me, form, b.entry);
  if (!ent) return L.send(res, 404, { ok: false, error: "not_found" });

  if (act === "form_grant") { // allow one edit without waiting for a request
    const base = { status: "approved", admin_note: "منح من الإدارة", decided_at: now, decided_by: me.uid };
    const up = await S.db("form_edit_requests?entry_id=eq." + enc(ent.id) + "&status=eq.pending&select=id", { method: "PATCH", headers: { Prefer: "return=representation" }, body: base });
    if (!up.ok) return L.send(res, 502, { ok: false });
    if (!up.j.length) {
      const ex = await S.db("form_edit_requests?entry_id=eq." + enc(ent.id) + "&status=eq.approved&select=id&limit=1");
      if (!ex.ok) return L.send(res, 502, { ok: false });
      if (!ex.j.length) {
        const ins = await S.db("form_edit_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: Object.assign({ form, entry_id: ent.id, user_id: ent.user_id, reason: "منح تعديل من الإدارة" }, base) });
        if (!ins.ok) return L.send(res, 502, { ok: false });
      }
    }
    await L.logEvent(req, { uid: me.uid, action: "person_act", target: ent.user_id, detail: { act: "grant_edit", form } });
    return L.send(res, 200, { ok: true });
  }

  // form_delete: removes the entry (its edit requests go with it)
  const d = await S.db("form_entries?id=eq." + enc(ent.id), { method: "DELETE", headers: { Prefer: "return=minimal" } });
  if (!d.ok) return L.send(res, 502, { ok: false });
  await L.logEvent(req, { uid: me.uid, action: "person_act", target: ent.user_id, detail: { act: "delete_form", form } });
  return L.send(res, 200, { ok: true });
}

/* ---------- entry point ---------- */
module.exports = async (req, res) => {
  if (!S.configured() || !L.userSecretOk()) return L.send(res, 503, { ok: false, reason: "config" });
  try {
    if (req.method === "GET") {
      const q = new URL(req.url, "http://x").searchParams, action = q.get("action") || "", form = q.get("form") || "";
      if (action === "overview") return await getOverview(req, res);
      if (!FORMS.includes(form)) return L.send(res, 400, { ok: false });
      if (action === "def") return await getDef(res, form);
      if (action === "me") { const uid = L.userId(req); return uid ? await getMine(req, res, form, uid) : L.send(res, 401, { ok: false }); }
      if (action === "admin") {
        const me = await L.adminOf(req);
        if (!me) return L.send(res, 401, { ok: false });
        if (!L.canForm(me, form)) return L.send(res, 403, { ok: false, error: "forbidden_form", form: me.form });
        if (!L.can(me, "data")) return L.send(res, 403, { ok: false, error: "forbidden" });
        return await getAdmin(req, res, form, me);
      }
      return L.send(res, 400, { ok: false });
    }
    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return L.send(res, 405, { ok: false }); }
    if (!L.sameOrigin(req)) return L.send(res, 403, { ok: false, reason: "origin" });
    if (!/^application\/json/i.test(req.headers["content-type"] || "")) return L.send(res, 415, { ok: false, reason: "type" });
    if (Number(req.headers["content-length"] || 0) > MAX_BODY) return L.send(res, 413, { ok: false });
    const b = bodyOf(req);
    if (!b || JSON.stringify(b).length > MAX_BODY || !FORMS.includes(b.form)) return L.send(res, 400, { ok: false });
    const act = String(b.action || "");
    if (act.startsWith("form_")) {
      const me = await L.adminOf(req);
      if (!me) return L.send(res, 401, { ok: false });
      if (!L.canForm(me, b.form)) return L.send(res, 403, { ok: false, error: "forbidden_form" });
      return await adminAct(req, res, b, me);
    }
    const uid = L.userId(req);
    if (!uid) return L.send(res, 401, { ok: false, reason: "auth" });
    if (act === "submit") return await submit(req, res, b, uid);
    if (act === "request_edit") return await requestEdit(req, res, b, uid);
    if (act === "cancel_edit") return await cancelEdit(req, res, b, uid);
    return L.send(res, 400, { ok: false });
  } catch (e) {
    console.error("forms failed:", e && e.message);
    return L.send(res, 502, { ok: false, reason: "server" });
  }
};
module.exports.validate = validate;
module.exports.DEFS = DEFS;
