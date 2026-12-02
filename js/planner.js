// Planificador: reparte el tiempo de cada día entre asignaturas y temas según las fechas de examen
import { S, subj, examTopics, topicMastery, upcomingExams, notesForTopic, today, addDays, daysBetween, weekday } from "./core.js";
import { pickMethod } from "./methods.js";

const round5 = (m) => Math.max(5, Math.round(m / 5) * 5);
// Días de la semana que eliges para cada asignatura (vacío = todos)
// Si eliges fechas exactas en el calendario, solo se estudia esos días; si no, los días de la semana elegidos
export const canStudy = (s, d) => (s?.dates?.length ? s.dates.includes(d) : !s?.days?.length || s.days.includes(weekday(d)));
const allowedBetween = (s, from, to) => { let n = 0; for (let x = from; x < to; x = addDays(x, 1)) if (canStudy(s, x)) n++; return n; };

export function buildPlan(horizon = 120) {
  const start = today(); const exams = upcomingExams();
  const plan = {}; const result = { plan, exams: {} };
  if (!exams.length) return result;
  const lastDay = exams[exams.length - 1].date;
  const useSpaced = !S.profile.methods?.length || S.profile.methods.includes("spaced") || S.profile.methods.includes("flashcards");

  // Cola de trabajo de cada examen (cada tema va al examen más cercano que lo incluye)
  const assigned = new Set(); const work = new Map();
  for (const ex of exams) {
    const s = subj(ex.subjectId);
    const items = examTopics(ex).filter((t) => !assigned.has(t.id)).map((t, i) => {
      assigned.add(t.id);
      const m = topicMastery(t); const per = s.perTopic || 45;
      const need = t.status === 0 ? Math.max(15, per - Math.min(t.spent || 0, per - 15)) : t.status === 1 ? round5(per * 0.35 * (1 - m) + 10) : 0;
      return { t, i, need, kind: t.status === 0 ? "new" : "review", weight: t.weight || 2 };
    }).filter((x) => x.need > 0).sort((a, b) => b.weight - a.weight || a.i - b.i);
    work.set(ex.id, { ex, s, items, remaining: () => items.reduce((a, x) => a + x.need, 0) });
  }
  const reviews = {}; // día -> [{ex, t}]
  const addBlock = (day, b) => (plan[day] ||= []).push(b);
  // Día del simulacro: el último día permitido antes del examen
  for (const w of work.values()) { w.prep = null; for (let x = addDays(w.ex.date, -1); x >= start; x = addDays(x, -1)) if (canStudy(w.s, x)) { w.prep = x; break; } }
  const nextAllowed = (s, from, before) => { for (let x = from; x < before; x = addDays(x, 1)) if (canStudy(s, x)) return x; return null; };

  let seed = 0;
  for (let d = start; d <= lastDay && daysBetween(start, d) < horizon; d = addDays(d, 1)) {
    let cap = S.profile.dailyMin[weekday(d)] ?? 60;
    if (d === start) cap = Math.max(0, cap - S.logs.filter((l) => l.date === d).reduce((a, l) => a + l.min, 0));
    const active = [...work.values()].filter((w) => w.ex.date > d);
    // Día del examen
    for (const w of [...work.values()].filter((w) => w.ex.date === d)) addBlock(d, { kind: "examday", subjectId: w.s.id, examId: w.ex.id, min: 0, label: `📝 Examen: ${w.s.name}${w.ex.title && w.ex.title !== "Examen" ? " · " + w.ex.title : ""}` });
    if (cap <= 0) continue;
    // Día anterior: simulacro
    for (const w of active.filter((w) => w.prep === d)) {
      const min = Math.min(cap, 45); cap -= min;
      addBlock(d, { kind: "exam", subjectId: w.s.id, examId: w.ex.id, min, method: "practice", label: `Simulacro de examen de ${w.s.name} y repaso de fallos` });
    }
    // Repasos espaciados que tocan hoy
    for (const r of (reviews[d] || []).filter((r) => r.ex.date > d && canStudy(r.s, d)).slice(0, 4)) {
      if (cap < 10) break; const min = 15; cap -= min;
      addBlock(d, { kind: "spaced", subjectId: r.s.id, examId: r.ex.id, topicId: r.t.id, min, method: "flashcards", label: `Repaso espaciado: ${r.t.title}` });
    }
    // Reparto del resto según urgencia (trabajo pendiente / días que quedan)
    const urg = active.filter((w) => canStudy(w.s, d)).map((w) => ({ w, u: w.remaining() / Math.max(1, allowedBetween(w.s, d, w.ex.date) - (w.prep && w.prep > d ? 1 : 0)) })).filter((x) => x.u > 0);
    const su = urg.reduce((a, x) => a + x.u, 0);
    if (!su) continue;
    let alloc = urg.map((x) => ({ w: x.w, min: Math.min(x.w.remaining(), Math.max(20, round5((cap * x.u) / su))) }));
    let total = alloc.reduce((a, x) => a + x.min, 0);
    alloc.sort((a, b) => a.w.ex.date.localeCompare(b.w.ex.date));
    while (total > cap && alloc.length) { const last = alloc[alloc.length - 1]; const cut = Math.min(last.min, total - cap); last.min -= cut; total -= cut; if (last.min < 15) { total -= last.min; alloc.pop(); } }
    for (const { w, min } of alloc) {
      let left = min;
      while (left >= 10 && w.items.length) {
        const it = w.items[0]; const take = Math.min(it.need, left);
        const finishes = take >= it.need;
        const m = pickMethod(it.kind, S.profile, seed++);
        addBlock(d, { kind: it.kind, subjectId: w.s.id, examId: w.ex.id, topicId: it.t.id, min: take, method: m?.id, label: `${it.kind === "new" ? "Aprender" : "Repasar"}: ${it.t.title}${finishes ? "" : " (continúa)"}`, notes: notesForTopic(w.s.id, it.t).map((n) => n.id) });
        it.need -= take; left -= take;
        if (finishes) {
          w.items.shift();
          if (useSpaced) [1, 3, 7].forEach((k) => { const rd = nextAllowed(w.s, addDays(d, k), w.ex.date); if (rd) (reviews[rd] ||= []).push({ ex: w.ex, s: w.s, t: it.t }); });
        }
      }
    }
  }
  for (const [id, w] of work) {
    const left = w.remaining(); const days = Math.max(1, allowedBetween(w.s, start, w.ex.date));
    result.exams[id] = { left, leftTopics: w.items.map((x) => x.t.title), extraPerDay: Math.ceil(left / days) };
  }
  return result;
}

export function forecast(ex, planRes) {
  const f = planRes.exams[ex.id] || { left: 0, leftTopics: [], extraPerDay: 0 };
  const ts = examTopics(ex); const done = ts.length ? ts.filter((t) => t.status > 0).length / ts.length : 0;
  const daysLeft = daysBetween(today(), ex.date);
  let level = "ok", label = "Llegas con margen";
  if (!ts.length) { level = "warn"; label = "Añade los temas"; }
  else if (f.left === 0 && done === 1) label = "Temario completo: solo repasar";
  else if (daysLeft <= 0) { level = "bad"; label = "Es hoy"; }
  else if (f.left > 0) { level = f.left > 120 || f.leftTopics.length > 1 ? "bad" : "warn"; label = level === "bad" ? "Con tu tiempo no llegas" : "Vas justo"; }
  return { ...f, done, daysLeft, level, label };
}
