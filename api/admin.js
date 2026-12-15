// Admin API. No shared password: admins are normal accounts listed in public.admins.
// Every admin has a role (owner / admin), a list of permissions and an optional college scope:
//   permissions: data (dashboard + export), requests (edit requests), settings (open/close the form), passwords (reset user passwords)
//   colleges:    null = all colleges, otherwise only people/responses of the listed colleges
// The owner always has every permission and sees every college.
//   login / logout          - email + password of an admin account
//   settings                - open / close the form                     (settings)
//   decide                  - approve or reject an edit request         (requests, in college scope)
//   resetpw                 - reset a user's password                   (passwords, in college scope)
//   addadmin / updateadmin / removeadmin - owner only
const L = require("./_lib.js");
const S = require("./_sb.js");

const MAX_BODY = 10 * 1024;
const FAIL_MAX = 5, FAIL_WINDOW = 15 * 60 * 1000, SESSION_SEC = 2 * 60 * 60;
const fails = new Map(); // key (ip or email) -> [timestamps]
const enc = encodeURIComponent;

// Must match the college list in index.html.
const COLLEGES = [
  "كلية الطب البشري", "كلية طب الأسنان", "كلية العلاج الطبيعي", "كلية الطب البيطري", "كلية الهندسة",
  "كلية علوم الحاسب", "كلية الاقتصاد وإدارة الأعمال", "كلية الفنون البصرية والتصميم", "كلية علوم الطاقة",
  "كلية تكنولوجيا العلوم الصحية التطبيقية",
  "مركز البحوث والتطوير والابتكار للعلوم المتلاقية والتكنولوجيا البازغة بالجامعة (CoSet)"
];

function failed(k) { const now = Date.now(); const l = (fails.get(k) || []).filter(t => now - t < FAIL_WINDOW); l.push(now); fails.set(k, l); }
function blocked(k) { const now = Date.now(); const l = (fails.get(k) || []).filter(t => now - t < FAIL_WINDOW); fails.set(k, l); return l.length >= FAIL_MAX; }
const wait = ms => new Promise(r => setTimeout(r, ms));
const UUID = /^[0-9a-f-]{36}$/i;

function view(s) {
  return { state: s.state, closeAtLocal: L.isoToCairo(s.closeAt), message: s.message, open: L.isOpen(s) };
}

// What the browser needs to know about the signed-in admin.
function meView(me, p) {
  return { id: me.uid, role: me.role, name: (p && p.full_name) || "", email: (p && p.email) || "", permissions: me.permissions, colleges: me.colleges };
}

// Validate the permission list and college scope sent when adding or editing an admin.
// Returns { permissions, colleges } or null when the input is malformed.
function readGrant(b) {
  if (!Array.isArray(b.permissions) || b.permissions.length > 20) return null;
  const permissions = [...new Set(b.permissions.map(String))];
  if (!permissions.every(p => L.PERMS.includes(p))) return null;
  let colleges = null; // all colleges
  if (b.allColleges === false) {
    if (!Array.isArray(b.colleges) || !b.colleges.length || b.colleges.length > COLLEGES.length) return null;
    colleges = [...new Set(b.colleges.map(String))];
    if (!colleges.every(c => COLLEGES.includes(c))) return null;
  }
  let forms = [];
  if (Array.isArray(b.forms)) forms = [...new Set(b.forms.map(String).filter(f => L.FORM_KEYS.includes(f)))];
  else if (L.FORM_KEYS.includes(b.form)) forms = [b.form];
  if (!forms.length) return null;
  return { permissions, colleges, forms, form: forms[0] };
}

// user id -> college (from the user's submitted response); users without a response are missing.
async function collegesByUser(ids) {
  const uniq = [...new Set(ids.filter(i => UUID.test(String(i))))];
  const out = {};
  if (!uniq.length) return out;
  const r = await S.db("responses?user_id=in.(" + uniq.join(",") + ")&select=user_id,answers");
  if (!r.ok) throw new Error("responses read failed");
  for (const x of r.j) out[x.user_id] = L.collegeOf(x.answers);
  return out;
}

