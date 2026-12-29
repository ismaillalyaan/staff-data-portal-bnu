"use strict";
/* Table and CSV export shared by the staff, labs and faculty forms.
   One row per response, the same columns every time, and values that Excel opens without changing them. */
const CSV_SEP = " ؛ ";

// "2026-12-29 15:04" in Cairo time. Values without a time zone are already Cairo time.
function csvDate(t) {
  t = String(t || "");
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(t)) return t.replace("T", " ").slice(0, 16);
  const d = new Date(t);
  return isNaN(d) ? t : d.toLocaleString("sv-SE", { timeZone: "Africa/Cairo", dateStyle: "short", timeStyle: "short" });
}
// Lists and multi-line answers become one line, so a response never spreads over several rows.
function csvText(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(csvText).filter(Boolean).join(CSV_SEP);
  if (typeof v === "object") return Object.values(v).map(csvText).filter(Boolean).join(" — ");
  return String(v).split(/[\r\n]+/).map(s => s.trim()).filter(Boolean).join(CSV_SEP);
}
function csvCell(v) {
  let s = csvText(v);
  const isoDate = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(s);
  // Excel drops the leading zero of a phone number, rounds long numbers and turns "1-3" into a date.
  // ="..." keeps them as text; only digits and separators can get here, so it cannot carry a formula.
  if (!isoDate && /^\+?\d[\d \/-]*$/.test(s) && (/^(\+|0\d)/.test(s) || /[\/-]/.test(s) || s.replace(/\D/g, "").length > 11)) s = '="' + s + '"';
  else if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // formula injection
  return '"' + s.replace(/"/g, '""') + '"';
}

// Columns of one question: [{ h: title, get: answers => value, optional }]. Optional columns are left out when empty.
function csvColumns(q) {
  const id = q.key || q.id, label = q.label.length > 120 && q.section ? q.section : q.label;
  const isObj = v => v && typeof v === "object" && !Array.isArray(v);
  if (q.type === "group") return [
    ...q.fields.map(f => ({ h: label + " — " + f.label, get: a => isObj(a[id]) ? a[id][f.k] : "" })),
    { h: label, optional: true, get: a => isObj(a[id]) ? "" : a[id] } // answers saved before the question was split
  ];
  if (q.type === "repeat") return [
    { h: q.countLabel || label + " — العدد", get: a => isObj(a[id]) ? a[id].n : a[id] },
    { h: label, get: a => isObj(a[id]) ? (a[id].items || []).map((it, i) => (i + 1) + ") " + q.fields.map(f => csvText(it[f.k])).filter(Boolean).join(" — ")) : "" }
  ];
  const col = { h: label, get: a => a[id] };
  if (q.groupMap && q.groupKey) return [{ h: q.groupLabel || label + " (التصنيف)", get: a => a[q.groupKey] || q.groupMap[a[id]] || "" }, col];
  return [col];
}

// All responses as a table (first row = titles), ready for csvFile() or xlsxFile().
// base: columns before the answers [{ h, get: response => value }]; qs: questions in form order;
// retired: { id: title } of questions that were removed from the form but still have saved answers.
function exportRows(base, qs, list, retired) {
  const known = new Set(qs.flatMap(q => q.keys || [q.key || q.id, q.groupKey]).filter(Boolean).map(String));
  const old = [...new Set(list.flatMap(r => Object.keys(r.a || {})))].filter(k => !known.has(k)).sort((x, y) => parseFloat(x) - parseFloat(y));
  const cols = [
    ...qs.flatMap(q => q.keys ? [{ h: q.label, get: a => q.keys.map(k => a[k]).filter(v => v != null) }] : csvColumns(q)),
    ...old.map(k => ({ h: ((retired || {})[k] || "سؤال " + k) + " (سؤال سابق)", optional: true, get: a => a[k] }))
  ].filter(c => !c.optional || list.some(r => csvText(c.get(r.a || {}))));
  const head = ["م", ...base.map(c => c.h), ...cols.map(c => c.h)];
  const rows = list.map((r, i) => [i + 1, ...base.map(c => c.get(r)), ...cols.map(c => c.get(r.a || {}))]);
  return [head, ...rows];
}
const csvFile = rows => "\uFEFF" + rows.map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
