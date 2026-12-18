// Utilidades y estado global de Apuntia
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const uid = () => Math.random().toString(36).slice(2, 10);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return ymd(x); };
export const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
export const weekday = (d) => (new Date(d + "T12:00:00").getDay() + 6) % 7; // 0 = lunes
export const fmtDate = (d, opt = { weekday: "short", day: "numeric", month: "short" }) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", opt);
export const fmtTime = (ms) => new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
export const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`);
export const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export const COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"]; // paleta categórica validada (CVD)
export const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600); };

// ---------- Estado ----------
const KEY = "apuntia-v2";
const blank = () => ({
  profile: { name: "", center: "", centerUrl: "", region: "", level: "", course: "", dailyMin: [90, 90, 90, 90, 60, 30, 30], style: null, methods: [], onboarded: false },
  subjects: [], exams: [], notes: [], decks: [], quizzes: [], quizHist: [], logs: [], pastExams: [],
  pomo: { work: 25, short: 5, long: 15, cycles: 4, autoStart: false },
  timer: null, apiKey: "",
});
export let S = load();
export const save = () => localStorage.setItem(KEY, JSON.stringify(S));
export const replaceState = (d) => { S = Object.assign(blank(), d); save(); };
export const resetState = () => { S = blank(); save(); };

function load() {
  const v2 = localStorage.getItem(KEY);
  if (v2) { const d = JSON.parse(v2); const b = blank(); return { ...b, ...d, profile: { ...b.profile, ...d.profile }, pomo: { ...b.pomo, ...d.pomo } }; }
  // Migración desde la versión 1
  const v1 = JSON.parse(localStorage.getItem("apuntia-v1") || "null"); const s = blank();
  if (v1) {
    (v1.exams || []).forEach((e, i) => {
      s.subjects.push({ id: e.id, name: e.name, color: COLORS[i % COLORS.length], perTopic: e.perTopic || 45, topics: e.topics || [] });
      s.exams.push({ id: uid(), subjectId: e.id, title: "Examen", date: e.date, time: "09:00", topicIds: [] });
    });
    s.notes = (v1.notes || []).map((n) => ({ ...n, subjectId: n.examId || null }));
    s.decks = (v1.decks || []).map((d) => ({ ...d, subjectId: d.examId || null }));
    s.quizzes = (v1.quizzes || []).map((q) => ({ ...q, subjectId: q.examId || null }));
    s.quizHist = v1.quizHist || []; s.logs = (v1.logs || []).map((l) => ({ ...l, subjectId: l.examId })); s.apiKey = v1.apiKey || "";
    s.profile.onboarded = s.subjects.length > 0;
  }
  return s;
}

// ---------- Consultas ----------
export const subj = (id) => S.subjects.find((s) => s.id === id);
export const topicOf = (sid, tid) => subj(sid)?.topics.find((t) => t.id === tid);
export const examTopics = (ex) => { const s = subj(ex.subjectId); if (!s) return []; return ex.topicIds?.length ? s.topics.filter((t) => ex.topicIds.includes(t.id)) : s.topics; };
export const topicMastery = (t) => t.mastery ?? [0, 0.55, 0.9][t.status || 0];
export const upcomingExams = () => S.exams.filter((e) => e.date >= today() && subj(e.subjectId)).sort((a, b) => a.date.localeCompare(b.date));
export const notesForTopic = (sid, t) => {
  const direct = S.notes.filter((n) => n.subjectId === sid && n.topicId === t.id);
  if (direct.length) return direct;
  const tw = new Set(t.title.toLowerCase().match(/[a-záéíóúñ]{4,}/g) || []);
  return S.notes.filter((n) => n.subjectId === sid && !n.topicId && (n.title.toLowerCase().match(/[a-záéíóúñ]{4,}/g) || []).some((w) => tw.has(w)));
};
export function predictGrade(ex) {
  const ts = examTopics(ex); const tw = ts.reduce((s, t) => s + (t.weight || 2), 0) || 1;
  const base = ts.reduce((s, t) => s + (t.weight || 2) * topicMastery(t), 0) / tw * 10;
  const mock = S.quizHist.filter((h) => h.mock && (h.examId === ex.id || h.subjectId === ex.subjectId) && h.date > addDays(today(), -10)).pop();
  const mockGrade = mock ? (mock.grade ?? (mock.score / mock.total) * 10) : null;
  const grade = mockGrade != null ? 0.5 * base + 0.5 * mockGrade : base;
  const gains = ts.map((t) => ({ t, gain: ((t.weight || 2) * (0.95 - topicMastery(t))) / tw * 10 })).filter((g) => g.gain > 0.05).sort((a, b) => b.gain - a.gain);
  return { grade: Math.max(0, Math.min(10, grade)), base, mockGrade, gains, topics: ts };
}

// Registra tiempo de estudio y actualiza el tema
export function logStudy(min, subjectId, topicId, method, note) {
  if (!min || min < 1) return;
  S.logs.push({ date: today(), min, subjectId: subjectId || null, topicId: topicId || null, method: method || null, ...(note ? { note } : {}) });
  const s = subj(subjectId); const t = s?.topics.find((x) => x.id === topicId);
  if (t) {
    t.spent = (t.spent || 0) + min; const per = s.perTopic || 45;
    if (t.status === 0 && t.spent >= per) { t.status = 1; toast(`“${t.title}” marcado como estudiado`); }
    else if (t.status === 1 && t.spent >= per * 1.5 && topicMastery(t) >= 0.5) t.status = 2;
  }
  save();
}