// Edit requests with the requester's name and email (newest first), limited to the admin's colleges.
async function listRequests(me) {
  const r = await S.db("edit_requests?select=id,user_id,reason,status,admin_note,created_at,decided_at,used_at&order=created_at.desc&limit=200");
  if (!r.ok) throw new Error("requests read failed");
  const ids = r.j.map(x => x.user_id);
  const [people, cols] = await Promise.all([peopleById(ids), collegesByUser(ids)]);
  return r.j.filter(x => L.inScope(me, cols[x.user_id] || "")).map(x => ({
    id: x.id, status: x.status, reason: x.reason, note: x.admin_note || "",
    name: (people[x.user_id] || {}).full_name || "—", email: (people[x.user_id] || {}).email || "",
    college: cols[x.user_id] || "",
    createdAt: x.created_at, decidedAt: x.decided_at, usedAt: x.used_at
  }));
}
async function peopleById(ids) {
  const uniq = [...new Set(ids.filter(i => UUID.test(String(i))))];
  const out = {};
  if (!uniq.length) return out;
  const r = await S.db("profiles?id=in.(" + uniq.join(",") + ")&select=id,full_name,email");
  if (!r.ok) throw new Error("profiles read failed");
  for (const p of r.j) out[p.id] = p;
  return out;
}
async function listAdmins() {
  const r = await S.db("admins?select=*&order=created_at.asc");
  if (!r.ok) throw new Error("admins read failed");
  const people = await peopleById(r.j.map(x => x.user_id));
  return r.j.map(x => {
    const forms = L.formsOfRow(x);
    return {
      id: x.user_id, role: x.role, createdAt: x.created_at,
      form: x.role === "owner" ? "all" : (forms.length > 1 ? "multi" : forms[0]), forms,
      permissions: x.role === "owner" ? L.PERMS.slice() : (x.permissions || []),
      colleges: x.role === "owner" || !Array.isArray(x.colleges) ? null : x.colleges,
      name: (people[x.user_id] || {}).full_name || "—", email: (people[x.user_id] || {}).email || ""
    };
  });
}
// Responses limited to the admin's colleges.
async function scopedRecords(me) {
  const all = await L.readRecords();
  return me.colleges ? all.filter(x => me.colleges.includes(L.collegeOf(x.a))) : all;
}

// All registered users with their submission status, limited to the admin's colleges
// (a college-scoped admin only sees people whose response is in scope; users without a response need all-college access).
async function listPeople(me) {
  const rows = async (table, sel, order) => {
    const out = [];
    for (let off = 0; off < 5000; off += 1000) {
      const r = await S.db(table + "?select=" + sel + "&order=" + order + "&limit=1000&offset=" + off);
      if (!r.ok) throw new Error(table + " read failed");
      out.push(...r.j);
      if (r.j.length < 1000) break;
    }
    return out;
  };
  const [profiles, resps, reqs, adms] = await Promise.all([
    rows("profiles", "id,full_name,email,nid_last4,created_at", "created_at.desc"),
    rows("responses", "user_id,answers,created_at,updated_at", "updated_at.desc"),
    rows("edit_requests", "user_id,status,created_at", "created_at.desc"),
    rows("admins", "user_id,role", "created_at.asc")
  ]);
  const rm = {}, qm = {}, am = {};
  for (const x of resps) rm[x.user_id] = x;
  for (const x of reqs) if (!qm[x.user_id]) qm[x.user_id] = x.status;
  for (const x of adms) am[x.user_id] = x.role;
  const out = [];
  for (const p of profiles) {
    const r = rm[p.id], college = r ? L.collegeOf(r.answers) : "";
    if (me.colleges && !(r && me.colleges.includes(college))) continue;
    out.push({
      id: p.id, name: p.full_name || "", email: p.email || "", last4: p.nid_last4 || "", createdAt: p.created_at,
      submitted: !!r, college, hours: r ? (+r.answers["27"] > 0 ? +r.answers["27"] : null) : null, submittedAt: r ? r.created_at : null, updatedAt: r ? r.updated_at : null,
      others: r && r.answers["19"] === "نعم" && Array.isArray(r.answers["20"]) ? r.answers["20"].filter(x => typeof x === "string" && x !== college).slice(0, 12) : [],
      request: qm[p.id] || "", role: am[p.id] || ""
    });
  }
  return out;
}

module.exports = async (req, res) => {
  if (!L.secretOk() || !S.configured()) return L.send(res, 503, { ok: false, error: "not_configured" });

  try {
    if (req.method === "GET") {
      const me = await L.adminOf(req);
      if (!me) return L.send(res, 401, { ok: false });
      if (!L.canForm(me, "staff")) return L.send(res, 403, { ok: false, error: "forbidden_form", form: me.form, forms: me.forms });
      const owner = me.role === "owner";
      const [settings, records, requests, admins, mine, people] = await Promise.all([
        L.can(me, "settings") ? L.readSettings(true) : null,
        L.can(me, "data") ? scopedRecords(me) : [],
        L.can(me, "requests") ? listRequests(me) : [],
        owner ? listAdmins() : [],
        peopleById([me.uid]),
        L.can(me, "data") ? listPeople(me) : []
      ]);
      return L.send(res, 200, {
        ok: true, me: meView(me, mine[me.uid]), colleges: COLLEGES,
        settings: settings ? view(settings) : null, records, requests, admins, people
      });
    }

    if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return L.send(res, 405, { ok: false }); }
    if (!L.sameOrigin(req)) return L.send(res, 403, { ok: false });
    if (!/^application\/json/i.test(req.headers["content-type"] || "")) return L.send(res, 415, { ok: false });
    if (Number(req.headers["content-length"] || 0) > MAX_BODY) return L.send(res, 413, { ok: false });
    let b = req.body;
    if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { return L.send(res, 400, { ok: false }); } }
    if (!b || typeof b !== "object" || Array.isArray(b)) return L.send(res, 400, { ok: false });

    /* ---- login: an admin account's own email + password ---- */
    if (b.action === "login") {
      const ip = L.clientIp(req), email = S.normEmail(b.email);
      if (blocked("ip:" + ip) || blocked("em:" + email)) return L.send(res, 429, { ok: false }, { "Retry-After": "900" });
      const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
      if (S.validEmail(email) && password) {
        const r = await S.auth("/token?grant_type=password", { email, password });
        const uid = r.ok && r.j && r.j.user && r.j.user.id;
        if (uid && await L.isAdminUser(uid)) {
          await L.logEvent(req, { uid, email, action: "admin_login" });
          return L.send(res, 200, { ok: true }, { "Set-Cookie": L.makeCookie(uid, SESSION_SEC) });
        }
      }
      // same answer for "unknown email", "wrong password" and "not an admin"
      failed("ip:" + ip); if (email) failed("em:" + email);
      await L.logEvent(req, { email, action: "admin_login_failed" });
      await wait(600);
      return L.send(res, 401, { ok: false });
    }
    if (b.action === "logout") {
      const uid = L.adminCookieUid(req);
      if (uid) await L.logEvent(req, { uid, action: "admin_logout" });
      return L.send(res, 200, { ok: true }, { "Set-Cookie": L.clearCookie() });
    }

    const me = await L.adminOf(req);
    if (!me) return L.send(res, 401, { ok: false });
    if (!L.canForm(me, "staff")) return L.send(res, 403, { ok: false, error: "forbidden_form" });
    const owner = me.role === "owner";

    if (b.action === "settings") {
      if (!L.can(me, "settings")) return L.send(res, 403, { ok: false, error: "forbidden" });
      const state = b.state === "closed" ? "closed" : b.state === "open" ? "open" : null;
      if (!state) return L.send(res, 400, { ok: false });
      let closeAt = "";
      if (b.closeAtLocal) {
        closeAt = L.cairoToISO(String(b.closeAtLocal));
        if (!closeAt) return L.send(res, 400, { ok: false, error: "bad_date" });
      }
      const message = L.cleanText(b.message, 500) || L.DEFAULT_MESSAGE;
      const s = { state, closeAt, message };
      await L.writeSettings(s);
      await L.logEvent(req, { uid: me.uid, action: "settings_update", detail: { state, closeAt: closeAt || "", message: message.slice(0, 120) } });
      return L.send(res, 200, { ok: true, settings: view(s) });
    }

    /* ---- edit requests: approve = the user may edit exactly once; reject / revoke = no edit ---- */
    if (b.action === "decide") {
      if (!L.can(me, "requests")) return L.send(res, 403, { ok: false, error: "forbidden" });
      const id = String(b.id || "");
      if (!UUID.test(id)) return L.send(res, 400, { ok: false });
      const approve = b.decision === "approve";
      if (!approve && b.decision !== "reject") return L.send(res, 400, { ok: false });
      const note = L.cleanText(b.note, 300);
      // a college-limited admin may only decide requests of people in their colleges
      if (me.colleges) {
        const q = await S.db("edit_requests?id=eq." + enc(id) + "&select=user_id&limit=1");
        if (!q.ok) return L.send(res, 502, { ok: false });
        if (!q.j[0]) return L.send(res, 409, { ok: false, error: "not_pending" });
        const cols = await collegesByUser([q.j[0].user_id]);
        if (!L.inScope(me, cols[q.j[0].user_id] || "")) return L.send(res, 403, { ok: false, error: "forbidden" });
      }
      // approve only works on a pending request; reject also revokes an approval that was not used yet
      const from = approve ? "eq.pending" : "in.(pending,approved)";
      const u = await S.db("edit_requests?id=eq." + enc(id) + "&status=" + from + "&select=id,user_id", {
        method: "PATCH", headers: { Prefer: "return=representation" },
        body: { status: approve ? "approved" : "rejected", admin_note: note, decided_at: new Date().toISOString(), decided_by: me.uid }
      });
      if (!u.ok) return L.send(res, 502, { ok: false });
      if (!Array.isArray(u.j) || !u.j.length) return L.send(res, 409, { ok: false, error: "not_pending" });
      await L.logEvent(req, { uid: me.uid, action: "edit_decide", target: u.j[0].user_id, detail: { decision: approve ? "approve" : "reject", note } });
      return L.send(res, 200, { ok: true, requests: await listRequests(me) });
    }

    /* ---- admin management (owner only) ---- */
    if (b.action === "addadmin") {
      if (!owner) return L.send(res, 403, { ok: false });
      const email = S.normEmail(b.email);
      if (!S.validEmail(email)) return L.send(res, 400, { ok: false, error: "bad_email" });
      const grant = readGrant(b);
      if (!grant) return L.send(res, 400, { ok: false, error: "bad_grant" });
      const p = await S.db("profiles?email=eq." + enc(email) + "&select=id&limit=1");
      if (!p.ok) return L.send(res, 502, { ok: false });
      if (!p.j[0]) return L.send(res, 404, { ok: false, error: "not_found" }); // the person must register first
      const ex = await S.db("admins?user_id=eq." + enc(p.j[0].id) + "&select=user_id&limit=1");
      if (!ex.ok) return L.send(res, 502, { ok: false });
      if (ex.j[0]) return L.send(res, 409, { ok: false, error: "already_admin" });
      let ins = await S.db("admins", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: { user_id: p.j[0].id, role: "admin", permissions: grant.permissions, colleges: grant.colleges, form: grant.form, forms: grant.forms }
      });
      if (!ins.ok && ins.status === 400) {
        if (grant.forms.length > 1 || grant.permissions.includes("preview")) return L.send(res, 400, { ok: false, error: "need_migration" });
        ins = await S.db("admins", { method: "POST", headers: { Prefer: "return=minimal" }, body: { user_id: p.j[0].id, role: "admin", permissions: grant.permissions, colleges: grant.colleges, form: grant.form } });
      }
      if (!ins.ok) return L.send(res, 502, { ok: false });
      await L.logEvent(req, { uid: me.uid, action: "admin_add", target: p.j[0].id, targetEmail: email, detail: { permissions: grant.permissions, colleges: grant.colleges, form: grant.form, forms: grant.forms } });
      return L.send(res, 200, { ok: true, admins: await listAdmins() });
    }
    if (b.action === "updateadmin") {
      if (!owner) return L.send(res, 403, { ok: false });
      const id = String(b.id || "");
      if (!UUID.test(id)) return L.send(res, 400, { ok: false });
      const grant = readGrant(b);
      if (!grant) return L.send(res, 400, { ok: false, error: "bad_grant" });
      // never the owner (role=eq.admin), so the owner can't lock themselves out
      let u = await S.db("admins?user_id=eq." + enc(id) + "&role=eq.admin&select=user_id", {
        method: "PATCH", headers: { Prefer: "return=representation" },
        body: { permissions: grant.permissions, colleges: grant.colleges, form: grant.form, forms: grant.forms }
      });
      if (!u.ok && u.status === 400) {
        if (grant.forms.length > 1 || grant.permissions.includes("preview")) return L.send(res, 400, { ok: false, error: "need_migration" });
        u = await S.db("admins?user_id=eq." + enc(id) + "&role=eq.admin&select=user_id", { method: "PATCH", headers: { Prefer: "return=representation" }, body: { permissions: grant.permissions, colleges: grant.colleges, form: grant.form } });
      }
      if (!u.ok) return L.send(res, 502, { ok: false });
      if (!Array.isArray(u.j) || !u.j.length) return L.send(res, 404, { ok: false, error: "not_found" });
      await L.logEvent(req, { uid: me.uid, action: "admin_update", target: id, detail: { permissions: grant.permissions, colleges: grant.colleges, form: grant.form, forms: grant.forms } });
      return L.send(res, 200, { ok: true, admins: await listAdmins() });
    }
    if (b.action === "removeadmin") {
      if (!owner) return L.send(res, 403, { ok: false });
      const id = String(b.id || "");
      if (!UUID.test(id)) return L.send(res, 400, { ok: false });
      if (id === me.uid) return L.send(res, 400, { ok: false, error: "self" });
      const d = await S.db("admins?user_id=eq." + enc(id) + "&role=eq.admin", { method: "DELETE", headers: { Prefer: "return=minimal" } }); // never the owner
      if (!d.ok) return L.send(res, 502, { ok: false });
      await L.logEvent(req, { uid: me.uid, action: "admin_remove", target: id });
      return L.send(res, 200, { ok: true, admins: await listAdmins() });
    }

    /* ---- reset a user's password (users have no reset option of their own) ---- */
    if (b.action === "resetpw") {
      if (!L.can(me, "passwords")) return L.send(res, 403, { ok: false, error: "forbidden" });
      const email = S.normEmail(b.email);
      if (!S.validEmail(email)) return L.send(res, 400, { ok: false, error: "bad_email" });
      if (!S.validPassword(b.password)) return L.send(res, 400, { ok: false, error: "bad_password" });
      const p = await S.db("profiles?email=eq." + enc(email) + "&select=id&limit=1");
      if (!p.ok) return L.send(res, 502, { ok: false });
      if (!p.j || !p.j[0]) return L.send(res, 404, { ok: false, error: "not_found" });
      const target = p.j[0].id;
      // a college-limited admin may only reset people whose response belongs to their colleges
      if (me.colleges) {
        const cols = await collegesByUser([target]);
        if (!L.inScope(me, cols[target] || "")) return L.send(res, 404, { ok: false, error: "not_found" });
      }
      // An admin account's password can only be changed by that admin (account page) or, for plain admins, by the owner.
      const t = await S.db("admins?user_id=eq." + enc(target) + "&select=role&limit=1");
      if (!t.ok) return L.send(res, 502, { ok: false });
      if (t.j[0] && target !== me.uid && !(owner && t.j[0].role !== "owner")) return L.send(res, 403, { ok: false, error: "protected" });
      const u = await S.admin("/users/" + enc(target), { method: "PUT", body: { password: b.password } });
      if (!u.ok) return L.send(res, 502, { ok: false });
      await L.logEvent(req, { uid: me.uid, action: "password_reset", target, targetEmail: email });
      return L.send(res, 200, { ok: true });
    }

    /* ---- one person in full (data permission, college scope): by user id ---- */
    if (b.action === "person") {
      if (!L.can(me, "data")) return L.send(res, 403, { ok: false, error: "forbidden" });
      const uid = String(b.id || "");
      if (!UUID.test(uid)) return L.send(res, 400, { ok: false });
      const [pr, rr, qr, ar] = await Promise.all([
        S.db("profiles?id=eq." + enc(uid) + "&select=id,full_name,email,nid_last4,nid_enc,created_at&limit=1"),
        S.db("responses?user_id=eq." + enc(uid) + "&select=answers,history,created_at,updated_at&limit=1"),
        S.db("edit_requests?user_id=eq." + enc(uid) + "&select=id,reason,status,admin_note,created_at,decided_at,used_at&order=created_at.desc&limit=50"),
        S.db("admins?user_id=eq." + enc(uid) + "&select=role&limit=1")
      ]);
      if (!pr.ok || !rr.ok || !qr.ok || !ar.ok) return L.send(res, 502, { ok: false });
      const p = pr.j[0], r = rr.j[0];
      if (!p || (me.colleges && !(r && L.inScope(me, L.collegeOf(r.answers))))) return L.send(res, 404, { ok: false, error: "not_found" });
      let nid = "";
      try { nid = p.nid_enc ? S.nidDec(p.nid_enc) || "" : ""; } catch (e) {}
      await L.logEvent(req, { uid: me.uid, action: "user_view", target: p.id, targetEmail: p.email });
      return L.send(res, 200, {
        ok: true,
        person: { id: p.id, name: p.full_name || "", email: p.email || "", nid, last4: p.nid_last4 || "", createdAt: p.created_at, role: (ar.j[0] || {}).role || "" },
        response: r ? { answers: r.answers || {}, history: Array.isArray(r.history) ? r.history : [], createdAt: r.created_at, updatedAt: r.updated_at } : null,
        requests: qr.j.map(x => ({ id: x.id, reason: x.reason, status: x.status, note: x.admin_note || "", createdAt: x.created_at, decidedAt: x.decided_at, usedAt: x.used_at }))
      });
    }

    /* ---- actions on one person: delete the form, allow one form edit, edit the name ---- */
    if (b.action === "person_act") {
      const uid = String(b.id || ""), act = String(b.act || "");
      if (!UUID.test(uid) || !["delete_form", "grant_edit", "edit_name", "edit_nid"].includes(act)) return L.send(res, 400, { ok: false });
      if (!L.can(me, act === "edit_name" || act === "edit_nid" ? "data" : "requests")) return L.send(res, 403, { ok: false, error: "forbidden" });
      const [pr, rr, ar] = await Promise.all([
        S.db("profiles?id=eq." + enc(uid) + "&select=id,full_name,email&limit=1"),
        S.db("responses?user_id=eq." + enc(uid) + "&select=id,answers&limit=1"),
        S.db("admins?user_id=eq." + enc(uid) + "&select=role&limit=1")
      ]);
      if (!pr.ok || !rr.ok || !ar.ok) return L.send(res, 502, { ok: false });
      const p = pr.j[0], r = rr.j[0];
      if (!p) return L.send(res, 404, { ok: false, error: "not_found" });
      if (me.colleges && !(r && L.inScope(me, L.collegeOf(r.answers)))) return L.send(res, 404, { ok: false, error: "not_found" });
      if (ar.j[0] && !owner) return L.send(res, 403, { ok: false, error: "forbidden" });
      const now = new Date().toISOString();
      if (act === "edit_name") {
        const name = S.cleanName(b.name);
        if (!S.validName(name)) return L.send(res, 400, { ok: false, error: "name" });
        const u = await S.db("profiles?id=eq." + enc(uid), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { full_name: name } });
        if (!u.ok) return L.send(res, 502, { ok: false });
        await L.logEvent(req, { uid: me.uid, action: "person_act", target: uid, targetEmail: p.email, detail: { act, from: p.full_name, to: name } });
      } else if (act === "edit_nid") {
        const nid = S.EN(b.nid).replace(/\s/g, "");
        if (!S.validNid(nid)) return L.send(res, 400, { ok: false, error: "nid" });
        const hash = S.nidHash(nid);
        const dup = await S.db("profiles?nid_hash=eq." + hash + "&id=neq." + enc(uid) + "&select=id&limit=1");
        if (!dup.ok) return L.send(res, 502, { ok: false });
        if (dup.j.length) return L.send(res, 409, { ok: false, error: "nid_exists" });
        const u = await S.db("profiles?id=eq." + enc(uid), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { nid_hash: hash, nid_enc: S.nidEnc(nid), nid_last4: nid.slice(-4) } });
        if (!u.ok) return L.send(res, u.status === 409 ? 409 : 502, { ok: false, error: u.status === 409 ? "nid_exists" : undefined });
        await L.logEvent(req, { uid: me.uid, action: "person_act", target: uid, targetEmail: p.email, detail: { act, last4: nid.slice(-4) } });
      } else if (act === "grant_edit") {
        if (!r) return L.send(res, 409, { ok: false, error: "no_form" });
        const base = { status: "approved", admin_note: "منح من الإدارة", decided_at: now, decided_by: me.uid };
        const up = await S.db("edit_requests?user_id=eq." + enc(uid) + "&status=eq.pending&select=id", { method: "PATCH", headers: { Prefer: "return=representation" }, body: base });
        if (!up.ok) return L.send(res, 502, { ok: false });
        if (!up.j.length) {
          const ex = await S.db("edit_requests?user_id=eq." + enc(uid) + "&status=eq.approved&select=id&limit=1");
          if (!ex.ok) return L.send(res, 502, { ok: false });
          if (!ex.j.length) {
            const ins = await S.db("edit_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: Object.assign({ user_id: uid, reason: "منح تعديل من الإدارة" }, base) });
            if (!ins.ok) return L.send(res, 502, { ok: false });
          }
        }
        await L.logEvent(req, { uid: me.uid, action: "person_act", target: uid, targetEmail: p.email, detail: { act } });
      } else {
        if (!r) return L.send(res, 409, { ok: false, error: "no_form" });
        await S.db("edit_requests?user_id=eq." + enc(uid) + "&status=in.(pending,approved)", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: { status: "rejected", admin_note: "حُذفت الاستمارة", decided_at: now, decided_by: me.uid } });
        const d = await S.db("responses?user_id=eq." + enc(uid), { method: "DELETE", headers: { Prefer: "return=minimal" } });
        if (!d.ok) return L.send(res, 502, { ok: false });
        await L.logEvent(req, { uid: me.uid, action: "person_act", target: uid, targetEmail: p.email, detail: { act, college: L.collegeOf(r.answers) || "" } });
      }
      return L.send(res, 200, { ok: true });
    }

    /* ---- activity log (owner only): newest first, optional category and e-mail search, paged by id ---- */
    if (b.action === "logs") {
      if (!owner) return L.send(res, 403, { ok: false, error: "forbidden" });
      const cats = {
        accounts: ["signup", "login", "login_failed", "logout", "profile_update"],
        form: ["form_ack", "form_submit", "form_edit"],
        requests: ["edit_request", "edit_cancel", "edit_decide"],
        admin: ["user_view", "person_act", "admin_login", "admin_login_failed", "admin_logout", "settings_update", "admin_add", "admin_update", "admin_remove", "password_reset"]
      };
      const PAGE = 100;
      let path = "activity_logs?select=id,created_at,actor_id,actor_email,action,target_id,target_email,detail,ip&order=id.desc&limit=" + (PAGE + 1);
      if (cats[b.category]) path += "&action=in.(" + cats[b.category].join(",") + ")";
      const q = String(b.q || "").replace(/[^\p{L}\p{N}@._+-]/gu, "").slice(0, 60);
      if (q) path += "&or=(actor_email.ilike.*" + enc(q) + "*,target_email.ilike.*" + enc(q) + "*)";
      if (/^\d{1,15}$/.test(String(b.before || ""))) path += "&id=lt." + b.before;
      const r = await S.db(path);
      if (!r.ok) return L.send(res, 200, { ok: false, error: "no_table" }); // usually: supabase.sql was not run again
      const more = r.j.length > PAGE, rows = r.j.slice(0, PAGE);
      const people = await peopleById(rows.flatMap(x => [x.actor_id, x.target_id]).filter(Boolean));
      const nm = (id, email) => ({ name: (people[id] || {}).full_name || "", email: (people[id] || {}).email || email || "" });
      return L.send(res, 200, {
        ok: true, more,
        logs: rows.map(x => ({ id: x.id, at: x.created_at, action: x.action, actor: nm(x.actor_id, x.actor_email), target: x.target_id || x.target_email ? nm(x.target_id, x.target_email) : null, detail: x.detail || {}, ip: x.ip || "" }))
      });
    }
    return L.send(res, 400, { ok: false });
  } catch (e) {
    console.error("admin failed:", e && e.message);
    return L.send(res, 502, { ok: false });
  }
};
