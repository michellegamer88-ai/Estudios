import { $, $$, uid, esc, today, addDays, daysBetween, weekday, fmtDate, fmtMin, DAYS, COLORS, toast, S, save, replaceState, resetState,
  subj, topicOf, examTopics, topicMastery, upcomingExams, notesForTopic, predictGrade, logStudy } from "./core.js";
import { local, localCorrect, splitSections, words, stem, STOP } from "./nlp.js";
import { hasAI, aiGenerate, aiCorrect, aiExam, aiVerdict, aiSearchPastExams } from "./ai.js";
import { METHODS, method, STYLE_NAMES, STYLE_DESC, TEST, scoreTest, recommendMethods } from "./methods.js";
import { buildPlan, forecast } from "./planner.js";
import * as pomo from "./pomodoro.js";
import * as ctimer from "./timer.js";
import { readDocument, DOC_ACCEPT, fetchGoogleDoc, parseGoogleLink } from "./docs.js";

// ---------- Navegación y modal ----------
const R = {};
let current = "dashboard";
export function show(view) {
  current = view;
  $$("#nav button, #bottomNav [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  R[view]?.(); window.scrollTo(0, 0);
}
const rerender = () => R[current]?.();
$$("#nav button").forEach((b) => (b.onclick = () => show(b.dataset.view)));
const modal = (html, wide) => { $("#modalBody").innerHTML = html; $("#modal").hidden = false; $(".modal-box").classList.toggle("wide", !!wide); $("#modal").scrollTop = 0; };
const closeModal = () => { $("#modal").hidden = true; $("#modalBody").innerHTML = ""; rerender(); };
$("#modalClose").onclick = closeModal;
$("#modal").addEventListener("mousedown", (e) => { if (e.target.id === "modal" && S.profile.onboarded) closeModal(); });
$("#alarmStop").onclick = pomo.stopAlarm;
const md = (s) => esc(s).split("\n").map((l) => /^#+\s/.test(l) ? `<h3>${l.replace(/^#+\s/, "")}</h3>` : /^\s*[-*]\s/.test(l) ? `<div style="margin-left:${(l.match(/^\s*/)[0].length / 2) * 16 + 8}px">• ${l.replace(/^\s*[-*]\s/, "")}</div>` : l ? `<p>${l}</p>` : "").join("");
const subjOptions = (sel, empty = "(elige asignatura)") => `<option value="">${empty}</option>` + S.subjects.map((s) => `<option value="${s.id}" ${s.id === sel ? "selected" : ""}>${esc(s.name)}</option>`).join("");
const dot = (s) => `<i class="dot" style="background:${s?.color || "#888"}"></i>`;
const methodChip = (id) => { const m = method(id); return m ? `<a href="#" class="mchip" data-method="${m.id}">${m.icon} ${m.name}</a>` : ""; };
const pct = (x) => Math.round(x * 100) + "%";

// Acciones globales por atributos data-*
document.addEventListener("click", (ev) => {
  const a = ev.target.closest("[data-go],[data-method],[data-start],[data-open-note],[data-act]"); if (!a) return;
  if (a.dataset.go) { ev.preventDefault(); closeModalSilently(); show(a.dataset.go); }
  else if (a.dataset.method) { ev.preventDefault(); methodModal(a.dataset.method); }
  else if (a.dataset.start) { const [s, t, m] = a.dataset.start.split("|"); show("timer"); pomo.presetAndStart(s || null, t || null, m || null); }
  else if (a.dataset.openNote) { ev.preventDefault(); noteModal(a.dataset.openNote); }
  else if (a.dataset.act) { ev.preventDefault(); const [act, id] = a.dataset.act.split(":"); const ex = S.exams.find((e) => e.id === id); ({ verdict: profeVerdict, mock: mockSetup, plan1: survivalPlan, grade: gradeToday })[act]?.(ex); }
});
const closeModalSilently = () => { $("#modal").hidden = true; };

// ---------- Lectura de archivos ----------
const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
async function ocrImage(file, onProgress) {
  if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
  const worker = await Tesseract.createWorker("spa", 1, { logger: (m) => m.progress && onProgress?.(`${m.status} ${Math.round(m.progress * 100)}%`) });
  const { data } = await worker.recognize(file); await worker.terminate(); return data.text;
}
async function pdfText(file) {
  const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; let out = "";
  for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const c = await p.getTextContent(); out += c.items.map((x) => x.str + (x.hasEOL ? "\n" : " ")).join("") + "\n\n"; }
  return out;
}
async function fileText(file, progress) {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdfText(file);
  if (file.type.startsWith("image/")) return ocrImage(file, progress);
  const doc = await readDocument(file); if (doc != null) return doc;
  return file.text();
}

// =====================================================================
// REGISTRO (onboarding)
// =====================================================================
let wiz = null;
function onboarding(step = 0) {
  wiz ||= { answers: S.profile.style?.answers || [] };
  const p = S.profile; const steps = ["Bienvenida", "Tus datos", "Asignaturas y exámenes", "Tu tiempo", "Test de estudio", "Tus métodos"];
  const head = `<div class="steps">${steps.map((s, i) => `<span class="${i === step ? "on" : i < step ? "done" : ""}">${i + 1}. ${s}</span>`).join("")}</div>`;
  const nav = (next = "Siguiente") => `<div class="row" style="justify-content:space-between;margin-top:16px">${step ? `<button id="wBack">← Atrás</button>` : "<span></span>"}<button class="primary" id="wNext">${next} →</button></div>`;
  let body = "";
  if (step === 0) body = `<h1>👋 Bienvenido a Apuntia</h1><p>Vamos a crear tu perfil en 3 minutos. Con él, Apuntia:</p>
    <ul><li>Reparte cada día tu tiempo entre asignaturas y temas según tus fechas de examen.</li><li>Te dice si llegas, qué nota sacarías hoy y el Profe Implacable te dice la verdad.</li><li>Te recomienda los métodos de estudio que mejor encajan contigo (test de estilo de aprendizaje).</li><li>Busca exámenes antiguos de tu centro.</li></ul>
    <p class="muted">Tus datos se guardan solo en este dispositivo. No hace falta email ni contraseña.</p>`;
  if (step === 1) body = `<h2>Tus datos</h2><div class="form">
    <label>¿Cómo te llamas?<input id="wName" value="${esc(p.name)}" placeholder="Tu nombre"></label>
    <label>Nivel<select id="wLevel">${["", "ESO", "Bachillerato", "Selectividad / PAU", "FP", "Universidad", "Oposiciones", "Otro"].map((l) => `<option ${p.level === l ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Curso<input id="wCourse" value="${esc(p.course)}" placeholder="p. ej. 2º Bachillerato, 1º Enfermería"></label>
    <label>Centro de estudios<input id="wCenter" value="${esc(p.center)}" placeholder="p. ej. IES Ramiro de Maeztu, Universidad de Sevilla"></label>
    <label>Web del centro (opcional)<input id="wCenterUrl" value="${esc(p.centerUrl)}" placeholder="p. ej. www.iesejemplo.es"></label>
    <label>Comunidad / ciudad<input id="wRegion" value="${esc(p.region)}" placeholder="p. ej. Madrid, Andalucía"></label></div>`;
  if (step === 2) body = `<h2>Tus asignaturas y fechas de examen</h2><p class="muted">Ponles el nombre que quieras. Puedes añadir varios exámenes por asignatura (parciales, finales…). Los temas los añades después (a mano, con foto del índice o subiendo apuntes).</p>
    <div id="wSubjects">${S.subjects.map((s) => wizSubjectRow(s)).join("")}</div>
    <form id="wAddSubj" class="row"><input name="n" placeholder="Nueva asignatura (p. ej. Biología, Derecho Civil II)" style="flex:1" required><button>+ Añadir asignatura</button></form>`;
  if (step === 3) body = `<h2>¿Cuánto tiempo puedes estudiar cada día?</h2><p class="muted">El calendario repartirá este tiempo entre tus asignaturas.</p>
    <div class="days">${DAYS.map((d, i) => `<label>${d}<input type="number" min="0" step="15" data-day="${i}" value="${p.dailyMin[i]}"> min</label>`).join("")}</div>
    <h2>¿Qué días quieres estudiar cada asignatura?</h2><p class="muted">Marca los días de la semana. Después, en 📅 Calendario, también podrás elegir días exactos (por ejemplo, el 3, el 7 y el 10).</p>${weekGrid()}`;
  if (step === 4) body = `<h2>Test: ¿cómo aprendes mejor?</h2><p class="muted">Responde con sinceridad, no hay respuestas buenas o malas.</p>
    ${TEST.map((q, i) => `<div class="tq"><b>${i + 1}. ${esc(q.q)}</b>${q.o.map((o, k) => `<label class="topt"><input type="radio" name="q${i}" value="${k}" ${wiz.answers[i] === k ? "checked" : ""}> ${esc(o[0])}</label>`).join("")}</div>`).join("")}`;
  if (step === 5) {
    const st = S.profile.style; const rec = recommendMethods(st); if (!p.methods?.length) p.methods = rec;
    body = `<h2>Tu forma de estudiar</h2>${styleCard(st)}
      <h2>Elige tus métodos de estudio</h2><p class="muted">Te marcamos los recomendados para ti. Toca “¿Qué es?” para ver cómo funciona cada uno. Puedes cambiarlos cuando quieras en 🧭 Métodos.</p>
      <div class="mgrid">${METHODS.map((m) => methodPick(m, rec)).join("")}</div>`;
  }
  modal(head + body + nav(step === 5 ? "Empezar a estudiar" : step === 0 ? "Crear mi perfil" : "Siguiente"), true);
  $("#wBack") && ($("#wBack").onclick = () => onboarding(step - 1));
  if (step === 2) bindWizSubjects();
  if (step === 5) bindMethodPick();
  $("#wNext").onclick = () => {
    if (step === 1) Object.assign(p, { name: $("#wName").value.trim(), level: $("#wLevel").value, course: $("#wCourse").value.trim(), center: $("#wCenter").value.trim(), centerUrl: $("#wCenterUrl").value.trim(), region: $("#wRegion").value.trim() });
    if (step === 2 && !S.subjects.length) return toast("Añade al menos una asignatura");
    if (step === 3) $$("[data-day]").forEach((i) => (p.dailyMin[+i.dataset.day] = Math.max(0, +i.value || 0)));
    if (step === 4) {
      TEST.forEach((_, i) => { const c = $(`input[name=q${i}]:checked`); wiz.answers[i] = c ? +c.value : undefined; });
      if (wiz.answers.filter((x) => x != null).length < TEST.length) return toast("Responde todas las preguntas");
      p.style = { ...scoreTest(wiz.answers), answers: wiz.answers }; p.methods = recommendMethods(p.style);
    }
    save();
    if (step === 5) { p.onboarded = true; save(); wiz = null; closeModal(); show("dashboard"); toast(`¡Listo${p.name ? ", " + p.name : ""}! Este es tu plan.`); return; }
    onboarding(step + 1);
  };
}
function wizSubjectRow(s) {
  const exs = S.exams.filter((e) => e.subjectId === s.id);
  return `<div class="card sub" data-sid="${s.id}"><div class="row">${dot(s)}<b style="flex:1">${esc(s.name)}</b><button class="small danger" data-wdel>✕</button></div>
    ${exs.map((e) => `<div class="muted">📝 ${esc(e.title)} · ${fmtDate(e.date)} <a href="#" data-wdelex="${e.id}">quitar</a></div>`).join("")}
    <div class="row"><input type="date" data-wdate><input data-wtitle placeholder="Nombre (p. ej. Parcial 1, Final)" value="Examen"><button class="small" data-wex>+ Fecha de examen</button></div></div>`;
}
function bindWizSubjects() {
  $("#wAddSubj").onsubmit = (e) => { e.preventDefault(); S.subjects.push({ id: uid(), name: e.target.n.value.trim(), color: COLORS[S.subjects.length % COLORS.length], perTopic: 45, topics: [] }); save(); onboarding(2); };
  $("#wSubjects").onclick = (e) => {
    const card = e.target.closest("[data-sid]"); if (!card) return; const sid = card.dataset.sid;
    if (e.target.hasAttribute("data-wdel")) { S.subjects = S.subjects.filter((s) => s.id !== sid); S.exams = S.exams.filter((x) => x.subjectId !== sid); save(); onboarding(2); }
    if (e.target.dataset.wdelex) { e.preventDefault(); S.exams = S.exams.filter((x) => x.id !== e.target.dataset.wdelex); save(); onboarding(2); }
    if (e.target.hasAttribute("data-wex")) { const d = $("[data-wdate]", card).value; if (!validDate(d)) return toast("Elige una fecha completa y válida"); S.exams.push({ id: uid(), subjectId: sid, title: $("[data-wtitle]", card).value || "Examen", date: d, time: "09:00", topicIds: [] }); save(); onboarding(2); }
  };
}
function styleCard(st) {
  if (!st) return `<div class="card">Aún no has hecho el test de estilo de aprendizaje. <button class="small primary" id="doTest">Hacer test</button></div>`;
  const dom = st.dominant.map((d) => STYLE_NAMES[d]).join(" + ");
  const hab = { focus: `Te concentras unos ${st.habits.focus} min seguidos.`, memory: { forget: "Olvidas rápido → la repetición espaciada es clave.", understand: "Memorizas sin entender → Feynman y explicar en voz alta.", blank: "Te quedas en blanco → simulacros y recuerdo activo.", ok: "Te va bien → afinamos la eficiencia." }[st.habits.memory], problem: { procrastinate: "Procrastinas → Pomodoro y empezar por 5 minutos.", organize: "Te organizas mal → deja que Apuntia te haga el calendario.", efficiency: "Rindes poco → menos releer, más recordar y practicar.", nerves: "Nervios → muchos simulacros en condiciones de examen." }[st.habits.problem] };
  return `<div class="card"><h3>Eres principalmente: ${dom}</h3>
    ${Object.entries(st.pct).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="row"><span style="width:180px">${STYLE_NAMES[k]}</span><div class="bar" style="flex:1"><i style="width:${v}%"></i></div><span style="width:40px">${v}%</span></div>`).join("")}
    ${st.dominant.map((d) => `<p>👉 ${STYLE_DESC[d]}</p>`).join("")}
    <p class="muted">${Object.values(hab).filter(Boolean).join(" ")}</p>
    <p class="muted">Nota: los estilos de aprendizaje indican preferencias. Las técnicas con más evidencia (recuerdo activo, repetición espaciada y simulacros) funcionan para todos, por eso siempre te las recomendamos.</p></div>`;
}
const methodPick = (m, rec) => `<label class="mcard ${S.profile.methods.includes(m.id) ? "on" : ""}"><input type="checkbox" data-mpick="${m.id}" ${S.profile.methods.includes(m.id) ? "checked" : ""}>
  <span class="mi">${m.icon}</span><b>${m.name}</b>${rec?.includes(m.id) ? ` <span class="pill ok">Recomendado</span>` : ""}
  <span class="muted">${"★".repeat(m.evidence)}${"☆".repeat(3 - m.evidence)} evidencia · ${m.styles.length === 4 ? "para todos" : m.styles.split("").map((x) => STYLE_NAMES[x]).join(", ")}</span>
  <a href="#" data-method="${m.id}">¿Qué es?</a></label>`;
function bindMethodPick() {
  $$("[data-mpick]").forEach((c) => (c.onchange = () => { const id = c.dataset.mpick; const set = new Set(S.profile.methods); c.checked ? set.add(id) : set.delete(id); S.profile.methods = [...set]; c.closest(".mcard").classList.toggle("on", c.checked); save(); }));
}
function methodModal(id) {
  const m = method(id); if (!m) return;
  const prev = $("#modal").hidden ? null : $("#modalBody").innerHTML;
  const html = `<h2>${m.icon} ${m.name}</h2><p>${m.desc}</p><h3>Cómo se hace</h3><ol>${m.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
    <p><b>Ideal para:</b> ${m.best}</p><p class="muted">Evidencia científica: ${"★".repeat(m.evidence)}${"☆".repeat(3 - m.evidence)} · Estilo: ${m.styles.length === 4 ? "sirve para todos" : m.styles.split("").map((x) => STYLE_NAMES[x]).join(", ")}</p>
    ${prev ? `<button id="mBack">← Volver</button>` : ""}`;
  if (prev) {
    const box = document.createElement("div"); box.className = "overlay-card"; box.innerHTML = html.replace(`<button id="mBack">← Volver</button>`, `<button class="primary" id="mBack">Cerrar</button>`);
    document.body.appendChild(box); $("#mBack", box).onclick = () => box.remove();
  } else modal(html);
}

// =====================================================================
// HOY (dashboard)
// =====================================================================
R.dashboard = () => {
  const plan = buildPlan(); const d = today(); const blocks = (plan.plan[d] || []).filter((b) => b.kind !== "examday");
  const todayMin = S.logs.filter((l) => l.date === d).reduce((s, l) => s + l.min, 0);
  const logged = new Set(S.logs.map((l) => l.date)); let streak = 0; for (let i = logged.has(d) ? 0 : 1; logged.has(addDays(d, -i)); i++) streak++;
  const due = S.decks.reduce((s, dk) => s + dk.cards.filter((c) => (c.due || d) <= d).length, 0);
  const ups = upcomingExams();
  const hello = S.profile.name ? `Hola, ${esc(S.profile.name)} 👋` : "Tu plan de hoy";
  $("#view-dashboard").innerHTML = `
    <h1>${hello}</h1>
    <div class="stats">${[["Hoy", fmtMin(todayMin)], ["Racha", streak + " días"], ["Plan de hoy", fmtMin(blocks.reduce((s, b) => s + b.min, 0))], ["Exámenes", ups.length], ["Flashcards pendientes", due]].map(([k, v]) => `<div class="stat"><span class="muted">${k}</span><b>${v}</b></div>`).join("")}</div>
    ${!S.subjects.length ? `<div class="card">Empieza añadiendo tus asignaturas y exámenes. <button class="primary" id="goOnb">Crear mi perfil</button></div>` : ""}
    <div class="card"><h2>📋 Qué estudiar hoy · ${fmtDate(d, { weekday: "long", day: "numeric", month: "long" })}</h2>${blockList(blocks, true) || `<p class="muted">${ups.length ? "Hoy no tienes nada planificado. ¡Descansa o adelanta!" : "Añade fechas de examen y temas para generar tu plan."}</p>`}
    ${due ? `<button data-go="flash">🃏 Repasar ${due} flashcards</button>` : ""}</div>
    <h2>¿Llegas a tus exámenes?</h2>
    <div class="grid">${ups.map((ex) => examCard(ex, plan)).join("") || `<p class="muted">Sin exámenes próximos.</p>`}</div>`;
  $("#goOnb") && ($("#goOnb").onclick = () => onboarding(0));
};
function blockList(blocks, startBtns) {
  return blocks.map((b) => {
    const s = subj(b.subjectId); const t = topicOf(b.subjectId, b.topicId);
    const notes = (b.notes || []).map((id) => S.notes.find((n) => n.id === id)).filter(Boolean);
    return `<div class="block ${b.kind}" style="border-left-color:${s?.color}">
      <div class="row"><span class="bmin">${b.min ? fmtMin(b.min) : ""}</span><b style="flex:1">${esc(s?.name || "")} · ${esc(b.label)}</b>
      ${startBtns && b.min ? `<button class="small primary" data-start="${b.subjectId}|${b.topicId || ""}|${b.method || ""}">▶ Empezar</button>` : ""}
      ${b.kind === "exam" ? `<button class="small" data-act="mock:${b.examId}">📝 Simulacro</button>` : ""}
      ${t && (b.kind === "new" || b.kind === "review") ? `<button class="small" data-explain="${b.subjectId}|${t.id}">🧠 Explícalo</button>` : ""}</div>
      <div class="row muted">${b.method ? "Método: " + methodChip(b.method) : ""} ${notes.map((n) => `<a href="#" data-open-note="${n.id}">📄 ${esc(n.title)}</a>`).join(" ")}</div></div>`;
  }).join("");
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-explain]"); if (b) { const [s, t] = b.dataset.explain.split("|"); explainTopic(subj(s), topicOf(s, t)); } });
function examCard(ex, plan) {
  const s = subj(ex.subjectId); const f = forecast(ex, plan); const g = predictGrade(ex);
  return `<div class="card">
    <div class="row">${dot(s)}<h3 style="flex:1;margin:0">${esc(s.name)}${ex.title !== "Examen" ? " · " + esc(ex.title) : ""}</h3><span class="pill ${f.level}">${f.label}</span></div>
    <div class="muted">${fmtDate(ex.date)} · faltan ${f.daysLeft} días · ${examTopics(ex).length} temas</div>
    <div class="bar"><i style="width:${pct(f.done)};background:${s.color}"></i></div>
    <div class="muted">${pct(f.done)} estudiado · nota estimada hoy <b>${g.grade.toFixed(1)}</b></div>
    ${f.left ? `<div class="muted">⚠️ Faltan ${fmtMin(f.left)} sin hueco en tu calendario: ${esc(f.leftTopics.slice(0, 3).join(", "))}${f.leftTopics.length > 3 ? "…" : ""}. Necesitas +${f.extraPerDay} min/día${s.days?.length ? ` o más días para ${esc(s.name)} (ahora: ${daysLabel(s)})` : ""}.</div>` : ""}
    <div class="tools"><button class="small danger" data-act="verdict:${ex.id}">😈 Profe Implacable</button><button class="small" data-act="mock:${ex.id}">📝 Simulacro real</button><button class="small" data-act="grade:${ex.id}">🎯 Nota hoy</button><button class="small" data-act="plan1:${ex.id}">⚡ Plan 1 min</button></div>
  </div>`;
}

// =====================================================================
// CALENDARIO
// =====================================================================
let calMonth = today().slice(0, 7), calDay = today(), calDaysOpen = null, calPick = null; // calPick: asignatura cuyos días exactos se están eligiendo
document.addEventListener("toggle", (e) => { if (e.target.id === "calDays") calDaysOpen = e.target.open; }, true);
R.calendar = () => {
  const plan = buildPlan(); const [y, m] = calMonth.split("-").map(Number);
  const first = `${calMonth}-01`; const startPad = weekday(first); const nDays = new Date(y, m, 0).getDate();
  let cells = ""; for (let i = 0; i < startPad; i++) cells += `<div class="cday empty"></div>`;
  for (let k = 1; k <= nDays; k++) {
    const d = `${calMonth}-${String(k).padStart(2, "0")}`; const bl = plan.plan[d] || [];
    const bySubj = {}; bl.forEach((b) => b.min && (bySubj[b.subjectId] = (bySubj[b.subjectId] || 0) + b.min));
    const exams = S.exams.filter((e) => e.date === d && subj(e.subjectId));
    const ps = subj(calPick); const picked = ps?.dates?.includes(d);
    const pins = S.subjects.filter((x) => x.dates?.includes(d) && x !== ps);
    cells += `<div class="cday ${d === today() ? "today" : ""} ${!ps && d === calDay ? "sel" : ""} ${d < today() ? "past" : ""} ${ps ? "picking" : ""} ${picked ? "picked" : ""}" data-day="${d}" ${picked ? `style="--pc:${ps.color}"` : ""} ${ps ? `role="button" aria-pressed="${!!picked}" aria-label="${fmtDate(d)}: ${picked ? "quitar" : "estudiar"} ${esc(ps.name)}"` : ""}><span class="cnum">${k}${picked ? ` <b class="pin">📍 ${esc(ps.name.slice(0, 10))}</b>` : ""}${pins.map((x) => `<i class="pindot" style="background:${x.color}" title="Día elegido: ${esc(x.name)}"></i>`).join("")}</span>
      ${exams.map((e) => `<span class="cexam" style="background:${subj(e.subjectId).color}">📝 ${esc(subj(e.subjectId).name)}</span>`).join("")}
      ${Object.entries(bySubj).map(([sid, min]) => `<span class="cchip"><i class="dot" style="background:${subj(sid)?.color}"></i>${esc(subj(sid)?.name.slice(0, 10))} ${min}′</span>`).join("")}</div>`;
  }
  const dayBlocks = plan.plan[calDay] || [];
  $("#view-calendar").innerHTML = `<h1>📅 Calendario de estudio</h1>
    <p class="muted">Se recalcula solo cada vez que estudias, marcas temas o cambias fechas. Reparte tu tiempo diario (${DAYS.map((d, i) => d.slice(0, 2) + " " + S.profile.dailyMin[i] + "′").join(", ")}) <a href="#" id="editTime">cambiar</a>.</p>
    <div class="card pickbar ${calPick ? "active" : ""}">
      <b>📍 Elegir los días exactos de cada asignatura</b>
      <p class="muted small">Elige una asignatura y toca en el calendario los días concretos en que la vas a estudiar. Esos días mandan sobre los días de la semana.</p>
      <div class="row">${S.subjects.map((x) => `<button class="pickchip ${calPick === x.id ? "on" : ""}" data-pick="${x.id}" style="--pc:${x.color}">${dot(x)}${esc(x.name)}${x.dates?.length ? ` <span class="muted small">(${x.dates.filter((d) => d >= today()).length})</span>` : ""}</button>`).join("")}
      ${calPick ? `<button class="primary" data-pick="">✓ Terminar</button>` : ""}</div>
      ${calPick ? `<p class="small">Tocando días para <b>${esc(subj(calPick).name)}</b>: ${subj(calPick).dates?.filter((d) => d >= today()).length || 0} días elegidos${subj(calPick).dates?.length ? ` · <a href="#" id="pickClear">Borrar sus días exactos (volver a días de la semana)</a>` : ""}</p>` : ""}
    </div>
    <details class="card" id="calDays" ${calDaysOpen ? "open" : ""}><summary><b>🔁 O repetir cada semana</b> <span class="muted small">${S.subjects.map((x) => esc(x.name) + ": " + daysLabel(x)).join(" · ")}</span></summary>${weekGrid()}</details>
    <div class="row"><button id="calPrev">←</button><h2 style="margin:0;min-width:200px;text-align:center">${new Date(y, m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" })}</h2><button id="calNext">→</button><button id="calToday">Hoy</button><button id="calIcs">⬇️ Añadir plan a mi calendario (.ics)</button></div>
    <div class="cal"><div class="chead">${DAYS.map((d) => `<span>${d.slice(0, 3)}</span>`).join("")}</div><div class="cgrid">${cells}</div></div>
    <div class="card"><h2>${fmtDate(calDay, { weekday: "long", day: "numeric", month: "long" })} · ${fmtMin(dayBlocks.reduce((s, b) => s + b.min, 0))}</h2>${blockList(dayBlocks, calDay === today()) || `<p class="muted">Nada planificado.</p>`}</div>`;
  const mv = (n) => { const dt = new Date(y, m - 1 + n, 1); calMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`; R.calendar(); };
  $("#calPrev").onclick = () => mv(-1); $("#calNext").onclick = () => mv(1);
  $("#calToday").onclick = () => { calMonth = today().slice(0, 7); calDay = today(); R.calendar(); };
  $$(".cday[data-day]").forEach((c) => (c.onclick = () => {
    const d = c.dataset.day; const ps = subj(calPick);
    if (!ps) { calDay = d; return R.calendar(); }
    if (d < today()) return toast("Ese día ya pasó");
    const cur = ps.dates || [];
    ps.dates = (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]).sort(); save(); R.calendar();
  }));
  $$("[data-pick]").forEach((b) => (b.onclick = () => { calPick = b.dataset.pick || null; if (!calPick) toast("Días guardados. El plan ya está recalculado."); R.calendar(); }));
  $("#pickClear") && ($("#pickClear").onclick = (e) => { e.preventDefault(); const ps = subj(calPick); const old = ps.dates; ps.dates = []; save(); R.calendar(); undoToast(`Días exactos de ${ps.name} borrados`, () => { ps.dates = old; save(); R.calendar(); }); });
  $("#editTime").onclick = (e) => { e.preventDefault(); timeModal(); };
  $("#calIcs").onclick = () => exportPlanICS(plan);
};
// ---------- Qué asignatura estudiar cada día de la semana ----------
const LETTERS = ["L", "M", "X", "J", "V", "S", "D"];
const studiesOn = (s, i) => !s.days?.length || s.days.includes(i);
function toggleStudyDay(s, i) {
  const cur = [0, 1, 2, 3, 4, 5, 6].filter((k) => studiesOn(s, k));
  const next = cur.includes(i) ? cur.filter((k) => k !== i) : [...cur, i].sort((a, b) => a - b);
  if (!next.length) { toast(`Deja al menos un día para ${s.name}`); return false; }
  s.days = next.length === 7 ? [] : next; save(); return true;
}
const daysLabel = (s) => s.dates?.length ? `${s.dates.filter((d) => d >= today()).length} días exactos` : (!s.days?.length ? "todos los días" : s.days.map((i) => DAYS[i].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " y $1"));
function weekGrid() {
  if (!S.subjects.length) return `<p class="muted">Añade asignaturas primero.</p>`;
  return `<div class="scroll"><table class="wgrid"><thead><tr><th>Asignatura</th>${LETTERS.map((l, i) => `<th title="${DAYS[i]}">${l}</th>`).join("")}</tr></thead><tbody>
    ${S.subjects.map((s) => `<tr><td>${dot(s)}${esc(s.name)}</td>${s.dates?.length ? `<td colspan="7" class="muted small">📍 ${daysLabel(s)} elegidos en el calendario</td>` : LETTERS.map((_, i) => `<td><input type="checkbox" data-wg="${s.id}|${i}" ${studiesOn(s, i) ? "checked" : ""} aria-label="${esc(s.name)}: ${DAYS[i]}"></td>`).join("")}</tr>`).join("")}
    <tr class="muted"><td>Tiempo ese día</td>${S.profile.dailyMin.map((m) => `<td>${m}′</td>`).join("")}</tr></tbody></table></div>`;
}
document.addEventListener("change", (e) => {
  const v = e.target.dataset?.wg; if (!v) return; const [sid, i] = v.split("|");
  if (!toggleStudyDay(subj(sid), +i)) { e.target.checked = true; return; }
  if (current === "calendar" && $("#modal").hidden) R.calendar();
});

function timeModal() {
  modal(`<h2>Tiempo de estudio por día</h2><div class="days">${DAYS.map((d, i) => `<label>${d}<input type="number" min="0" step="15" data-day="${i}" value="${S.profile.dailyMin[i]}"> min</label>`).join("")}</div><h3>Qué asignatura cada día</h3>${weekGrid()}<button class="primary" id="tSave">Guardar</button>`);
  $("#tSave").onclick = () => { $$("[data-day]").forEach((i) => (S.profile.dailyMin[+i.dataset.day] = Math.max(0, +i.value || 0))); save(); closeModal(); };
}
function exportPlanICS(plan) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apuntia//ES"]; const st = Date.now();
  for (const [d, bl] of Object.entries(plan.plan)) {
    const total = bl.reduce((s, b) => s + b.min, 0); const ds = d.replace(/-/g, "");
    const desc = bl.map((b) => `${b.min ? b.min + " min · " : ""}${subj(b.subjectId)?.name}: ${b.label}${b.method ? " (" + method(b.method)?.name + ")" : ""}`).join("\\n");
    lines.push("BEGIN:VEVENT", `UID:${ds}-${st}@apuntia`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`, `DTSTART;VALUE=DATE:${ds}`, `DTEND;VALUE=DATE:${addDays(d, 1).replace(/-/g, "")}`, `SUMMARY:📚 Estudiar ${fmtMin(total)}`, `DESCRIPTION:${desc}`, "END:VEVENT");
  }
  S.exams.forEach((e) => { const ds = e.date.replace(/-/g, ""); lines.push("BEGIN:VEVENT", `UID:exam-${e.id}@apuntia`, `DTSTART;VALUE=DATE:${ds}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, "")}`, `SUMMARY:📝 Examen ${subj(e.subjectId)?.name || ""}`, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Examen mañana", "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT"); });
  lines.push("END:VCALENDAR");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" })); a.download = "plan-apuntia.ics"; a.click();
}

// =====================================================================
// ASIGNATURAS, TEMAS Y EXÁMENES
// =====================================================================
R.subjects = () => {
  $("#view-subjects").innerHTML = `<h1>📚 Asignaturas y exámenes</h1>
    <form id="addSubj" class="card row"><input name="n" placeholder="Nombre de la asignatura (el que tú quieras)" style="flex:1" required>
      <input name="c" type="color" value="${COLORS[S.subjects.length % COLORS.length]}" title="Color"><label class="muted">min por tema <input name="p" type="number" value="45" min="10" step="5" style="width:70px"></label><button class="primary">+ Añadir asignatura</button></form>
    ${S.subjects.map(subjectCard).join("") || `<p class="muted">Aún no hay asignaturas.</p>`}`;
  $("#addSubj").onsubmit = (e) => { e.preventDefault(); S.subjects.push({ id: uid(), name: e.target.n.value.trim(), color: e.target.c.value, perTopic: +e.target.p.value || 45, topics: [] }); save(); R.subjects(); };
};
function subjectCard(s) {
  const exs = S.exams.filter((e) => e.subjectId === s.id).sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="card" data-sid="${s.id}">
    <div class="row"><input type="color" value="${s.color}" data-scolor><input class="title-in" value="${esc(s.name)}" data-sname><label class="muted">min/tema <input type="number" value="${s.perTopic}" data-sper style="width:70px"></label><button class="small danger" data-sdel>Eliminar</button></div>
    <div class="row sdays"><span class="muted">📆 Estudiar:</span>${s.dates?.length ? `<span>📍 <b>${daysLabel(s)}</b>: ${s.dates.filter((d) => d >= today()).slice(0, 6).map((d) => fmtDate(d, { day: "numeric", month: "short" })).join(", ")}${s.dates.filter((d) => d >= today()).length > 6 ? "…" : ""}</span><button class="small" data-pickdays>Cambiar días</button>` : `${LETTERS.map((l, i) => `<button class="daychip ${studiesOn(s, i) ? "on" : ""}" data-sday="${i}" title="${DAYS[i]}" aria-pressed="${studiesOn(s, i)}">${l}</button>`).join("")}<span class="muted small">${daysLabel(s)}</span><button class="small primary" data-pickdays>📍 Elegir días exactos</button>`}</div>
    <h3>📝 Exámenes</h3>
    ${exs.map((e) => `<div class="row exrow" data-eid="${e.id}"><input value="${esc(e.title)}" data-etitle style="width:150px"><input type="date" value="${e.date}" data-edate><input type="time" value="${e.time || "09:00"}" data-etime>
      <button class="small" data-etopics>Temas: ${e.topicIds?.length ? e.topicIds.length : "todos"}</button>
      <button class="small" data-act="verdict:${e.id}">😈</button><button class="small" data-act="mock:${e.id}">📝</button><button class="small" data-act="plan1:${e.id}">⚡</button><button class="small danger" data-edel>✕</button></div>`).join("")}
    <div class="row"><input type="date" data-newdate><input data-newtitle placeholder="Parcial 1, Final…" value="Examen" style="width:150px"><button class="small" data-addexam>+ Añadir fecha de examen</button></div>
    <h3>📖 Temas (${s.topics.length})</h3>
    ${s.topics.map((t) => `<div class="topic ${t.status === 2 ? "done" : ""}" data-tid="${t.id}">
      <select data-status>${["Pendiente", "Estudiado", "Dominado"].map((x, i) => `<option value="${i}" ${t.status === i ? "selected" : ""}>${x}</option>`).join("")}</select>
      <span>${esc(t.title)} <span class="muted">${t.mastery != null ? "· dominio " + pct(t.mastery) : ""}${t.spent ? " · " + fmtMin(t.spent) : ""}${notesForTopic(s.id, t).length ? " · 📄" : ""}</span></span>
      <select data-weight title="¿Cuánto puntúa?">${["Puntúa poco", "Puntúa normal", "Puntúa mucho"].map((x, i) => `<option value="${i + 1}" ${(t.weight || 2) === i + 1 ? "selected" : ""}>${x}</option>`).join("")}</select>
      <button class="small" data-explain="${s.id}|${t.id}">🧠</button><button class="small" data-tdel>✕</button></div>`).join("")}
    <form class="row" data-addtopic style="margin-top:8px"><input name="t" placeholder="Nuevo tema (o pega varios, uno por línea)" style="flex:1" required><button>+ Tema</button></form>
    ${folderHTML(s.id, true)}
    <div class="tools"><button class="small" data-ocr>📷 Temas desde foto del índice</button><button class="small" data-sflash>🃏 Flashcards de la asignatura</button><button class="small" data-past>🔎 Exámenes antiguos</button></div>
  </div>`;
}
$("#view-subjects").addEventListener("change", (e) => {
  const card = e.target.closest("[data-sid]"); if (!card || e.target.closest("[data-folder]") || e.target.closest("[data-addtopic]") || e.target.matches("[data-newdate],[data-newtitle]")) return;
  const s = subj(card.dataset.sid); const ex = S.exams.find((x) => x.id === e.target.closest("[data-eid]")?.dataset.eid); const t = s.topics.find((x) => x.id === e.target.closest("[data-tid]")?.dataset.tid);
  const v = e.target.value;
  if (e.target.matches("[data-scolor]")) s.color = v; if (e.target.matches("[data-sname]")) s.name = v.trim() || s.name; if (e.target.matches("[data-sper]")) s.perTopic = +v || 45;
  // Campos del examen: se guardan sin redibujar mientras editas (ver focusout)
  if (ex && e.target.matches("[data-etitle],[data-edate],[data-etime]")) { commitExamField(ex, e.target, false); return; }
  if (t && e.target.matches("[data-status]")) { t.status = +v; if (t.status === 2 && (t.mastery ?? 0) < 0.8) t.mastery = null; }
  if (t && e.target.matches("[data-weight]")) t.weight = +v;
  save(); R.subjects();
});
// La fecha solo cambia si TÚ la cambias y queda completa y válida
const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && +v.slice(0, 4) >= 2000 && +v.slice(0, 4) <= 2100 && !isNaN(new Date(v + "T12:00:00"));
function commitExamField(ex, el, final) {
  const v = el.value;
  if (el.matches("[data-edate]")) {
    if (validDate(v)) { if (v !== ex.date) { ex.date = v; save(); if (final) toast(`📌 Fecha fijada: ${fmtDate(v, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`); } }
    else if (final) { el.value = ex.date; toast("Fecha incompleta o no válida: se mantiene " + fmtDate(ex.date, { day: "numeric", month: "long", year: "numeric" })); }
  } else if (el.matches("[data-etime]")) { if (/^\d{2}:\d{2}$/.test(v)) { ex.time = v; save(); } else if (final) el.value = ex.time || "09:00"; }
  else if (el.matches("[data-etitle]")) { ex.title = v.trim() || "Examen"; save(); }
}
$("#view-subjects").addEventListener("focusout", (e) => {
  const el = e.target; if (!el.matches?.("[data-etitle],[data-edate],[data-etime]")) return;
  const ex = S.exams.find((x) => x.id === el.closest("[data-eid]")?.dataset.eid); if (!ex) return;
  commitExamField(ex, el, true);
  setTimeout(() => { if (!$("#view-subjects").contains(document.activeElement) || !document.activeElement.matches("input,select,textarea")) R.subjects(); }, 0);
});
$("#view-subjects").addEventListener("click", (e) => {
  const card = e.target.closest("[data-sid]"); if (!card || e.target.closest("[data-folder]")) return; const s = subj(card.dataset.sid); const T = e.target;
  const exId = T.closest("[data-eid]")?.dataset.eid; const tId = T.closest("[data-tid]")?.dataset.tid;
  if (T.matches("[data-sdel]") && confirm(`¿Eliminar ${s.name} con sus temas y exámenes?`)) { S.subjects = S.subjects.filter((x) => x !== s); S.exams = S.exams.filter((x) => x.subjectId !== s.id); }
  else if (T.matches("[data-pickdays]")) { calPick = s.id; const nd = s.dates?.find((d) => d >= today()); calMonth = (nd || today()).slice(0, 7); show("calendar"); $(".pickbar")?.scrollIntoView({ block: "start" }); return; }
  else if (T.matches("[data-sday]")) { if (!toggleStudyDay(s, +T.dataset.sday)) return; }
  else if (T.matches("[data-edel]")) S.exams = S.exams.filter((x) => x.id !== exId);
  else if (T.matches("[data-tdel]")) s.topics = s.topics.filter((x) => x.id !== tId);
  else if (T.matches("[data-addexam]")) { const d = $("[data-newdate]", card).value; if (!validDate(d)) return toast("Elige una fecha de examen completa y válida"); S.exams.push({ id: uid(), subjectId: s.id, title: $("[data-newtitle]", card).value || "Examen", date: d, time: "09:00", topicIds: [] }); }
  else if (T.matches("[data-etopics]")) return examTopicsModal(S.exams.find((x) => x.id === exId));
  else if (T.matches("[data-ocr]")) return ocrModal(s);
  else if (T.matches("[data-sflash]")) return deckFromSubject(s);
  else if (T.matches("[data-past]")) return pastExamsModal(s);
  else return;
  save(); R.subjects();
});
$("#view-subjects").addEventListener("submit", (e) => {
  e.preventDefault(); const s = subj(e.target.closest("[data-sid]").dataset.sid);
  e.target.t.value.split("\n").map((x) => x.trim()).filter(Boolean).forEach((title) => s.topics.push({ id: uid(), title, status: 0, weight: 2 }));
  save(); R.subjects();
});
function examTopicsModal(ex) {
  const s = subj(ex.subjectId);
  modal(`<h2>¿Qué temas entran en “${esc(ex.title)}” (${fmtDate(ex.date)})?</h2><p class="muted">Si no marcas ninguno, entran todos.</p>
    ${s.topics.map((t) => `<label class="topt"><input type="checkbox" value="${t.id}" ${ex.topicIds?.includes(t.id) ? "checked" : ""}> ${esc(t.title)}</label>`).join("")}
    <button class="primary" id="etSave">Guardar</button>`);
  $("#etSave").onclick = () => { ex.topicIds = $$("#modalBody input:checked").map((i) => i.value); save(); closeModal(); };
}
const parseIndex = (text) => text.split(/\n+/).map((l) => l.replace(/[.\s·…_-]{3,}\s*\d+\s*$/, "").replace(/\s+\d{1,4}\s*$/, "").replace(/^[\s•·*-]+/, "").trim())
  .filter((l) => l.length > 3 && /[a-záéíóúñ]{3}/i.test(l) && !/^(índice|indice|contenidos?|sumario)$/i.test(l));
function ocrModal(s) {
  modal(`<h2>📷 Temas de ${esc(s.name)} desde una foto del índice</h2><input type="file" id="oFile" accept="image/*" capture="environment"><div id="oSt" class="muted"></div>
    <textarea id="oTopics" rows="10" placeholder="Los temas aparecerán aquí, uno por línea. Puedes editarlos."></textarea><button class="primary" id="oAdd">Añadir temas</button>`);
  $("#oFile").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; $("#oSt").textContent = "Leyendo…"; try { $("#oTopics").value = parseIndex(await ocrImage(f, (m) => ($("#oSt").textContent = m))).join("\n"); $("#oSt").textContent = "Revisa y edita."; } catch (err) { $("#oSt").textContent = "Error: " + err.message; } };
  $("#oAdd").onclick = () => { const l = $("#oTopics").value.split("\n").map((x) => x.trim()).filter(Boolean); l.forEach((title) => s.topics.push({ id: uid(), title, status: 0, weight: 2 })); save(); toast(`${l.length} temas añadidos`); closeModal(); };
}

// ---------- Exámenes antiguos ----------
function pastExamsModal(s) {
  const p = S.profile; const q = (x) => `https://www.google.com/search?q=${encodeURIComponent(x)}`;
  const domain = p.centerUrl ? p.centerUrl.replace(/^https?:\/\//, "").split("/")[0] : "";
  const lvl = p.level || "";
  const searches = [
    p.center && [`Exámenes de ${s.name} de ${p.center}`, `examen "${s.name}" "${p.center}"`],
    p.center && [`PDFs de exámenes de ${p.center}`, `examen ${s.name} ${p.center} filetype:pdf`],
    domain && [`Buscar en la web del centro (${domain})`, `site:${domain} examen ${s.name}`],
    /selectividad|bachillerato/i.test(lvl) && [`Exámenes de Selectividad / PAU de ${s.name}${p.region ? " en " + p.region : ""}`, `exámenes selectividad PAU EBAU ${p.region} ${s.name} resueltos pdf`],
    /universidad/i.test(lvl) && [`Exámenes compartidos por alumnos de ${p.center || "tu universidad"}`, `examen ${s.name} ${p.center} resuelto (wuolah OR studocu OR "exámenes anteriores")`],
    /oposiciones/i.test(lvl) && [`Exámenes oficiales de oposiciones`, `exámenes oficiales oposiciones ${s.name} ${p.region} pdf`],
    /eso|fp/i.test(lvl) && [`Exámenes de ${s.name} de ${p.course || lvl}`, `examen ${s.name} ${p.course || lvl} resuelto pdf`],
    [`Exámenes resueltos de ${s.name} en general`, `examen resuelto ${s.name} ${p.course} pdf`],
  ].filter(Boolean);
  const saved = S.pastExams.filter((x) => x.subjectId === s.id);
  modal(`<h2>🔎 Exámenes antiguos de ${esc(s.name)}</h2>
    ${!p.center ? `<p class="pill warn">Añade tu centro en ⚙️ Perfil para buscar exámenes de tu centro.</p>` : `<p class="muted">Centro: <b>${esc(p.center)}</b>${p.region ? " · " + esc(p.region) : ""}</p>`}
    <h3>Búsquedas preparadas</h3>${searches.map(([label, query]) => `<div class="row"><a class="btn" target="_blank" rel="noopener" href="${q(query)}">🔍 ${esc(label)}</a><span class="muted small">${esc(query)}</span></div>`).join("")}
    <h3>Búsqueda automática con IA</h3>${hasAI() ? `<button class="primary" id="aiSearch">🤖 Buscar exámenes con IA</button><div id="aiRes"></div>` : `<p class="muted">Pon tu clave de IA en ⚙️ Perfil y Apuntia buscará y te listará los exámenes encontrados.</p>`}
    <h3>Mis exámenes antiguos guardados</h3><div id="savedPast">${saved.map((x) => `<div class="row"><a target="_blank" rel="noopener" href="${esc(x.url)}">📄 ${esc(x.title)}</a><button class="small" data-pdel="${x.id}">✕</button></div>`).join("") || `<p class="muted">Ninguno.</p>`}</div>
    <form id="pAdd" class="row"><input name="t" placeholder="Título" required><input name="u" placeholder="https://…" type="url" required style="flex:1"><button>Guardar enlace</button></form>
    <p>¿Lo has descargado? <label class="btn">📤 Subir examen antiguo (PDF, Word, Google Docs, foto) <input type="file" id="pFile" accept="${DOC_ACCEPT}" hidden></label> <span class="muted" id="pSt">Se usará para tus simulacros.</span></p>`);
  $("#pAdd").onsubmit = (e) => { e.preventDefault(); S.pastExams.push({ id: uid(), subjectId: s.id, title: e.target.t.value, url: e.target.u.value }); save(); pastExamsModal(s); };
  $("#savedPast").onclick = (e) => { const id = e.target.dataset.pdel; if (id) { S.pastExams = S.pastExams.filter((x) => x.id !== id); save(); pastExamsModal(s); } };
  $("#pFile").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; $("#pSt").textContent = "Leyendo…"; try { const text = await fileText(f, (m) => ($("#pSt").textContent = m)); S.notes.push({ id: uid(), title: "Examen antiguo · " + f.name.replace(/\.[^.]+$/, ""), text, subjectId: s.id, topicId: null, kind: "past", gen: {} }); save(); $("#pSt").textContent = "✅ Guardado. Entrará en tus simulacros."; } catch (err) { $("#pSt").textContent = "Error: " + err.message; } };
  $("#aiSearch") && ($("#aiSearch").onclick = async () => {
    $("#aiRes").innerHTML = "<p>Buscando en internet… (puede tardar un minuto)</p>";
    try {
      const res = await aiSearchPastExams(`asignatura "${s.name}"${p.course ? ", curso " + p.course : ""}${lvl ? ", nivel " + lvl : ""}${p.center ? ", centro " + p.center : ""}${p.region ? ", " + p.region : ""}${domain ? ", web del centro " + domain : ""}`);
      $("#aiRes").innerHTML = res.map((r, i) => `<div class="row"><a target="_blank" rel="noopener" href="${esc(r.url)}">📄 ${esc(r.title)}</a><span class="muted small">${esc(r.desc)}</span><button class="small" data-psave="${i}">Guardar</button></div>`).join("") || "<p>No he encontrado nada concreto.</p>";
      $$("[data-psave]").forEach((b) => (b.onclick = () => { const r = res[+b.dataset.psave]; S.pastExams.push({ id: uid(), subjectId: s.id, title: r.title, url: r.url }); save(); b.textContent = "✓"; b.disabled = true; }));
    } catch (err) { $("#aiRes").innerHTML = `<p class="pill bad">Error: ${esc(err.message)}</p>`; }
  });
}

// =====================================================================
// APUNTES
// =====================================================================
let nState = { subjectId: "" };
R.notes = () => {
  const groups = S.subjects.map((s) => ({ s, notes: S.notes.filter((n) => n.subjectId === s.id) })).concat([{ s: null, notes: S.notes.filter((n) => !subj(n.subjectId)) }]).filter((g) => g.notes.length);
  $("#view-notes").innerHTML = `<h1>📄 Apuntes</h1>
    <div class="card"><h2>Subir apuntes</h2>
      <div class="row"><select id="nSubj">${subjOptions(nState.subjectId)}</select><input type="file" id="nFiles" accept="${DOC_ACCEPT}" multiple>
      <label><input type="checkbox" id="nSplit" checked> Dividir por temas automáticamente</label></div>
      <p class="muted">Sube PDF, Word o Google Docs (.docx), Presentaciones (.pptx), OpenDocument, fotos o texto. Apuntia detecta los temas, los asocia a los de la asignatura (o los crea) y el calendario te dirá qué apuntes estudiar cada día.</p>
      <div id="nSt" class="muted"></div>
      <div class="gdoc"><b>📎 Desde Google Docs o Presentaciones</b>
        <div class="row"><input id="gUrl" type="url" placeholder="Pega el enlace: https://docs.google.com/document/d/…" style="flex:1"><button class="primary" id="gGo">Importar</button></div>
        <div id="gSt" class="muted small">El documento debe estar compartido como “Cualquier persona con el enlace”.</div></div>
      <details><summary>…o pega el texto</summary><input id="nTitle" placeholder="Título"><textarea id="nText" rows="8" placeholder="Pega aquí tus apuntes"></textarea><button class="primary" id="nPaste">Guardar apuntes</button></details>
    </div>
    <h2>📁 Carpetas</h2><p class="muted">Cada asignatura tiene su carpeta. Marca varios apuntes para eliminarlos o moverlos de golpe.</p>
    ${groups.map((g) => folderHTML(g.s ? g.s.id : "none")).join("") || `<p class="muted">Aún no hay apuntes.</p>`}`;
  $("#nSubj").onchange = (e) => (nState.subjectId = e.target.value);
  $("#nFiles").onchange = async (e) => {
    const files = [...e.target.files]; if (!files.length) return; const sid = $("#nSubj").value || null;
    const added = await uploadFiles(files, sid, $("#nSplit").checked, $("#nSt")); goToFolder(sid, added);
  };
  $("#gGo").onclick = async () => {
    const url = $("#gUrl").value.trim(); if (!parseGoogleLink(url)) return ($("#gSt").innerHTML = "⚠️ Pega un enlace de Google Docs o Presentaciones (docs.google.com/document/… o /presentation/…).");
    $("#gSt").textContent = "Importando…"; $("#gGo").disabled = true;
    try {
      const { text, title } = await fetchGoogleDoc(url);
      const sid = $("#nSubj").value || null; const n = ingestNotes(title, text, sid, $("#nSplit").checked); save(); goToFolder(sid, n);
    } catch (err) {
      $("#gGo").disabled = false;
      $("#gSt").innerHTML = `⚠️ Google no ha dejado leerlo directamente (${esc(err.message)}). Hazlo así, funciona siempre:<br>
        <b>1.</b> En el documento: <b>Archivo → Descargar → Microsoft Word (.docx)</b> (en Presentaciones: <b>PowerPoint (.pptx)</b>).<br>
        <b>2.</b> Súbelo con el botón de archivos de arriba.<br>
        Otra opción: <b>Archivo → Compartir → Publicar en la Web</b>, copia ese enlace y pégalo aquí.`;
    }
  };
  $("#nPaste").onclick = () => { const t = $("#nText").value.trim(); if (t.length < 30) return toast("Pega más texto"); const sid = $("#nSubj").value || null; const n = ingestNotes($("#nTitle").value.trim() || "Apuntes " + fmtDate(today()), t, sid, $("#nSplit").checked); save(); goToFolder(sid, n); };
};
function ingestNotes(title, text, sid, split) {
  const s = subj(sid); const sections = split && s ? splitSections(text) : [];
  if (sections.length < 2) { S.notes.push({ id: uid(), title, text, subjectId: sid, topicId: s ? matchTopic(s, title + " " + text.slice(0, 200), false)?.id || null : null, gen: {} }); return 1; }
  for (const sec of sections) { const t = matchTopic(s, sec.title, true); S.notes.push({ id: uid(), title: sec.title, text: sec.text, subjectId: sid, topicId: t?.id || null, gen: {} }); }
  return sections.length;
}
function matchTopic(s, title, create) {
  const GENERIC = new Set(["tema", "unida", "bloqu", "capit", "lecci", "parte", "intro"]);
  const sig = (x) => words(x).filter((w) => !STOP.has(w) && w.length > 3).map(stem).filter((w) => !GENERIC.has(w));
  const numOf = (x) => x.match(/(?:tema|unidad|bloque|cap[ií]tulo|lecci[oó]n)\s*(\d+)/i)?.[1] || x.match(/^\s*(\d+)[.)\s]/)?.[1];
  const ws = new Set(sig(title)); const num = numOf(title);
  let best = null, bestScore = 0;
  for (const t of s.topics) {
    const tn = numOf(t.title); if (num && tn && tn !== num) continue;
    const tw = sig(t.title); let sc = tw.filter((w) => ws.has(w)).length / Math.max(1, tw.length);
    if (num && tn === num) sc += 0.6;
    if (sc > bestScore) { bestScore = sc; best = t; }
  }
  if (bestScore >= 0.5) return best;
  if (!create) return null;
  const t = { id: uid(), title: title.slice(0, 80), status: 0, weight: 2, fromNotes: true }; s.topics.push(t); return t;
}
// ---------- Carpetas de apuntes por asignatura ----------
const selNotes = new Set(); const openFolders = new Set(["none"]);
const folderNotes = (key) => S.notes.filter((n) => (key === "none" ? !subj(n.subjectId) : n.subjectId === key));
function folderHTML(key, inSubject = false) {
  const s = subj(key); const notes = folderNotes(key); const sel = notes.filter((n) => selNotes.has(n.id)).length;
  const open = openFolders.has(key) || (!inSubject && notes.length <= 8);
  const name = s ? esc(s.name) : "Sin asignatura";
  return `<details class="folder" data-folder="${key}" ${open ? "open" : ""} ${s ? `style="--fc:${s.color}"` : ""}>
    <summary><span class="ficon">📁</span><b>${inSubject ? "Apuntes" : name}</b><span class="muted">${notes.length} ${notes.length === 1 ? "apunte" : "apuntes"}</span>${sel ? `<span class="pill warn">${sel} seleccionados</span>` : ""}</summary>
    <div class="ftools">
      ${notes.length ? `<label class="small"><input type="checkbox" data-fall ${sel && sel === notes.length ? "checked" : ""}> Seleccionar todo</label>
      <button class="small danger" data-fdel ${sel ? "" : "disabled"}>🗑 Eliminar${sel ? ` (${sel})` : ""}</button>
      <select class="small" data-fmove ${sel ? "" : "disabled"}><option value="">Mover a…</option>${S.subjects.filter((x) => x.id !== key).map((x) => `<option value="${x.id}">📁 ${esc(x.name)}</option>`).join("")}${key !== "none" ? `<option value="none">Sin asignatura</option>` : ""}</select>` : `<span class="muted small">Carpeta vacía.</span>`}
      ${s ? `<label class="btn small">＋ Añadir apuntes <input type="file" data-fupload multiple accept="${DOC_ACCEPT}" hidden></label>` : ""}
      ${notes.length > 1 ? `<button class="small" data-fempty>Vaciar carpeta</button>` : ""}
      <span class="muted small" data-fst></span>
    </div>
    ${notes.map((n) => { const t = topicOf(n.subjectId, n.topicId); return `<div class="frow ${selNotes.has(n.id) ? "on" : ""}">
      <input type="checkbox" data-nsel="${n.id}" ${selNotes.has(n.id) ? "checked" : ""} aria-label="Seleccionar ${esc(n.title)}">
      <a href="#" data-open-note="${n.id}" class="ftitle">${n.kind === "past" ? "🗂️" : "📄"} ${esc(n.title)}</a>
      <span class="muted small">${t ? "Tema: " + esc(t.title) + " · " : ""}${Math.round(n.text.length / 6)} palabras</span>
      <button class="small" data-ndel="${n.id}" title="Eliminar" aria-label="Eliminar ${esc(n.title)}">✕</button></div>`; }).join("")}
  </details>`;
}
// Tema creado solo por estos apuntes y sin progreso: se mueve o se borra con ellos
function orphanTopic(n, ignoring) {
  const s = subj(n.subjectId); const t = s?.topics.find((x) => x.id === n.topicId);
  if (!t || !t.fromNotes || t.status || t.spent || t.mastery != null) return null;
  if (S.notes.some((o) => o.topicId === t.id && o !== n && !ignoring.has(o.id))) return null;
  if (S.exams.some((e) => e.topicIds?.includes(t.id))) return null;
  return { s, t };
}
function deleteNotes(ids) {
  const set = new Set(ids); if (!set.size) return;
  const removed = S.notes.map((n, i) => [n, i]).filter(([n]) => set.has(n.id));
  const topics = removed.map(([n]) => orphanTopic(n, set)).filter(Boolean).map(({ s, t }) => ({ s, t, i: s.topics.indexOf(t) }));
  topics.forEach(({ s, t }) => (s.topics = s.topics.filter((x) => x !== t)));
  S.notes = S.notes.filter((n) => !set.has(n.id)); ids.forEach((id) => selNotes.delete(id)); save(); rerender();
  undoToast(`${removed.length} ${removed.length === 1 ? "apunte eliminado" : "apuntes eliminados"}`, () => {
    removed.forEach(([n, i]) => S.notes.splice(Math.min(i, S.notes.length), 0, n));
    topics.forEach(({ s, t, i }) => s.topics.splice(Math.min(i, s.topics.length), 0, t)); save(); rerender();
  });
}
function undoToast(msg, undo) {
  let u = $("#undo"); if (!u) { u = document.createElement("div"); u.id = "undo"; document.body.appendChild(u); }
  u.innerHTML = `<span>${esc(msg)}</span><button>Deshacer</button>`; u.classList.add("show"); clearTimeout(u._h);
  $("button", u).onclick = () => { undo(); u.classList.remove("show"); toast("Recuperado"); };
  u._h = setTimeout(() => u.classList.remove("show"), 7000);
}
async function uploadFiles(files, sid, split, st) {
  let added = 0;
  for (const f of files) {
    if (st) st.textContent = `Leyendo ${f.name}…`;
    try { added += ingestNotes(f.name.replace(/\.[^.]+$/, ""), await fileText(f, (m) => st && (st.textContent = `${f.name}: ${m}`)), sid, split); }
    catch (err) { toast(`Error con ${f.name}: ${err.message}`); }
  }
  save(); return added;
}
// Lleva a la carpeta de la asignatura y la resalta
function goToFolder(sid, added) {
  if (!subj(sid)) { openFolders.add("none"); R.notes(); toast(`${added} apuntes guardados en “Sin asignatura”. Muévelos a su carpeta cuando quieras.`); return; }
  openFolders.add(sid); show("subjects");
  const f = $(`#view-subjects [data-folder="${sid}"]`); if (f) { f.scrollIntoView({ behavior: "smooth", block: "center" }); f.classList.add("flash"); setTimeout(() => f.classList.remove("flash"), 2200); }
  toast(`${added} ${added === 1 ? "apunte guardado" : "apuntes guardados"} en 📁 ${subj(sid).name}`);
}
document.addEventListener("toggle", (e) => { const d = e.target; if (d.matches?.("details[data-folder]")) d.open ? openFolders.add(d.dataset.folder) : openFolders.delete(d.dataset.folder); }, true);
document.addEventListener("change", async (e) => {
  const f = e.target.closest("[data-folder]"); if (!f) return; const key = f.dataset.folder; const T = e.target;
  if (T.dataset.nsel) { T.checked ? selNotes.add(T.dataset.nsel) : selNotes.delete(T.dataset.nsel); }
  else if (T.matches("[data-fall]")) folderNotes(key).forEach((n) => (T.checked ? selNotes.add(n.id) : selNotes.delete(n.id)));
  else if (T.matches("[data-fmove]") && T.value) {
    const to = T.value === "none" ? null : T.value; const ids = folderNotes(key).filter((n) => selNotes.has(n.id));
    const moving = new Set(ids.map((n) => n.id));
    ids.forEach((n) => {
      const orphan = orphanTopic(n, moving); const dest = subj(to);
      if (orphan) orphan.s.topics = orphan.s.topics.filter((x) => x !== orphan.t);
      n.subjectId = to;
      n.topicId = !dest ? null : matchTopic(dest, n.title, false)?.id || (orphan ? (dest.topics.push(orphan.t), orphan.t.id) : null);
      selNotes.delete(n.id);
    });
    openFolders.add(to || "none"); save(); toast(`${ids.length} apuntes movidos a ${to ? "📁 " + subj(to).name : "Sin asignatura"}`);
  }
  else if (T.matches("[data-fupload]")) { const n = await uploadFiles([...T.files], key, true, $("[data-fst]", f)); openFolders.add(key); toast(`${n} apuntes añadidos a 📁 ${subj(key)?.name}`); }
  else return;
  e.stopPropagation(); rerender();
}, true);
document.addEventListener("click", (e) => {
  const f = e.target.closest("[data-folder]"); if (!f) return; const key = f.dataset.folder; const T = e.target;
  if (T.dataset.ndel) deleteNotes([T.dataset.ndel]);
  else if (T.matches("[data-fdel]")) deleteNotes(folderNotes(key).filter((n) => selNotes.has(n.id)).map((n) => n.id));
  else if (T.matches("[data-fempty]")) deleteNotes(folderNotes(key).map((n) => n.id));
  else return;
  e.preventDefault();
});

function noteModal(id) {
  const n = S.notes.find((x) => x.id === id); if (!n) return; const s = subj(n.subjectId); const g = n.gen || {};
  modal(`<div class="row"><input id="nmTitle" value="${esc(n.title)}" class="title-in" style="flex:1"></div>
    <div class="row"><select id="nmSubj">${subjOptions(n.subjectId, "(sin asignatura)")}</select>
      <select id="nmTopic"><option value="">(sin tema)</option>${(s?.topics || []).map((t) => `<option value="${t.id}" ${t.id === n.topicId ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</select>
      <button class="small danger" id="nmDel">Eliminar</button></div>
    <div class="tools"><button class="primary" data-gen="summary">📝 Resumen</button><button class="primary" data-gen="outline">🗂️ Esquema</button><button class="primary" data-gen="flashcards">🃏 Flashcards</button><button class="primary" data-gen="quiz">❓ Test</button><button data-gen="all">✨ Todo</button>
      ${n.topicId ? `<button data-explain="${n.subjectId}|${n.topicId}">🧠 Explícalo</button>` : ""}<span class="muted">${hasAI() ? "IA avanzada" : "Motor local"}</span></div>
    <div id="nmOut">${genHTML(n)}</div>
    <details ${Object.keys(g).length ? "" : "open"}><summary>Texto de los apuntes</summary><textarea id="nmText" rows="14">${esc(n.text)}</textarea></details>`, true);
  const saveMeta = () => { n.title = $("#nmTitle").value.trim() || n.title; n.text = $("#nmText").value; n.subjectId = $("#nmSubj").value || null; n.topicId = $("#nmTopic").value || null; save(); };
  ["#nmTitle", "#nmText", "#nmTopic"].forEach((q) => ($(q).onchange = saveMeta));
  $("#nmSubj").onchange = () => { saveMeta(); n.topicId = null; save(); noteModal(id); };
  $("#nmDel").onclick = () => { closeModalSilently(); deleteNotes([n.id]); };
  $$("[data-gen]").forEach((b) => (b.onclick = async () => { saveMeta(); $("#nmOut").innerHTML = "<p>Generando…</p>"; await generateFor(n, b.dataset.gen); $("#nmOut").innerHTML = genHTML(n); bindGen(n); }));
  bindGen(n);
}
async function generateFor(n, kind) {
  let all = null;
  if (hasAI()) { try { all = await aiGenerate(n.text); } catch (e) { toast("IA avanzada no disponible, uso el motor local: " + e.message); } }
  if (!all) { const fc = local.flashcards(n.text); all = { summary: local.summary(n.text), outline: local.outline(n.text), flashcards: fc, quiz: local.quiz(n.text, fc) }; }
  const keep = kind === "all" ? ["summary", "outline", "flashcards", "quiz"] : [kind];
  n.gen = { ...n.gen, ...Object.fromEntries(keep.map((k) => [k, all[k]])) }; save();
}
function genHTML(n) {
  const g = n.gen || {}; let h = "";
  if (g.summary) h += `<div class="card"><h3>📝 Resumen</h3><div class="out">${esc(g.summary)}</div></div>`;
  if (g.outline) h += `<div class="card"><h3>🗂️ Esquema</h3>${md(g.outline)}</div>`;
  if (g.flashcards?.length) h += `<div class="card"><h3>🃏 ${g.flashcards.length} flashcards</h3>${g.flashcards.slice(0, 4).map((c) => `<p><b>${esc(c.q)}</b><br>${esc(c.a)}</p>`).join("")}<button class="primary" id="gDeck">Guardar como mazo y estudiar</button></div>`;
  if (g.quiz?.length) h += `<div class="card"><h3>❓ Test de ${g.quiz.length} preguntas</h3><button class="primary" id="gQuiz">Hacer el test</button></div>`;
  return h;
}
function bindGen(n) {
  $("#gDeck") && ($("#gDeck").onclick = () => { const d = { id: uid(), name: n.title, subjectId: n.subjectId, cards: n.gen.flashcards.map((c) => ({ id: uid(), q: c.q, a: c.a, ease: 2.5, interval: 0, reps: 0, due: today() })) }; S.decks.push(d); save(); curDeck = d.id; closeModalSilently(); show("flash"); });
  $("#gQuiz") && ($("#gQuiz").onclick = () => { const q = { id: uid(), name: n.title, subjectId: n.subjectId, questions: n.gen.quiz }; S.quizzes.push(q); save(); closeModalSilently(); show("tests"); runQuiz(q); });
}

// =====================================================================
// FLASHCARDS
// =====================================================================
let curDeck = null, queue = [];
function deckFromSubject(s) {
  const notes = S.notes.filter((n) => n.subjectId === s.id && n.kind !== "past"); if (!notes.length) return toast("Sube antes apuntes de esta asignatura");
  const cards = notes.flatMap((n) => n.gen?.flashcards || local.flashcards(n.text, 15));
  const d = { id: uid(), name: `${s.name} · todos los temas`, subjectId: s.id, cards: cards.map((c) => ({ id: uid(), q: c.q, a: c.a, ease: 2.5, interval: 0, reps: 0, due: today() })) };
  S.decks.push(d); save(); curDeck = d.id; toast(`${cards.length} flashcards creadas`); show("flash");
}
R.flash = () => {
  if (!S.decks.some((d) => d.id === curDeck)) curDeck = S.decks[0]?.id || null;
  $("#view-flash").innerHTML = `<h1>🃏 Flashcards con repetición espaciada</h1>
    <div class="card row"><select id="deckSel">${S.decks.map((d) => `<option value="${d.id}" ${d.id === curDeck ? "selected" : ""}>${esc(d.name)} (${d.cards.length})</option>`).join("") || `<option value="">Sin mazos</option>`}</select>
      <button id="deckNew">Nuevo mazo vacío</button><button id="deckFromNotes" class="primary">✨ Crear desde apuntes</button><button id="deckDel" class="small danger">Eliminar mazo</button><span class="muted" id="deckInfo"></span></div>
    <div id="flashArea"></div>
    <details class="card"><summary>Añadir / ver tarjetas</summary><form id="cardForm" class="row"><input name="q" placeholder="Pregunta" required><input name="a" placeholder="Respuesta" required><button class="primary">Añadir</button></form><div id="cardList"></div></details>`;
  $("#deckSel").onchange = (e) => { curDeck = e.target.value; loadDeck(); };
  $("#deckNew").onclick = () => { const n = prompt("Nombre del mazo"); if (!n) return; const d = { id: uid(), name: n, cards: [] }; S.decks.push(d); curDeck = d.id; save(); R.flash(); };
  $("#deckDel").onclick = () => { if (curDeck && confirm("¿Eliminar mazo?")) { S.decks = S.decks.filter((d) => d.id !== curDeck); save(); R.flash(); } };
  $("#deckFromNotes").onclick = () => {
    if (!S.notes.length) return toast("Primero sube apuntes en 📄 Apuntes");
    modal(`<h2>Crear flashcards desde tus apuntes</h2><p class="muted">Elige los apuntes. ${hasAI() ? "Se usará la IA avanzada." : "Se usará el motor local."}</p>
      ${S.notes.filter((n) => n.kind !== "past").map((n) => `<label class="topt"><input type="checkbox" value="${n.id}"> ${esc(subj(n.subjectId)?.name || "")} · ${esc(n.title)}</label>`).join("")}
      <input id="dfName" placeholder="Nombre del mazo"><button class="primary" id="dfGo">Crear mazo</button>`);
    $("#dfGo").onclick = async () => {
      const ids = $$("#modalBody input:checked").map((i) => i.value); if (!ids.length) return toast("Marca algún apunte");
      $("#dfGo").textContent = "Creando…"; $("#dfGo").disabled = true; const cards = [];
      for (const id of ids) { const n = S.notes.find((x) => x.id === id); if (!n.gen?.flashcards) await generateFor(n, "flashcards"); cards.push(...n.gen.flashcards); }
      const first = S.notes.find((x) => x.id === ids[0]);
      const d = { id: uid(), name: $("#dfName").value.trim() || first.title, subjectId: first.subjectId, cards: cards.map((c) => ({ id: uid(), q: c.q, a: c.a, ease: 2.5, interval: 0, reps: 0, due: today() })) };
      S.decks.push(d); curDeck = d.id; save(); closeModal();
    };
  };
  $("#cardForm").onsubmit = (e) => { e.preventDefault(); const d = deck(); if (!d) return toast("Crea un mazo"); d.cards.push({ id: uid(), q: e.target.q.value, a: e.target.a.value, ease: 2.5, interval: 0, reps: 0, due: today() }); e.target.reset(); save(); loadDeck(); };
  $("#cardList").onclick = (e) => { const id = e.target.dataset.delCard; if (!id) return; const d = deck(); d.cards = d.cards.filter((c) => c.id !== id); save(); loadDeck(); };
  loadDeck();
};
const deck = () => S.decks.find((d) => d.id === curDeck);
function loadDeck() {
  const d = deck();
  if (!d) { $("#flashArea").innerHTML = `<p class="muted">Crea un mazo desde tus apuntes con ✨.</p>`; $("#cardList").innerHTML = ""; return; }
  queue = d.cards.filter((c) => (c.due || today()) <= today());
  $("#deckInfo").textContent = `${queue.length} para hoy · ${d.cards.length} en total`;
  $("#cardList").innerHTML = d.cards.map((c) => `<div class="topic"><span><b>${esc(c.q)}</b> — ${esc(c.a)}</span><span class="muted">${c.due ? fmtDate(c.due) : "hoy"}</span><button class="small" data-del-card="${c.id}">✕</button></div>`).join("");
  nextCard();
}
function nextCard() {
  const c = queue[0];
  if (!c) { $("#flashArea").innerHTML = `<div class="card center"><h2>✅ No hay más tarjetas para hoy</h2><button id="studyAll">Repasar todas igualmente</button></div>`; $("#studyAll").onclick = () => { queue = [...deck().cards].sort(() => Math.random() - 0.5); nextCard(); }; return; }
  $("#flashArea").innerHTML = `<div class="flashcard" id="fc"><div class="inner"><div class="face">${esc(c.q)}</div><div class="face back">${esc(c.a)}</div></div></div>
    <div class="row center">${[["😵 Otra vez", 0], ["😐 Difícil", 3], ["🙂 Bien", 4], ["😎 Fácil", 5]].map(([l, g]) => `<button data-grade="${g}">${l}</button>`).join("")}</div><p class="muted center">Toca la tarjeta (o espacio) para girarla · quedan ${queue.length}</p>`;
  $("#fc").onclick = () => $("#fc").classList.toggle("flip");
  $$("[data-grade]").forEach((b) => (b.onclick = () => grade(c, +b.dataset.grade)));
}
document.addEventListener("keydown", (e) => { if (current !== "flash" || !$("#fc") || e.target.matches("input,textarea")) return; if (e.code === "Space") { e.preventDefault(); $("#fc").classList.toggle("flip"); } const k = { Digit1: 0, Digit2: 3, Digit3: 4, Digit4: 5 }[e.code]; if (k != null) grade(queue[0], k); });
function grade(c, q) {
  if (!c) return;
  if (q < 3) { c.reps = 0; c.interval = 0; c.due = today(); queue.push(queue.shift()); }
  else { c.reps++; c.interval = c.reps === 1 ? 1 : c.reps === 2 ? 3 : Math.round(c.interval * c.ease); c.ease = Math.max(1.3, c.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)); c.due = addDays(today(), c.interval); queue.shift(); }
  save(); $("#deckInfo").textContent = `${queue.length} para hoy · ${deck().cards.length} en total`; nextCard();
}

// =====================================================================
// TESTS, SIMULACROS Y PROFE IMPLACABLE
// =====================================================================
R.tests = () => {
  const ups = upcomingExams();
  $("#view-tests").innerHTML = `<h1>📝 Tests y simulacros</h1>
    <div class="card"><h2>🎓 Simulacro de examen real</h2><p>Un examen completo como el de verdad (tipo test + desarrollo, con tiempo) hecho con lo que tienes en tus apuntes. Te da la nota que sacarías y el Profe Implacable te dice si apruebas.</p>
      <div class="tools">${ups.map((e) => `<button class="primary" data-act="mock:${e.id}">${esc(subj(e.subjectId).name)} · ${fmtDate(e.date)}</button>`).join("") || `<span class="muted">Añade fechas de examen en 📚 Asignaturas.</span>`}</div></div>
    <div class="card"><h2>😈 Profe Implacable</h2><p>Un profe ficticio que revisa lo que has estudiado y te dice, sin anestesia, si aprobarías.</p>
      <div class="tools">${ups.map((e) => `<button class="danger" data-act="verdict:${e.id}">${esc(subj(e.subjectId).name)}</button>`).join("")}</div></div>
    <div class="card"><h2>❓ Tests rápidos</h2>${S.quizzes.map((q) => `<div class="row"><span style="flex:1">${esc(q.name)} <span class="muted">(${q.questions.length})</span></span><button class="small primary" data-quiz="${q.id}">Hacer</button><button class="small" data-qdel="${q.id}">✕</button></div>`).join("") || `<p class="muted">Genera tests desde 📄 Apuntes.</p>`}</div>
    <div id="quizArea"></div>
    <div class="card"><h2>Historial</h2><table>${S.quizHist.slice(-20).reverse().map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${h.mock ? "🎓 Simulacro · " + esc(subj(h.subjectId)?.name || "") : esc(S.quizzes.find((q) => q.id === h.quizId)?.name || "Test")}</td><td><b>${h.grade != null ? h.grade.toFixed(1) + "/10" : h.score + "/" + h.total}</b></td></tr>`).join("")}</table></div>`;
  $$("[data-quiz]").forEach((b) => (b.onclick = () => runQuiz(S.quizzes.find((q) => q.id === b.dataset.quiz))));
  $$("[data-qdel]").forEach((b) => (b.onclick = () => { S.quizzes = S.quizzes.filter((q) => q.id !== b.dataset.qdel); save(); R.tests(); }));
};
function runQuiz(qz) {
  let i = 0, score = 0; const qs = [...qz.questions].sort(() => Math.random() - 0.5);
  const step = () => {
    const el = $("#quizArea"); if (!el) return;
    if (i >= qs.length) { S.quizHist.push({ quizId: qz.id, subjectId: qz.subjectId, score, total: qs.length, date: today() }); save(); el.innerHTML = `<div class="card center"><h2>Resultado: ${score}/${qs.length} (${pct(score / qs.length)})</h2><button class="primary" id="again">Repetir</button></div>`; $("#again").onclick = () => runQuiz(qz); return; }
    const q = qs[i];
    el.innerHTML = `<div class="card"><p class="muted">${esc(qz.name)} · ${i + 1}/${qs.length} · aciertos ${score}</p><h2>${esc(q.q)}</h2>${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join("")}</div>`;
    el.scrollIntoView({ behavior: "smooth" });
    $$("#quizArea .opt").forEach((b) => (b.onclick = () => { const k = +b.dataset.k; if (k === q.answer) score++; $$("#quizArea .opt").forEach((x) => { x.disabled = true; if (+x.dataset.k === q.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); }); setTimeout(() => { i++; step(); }, 1000); }));
  };
  step();
}

// ---------- Nota de hoy ----------
function gradeToday(ex) {
  const s = subj(ex.subjectId); const { grade, gains, mockGrade } = predictGrade(ex); const top = gains.slice(0, 3); const plus = top.reduce((a, g) => a + g.gain, 0);
  modal(`<h2>${esc(s.name)} · ¿Qué nota sacarías HOY?</h2>
    <div class="hero"><span class="muted">SI EL EXAMEN FUERA HOY</span><div class="bignote">${grade.toFixed(1)}</div><span class="muted">sobre 10 · ${grade >= 5 ? "Aprobarías" : "Suspenderías"}${mockGrade != null ? ` · incluye tu último simulacro (${mockGrade.toFixed(1)})` : " · haz un simulacro para afinar"}</span></div>
    ${top.length ? `<p><b>Repasa ${top.length === 1 ? "este apartado" : `estos ${top.length} apartados`} y puedes subir hasta +${plus.toFixed(1)} puntos</b></p><div class="cols">${top.map((g) => `<div class="col y"><h4>${esc(g.t.title)} · +${g.gain.toFixed(1)}</h4><div>Dominio ${pct(topicMastery(g.t))}</div><button class="small" data-explain="${s.id}|${g.t.id}">🧠 Explícalo ahora</button></div>`).join("")}</div>` : "<p>¡Lo tienes todo dominado! 🎉</p>"}
    <div class="tools"><button class="primary" data-act="mock:${ex.id}">🎓 Simulacro real</button><button class="danger" data-act="verdict:${ex.id}">😈 Profe Implacable</button></div>`);
}

// ---------- Explícalo de memoria ----------
function explainTopic(s, t) {
  const notes = notesForTopic(s.id, t); const others = S.notes.filter((n) => n.subjectId === s.id && !notes.includes(n));
  modal(`<h2>🧠 Explícalo de memoria</h2><p class="muted">${esc(s.name)} · <b>${esc(t.title)}</b>. Sin mirar: escribe (o dicta con el micrófono del teclado) todo lo que sepas.</p>
    <div class="row"><select id="exRef">${notes.concat(others).map((n) => `<option value="${n.id}">${esc(n.title)}</option>`).join("")}<option value="">Pegar texto de referencia…</option></select>
      <label><input type="checkbox" id="exStrict" checked> 😈 Modo Profe Implacable</label></div>
    <textarea id="exRefText" rows="3" placeholder="Texto de referencia (solo si no eliges apuntes)" ${notes.length + others.length ? "hidden" : ""}></textarea>
    <textarea id="exAnswer" rows="8" placeholder="Explícalo con tus palabras…"></textarea>
    <button class="primary" id="exGo">Corregir</button><div id="exOut"></div>`, true);
  $("#exRef").onchange = () => ($("#exRefText").hidden = !!$("#exRef").value);
  $("#exGo").onclick = async () => {
    const n = S.notes.find((x) => x.id === $("#exRef").value); const ref = (n?.text || $("#exRefText").value).trim(); const answer = $("#exAnswer").value.trim();
    if (answer.length < 20) return toast("Escribe una explicación más larga");
    if (ref.length < 40 && !hasAI()) return toast("Elige o pega los apuntes del tema");
    $("#exOut").innerHTML = "<p>Corrigiendo…</p>"; const strict = $("#exStrict").checked; let r = null;
    if (hasAI()) { try { r = await aiCorrect(t.title, ref, answer, strict); } catch (e) { toast("IA no disponible, corrijo en local"); } }
    if (!r) { r = localCorrect(ref, answer); if (strict) r.feedback = r.score >= 80 ? "Vale, esto sí. No te acostumbres a que te felicite." : r.score >= 50 ? "Ni fu ni fa. Con esto apruebas raspado… si el examen es fácil." : "Esto no es explicar, es improvisar. Vuelve a los apuntes."; }
    t.mastery = Math.max(0, Math.min(1, r.score / 100)); t.status = r.score >= 80 ? 2 : r.score >= 50 ? Math.max(t.status, 1) : t.status;
    (t.explains ||= []).push({ date: today(), score: r.score }); save();
    const li = (a) => a.length ? a.map((x) => `<div>• ${esc(x)}</div>`).join("") : `<div class="muted">—</div>`;
    $("#exOut").innerHTML = `<div class="hero"><span class="muted">${strict ? "PROFE IMPLACABLE" : "CORRECCIÓN"}</span><div class="bignote">${r.score}%</div><div>${esc(r.feedback)}</div></div>
      <div class="cols"><div class="col g"><h4>✅ Bien explicado</h4>${li(r.good)}</div><div class="col y"><h4>⚠️ Te has dejado</h4>${li(r.missing)}</div><div class="col r"><h4>❌ Has confundido</h4>${li(r.confused)}</div></div>
      <button class="primary" id="exDone">Hecho</button>`;
    $("#exDone").onclick = closeModal;
  };
}

// ---------- Profe Implacable: veredicto ----------
function verdictData(ex) {
  const s = subj(ex.subjectId); const plan = buildPlan(); const f = forecast(ex, plan); const g = predictGrade(ex); const ts = examTopics(ex);
  const week = S.logs.filter((l) => l.subjectId === s.id && l.date > addDays(today(), -7)).reduce((a, l) => a + l.min, 0);
  const mocks = S.quizHist.filter((h) => h.mock && h.subjectId === s.id);
  return { asignatura: s.name, examen: ex.title, dias_que_faltan: f.daysLeft, nota_estimada_hoy: +g.grade.toFixed(1), temas_totales: ts.length,
    temas_sin_tocar: ts.filter((t) => t.status === 0 && !t.spent).map((t) => t.title), temas_dominados: ts.filter((t) => topicMastery(t) >= 0.8).map((t) => t.title),
    temas_flojos_que_puntuan_mucho: ts.filter((t) => (t.weight || 2) === 3 && topicMastery(t) < 0.5).map((t) => t.title),
    minutos_estudiados_ultima_semana: week, tiempo_que_no_cabe_en_calendario_min: f.left, simulacros_hechos: mocks.length, ultimo_simulacro: mocks.at(-1)?.grade ?? null,
    apuntes_subidos: S.notes.filter((n) => n.subjectId === s.id).length, explicaciones_media: avg(ts.flatMap((t) => (t.explains || []).map((e) => e.score))) };
}
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
function localVerdict(d) {
  const gr = d.nota_estimada_hoy; const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const verdict = gr >= 6 && !d.tiempo_que_no_cabe_en_calendario_min ? "APROBARÍAS" : gr >= 4.5 ? "EN EL FILO" : "SUSPENDERÍAS";
  const roast = [];
  if (gr < 3) roast.push(pick([`Con un ${gr} no apruebas ni aunque el examen sea tipo test y tengas una suerte histórica.`, `Un ${gr}. Si esto fuera una nota de bolsa, ya te habrían despedido.`, `${gr} de 10. He visto plantas con más dominio de ${d.asignatura}.`]));
  else if (gr < 5) roast.push(pick([`Un ${gr}. Estás a las puertas del aprobado… pero por fuera, mirando.`, `${gr}: lo justo para decir “casi” y que no cuente.`]));
  else if (gr < 7) roast.push(pick([`Un ${gr}. Aprobarías, sí, pero de esos aprobados que no se cuentan en casa.`, `${gr}. Vas bien, no te vengas arriba.`]));
  else roast.push(pick([`Un ${gr}. Me cuesta admitirlo, pero vas bien.`, `${gr}. No tengo nada malo que decir y eso me molesta.`]));
  if (d.minutos_estudiados_ultima_semana < 60) roast.push(`Llevas ${d.minutos_estudiados_ultima_semana} minutos con ${d.asignatura} esta semana. Eso no es estudiar, es saludar al libro.`);
  if (d.temas_sin_tocar.length) roast.push(`Tienes ${d.temas_sin_tocar.length} de ${d.temas_totales} temas sin abrir y faltan ${d.dias_que_faltan} días. Las cuentas no salen solas.`);
  if (!d.simulacros_hechos) roast.push("Y no has hecho ni un simulacro: tu nota real es un misterio, incluso para ti.");
  const saves = [], sinks = [];
  if (d.temas_dominados.length) saves.push(`Dominas: ${d.temas_dominados.slice(0, 4).join(", ")}.`);
  if (d.minutos_estudiados_ultima_semana >= 180) saves.push(`Has estudiado ${fmtMin(d.minutos_estudiados_ultima_semana)} esta semana.`);
  if (d.ultimo_simulacro != null && d.ultimo_simulacro >= 5) saves.push(`Tu último simulacro: ${d.ultimo_simulacro.toFixed(1)}.`);
  if (d.apuntes_subidos) saves.push(`Tienes ${d.apuntes_subidos} apuntes subidos.`);
  if (d.temas_flojos_que_puntuan_mucho.length) sinks.push(`Flojo en lo que más puntúa: ${d.temas_flojos_que_puntuan_mucho.join(", ")}.`);
  if (d.temas_sin_tocar.length) sinks.push(`Sin empezar: ${d.temas_sin_tocar.slice(0, 5).join(", ")}${d.temas_sin_tocar.length > 5 ? "…" : ""}.`);
  if (d.tiempo_que_no_cabe_en_calendario_min) sinks.push(`Te faltan ${fmtMin(d.tiempo_que_no_cabe_en_calendario_min)} que no caben en tu horario.`);
  if (d.ultimo_simulacro != null && d.ultimo_simulacro < 5) sinks.push(`Suspendiste tu último simulacro (${d.ultimo_simulacro.toFixed(1)}).`);
  if (d.explicaciones_media != null && d.explicaciones_media < 60) sinks.push(`Cuando explicas de memoria sacas un ${d.explicaciones_media}%: lo has leído, no lo sabes.`);
  const plan = [];
  if (d.temas_flojos_que_puntuan_mucho.length) plan.push(`Hoy mismo: ${d.temas_flojos_que_puntuan_mucho[0]}, y explícalo de memoria al acabar.`);
  if (d.tiempo_que_no_cabe_en_calendario_min) plan.push(`Sube tu tiempo diario o acepta sacrificar los temas que menos puntúan.`);
  if (!d.simulacros_hechos) plan.push("Haz un simulacro real esta semana, cronometrado y sin apuntes.");
  plan.push("Sigue el calendario de Apuntia sin saltarte días: la constancia gana a los atracones.");
  if (d.dias_que_faltan <= 2) plan.push("Usa ⚡ Plan en 1 minuto y duerme: estudiar de madrugada no suma.");
  return { verdict, grade: gr, roast: roast.join(" "), saves: saves.length ? saves : ["Sinceramente… poca cosa todavía."], sinks: sinks.length ? sinks : ["Nada grave. Que no se te suba."], plan };
}
async function profeVerdict(ex) {
  const s = subj(ex.subjectId);
  modal(`<h2>😈 El Profe Implacable revisa ${esc(s.name)}…</h2><p class="muted">Revisando tus temas, horas, explicaciones y simulacros…</p>`);
  const d = verdictData(ex); let v = null;
  if (hasAI()) { try { v = await aiVerdict(d); } catch (e) { toast("IA no disponible, veredicto local"); } }
  if (!v) v = localVerdict(d);
  const cls = /APROB/.test(v.verdict) ? "ok" : /FILO/.test(v.verdict) ? "warn" : "bad";
  modal(`<h2>😈 Profe Implacable · ${esc(s.name)}</h2>
    <div class="hero verdict ${cls}"><span class="muted">SI EL EXAMEN FUERA HOY</span><div class="bignote">${(+v.grade).toFixed(1)}</div><div class="vtag">${esc(v.verdict)}</div></div>
    <blockquote class="roast">“${esc(v.roast)}”</blockquote>
    <div class="cols"><div class="col g"><h4>Lo que te salva</h4>${v.saves.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div><div class="col r"><h4>Lo que te hunde</h4>${v.sinks.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div></div>
    <h3>Lo que haría yo en tu lugar</h3><ol>${v.plan.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
    <div class="tools"><button class="primary" data-act="mock:${ex.id}">🎓 Demuéstramelo: simulacro real</button><button data-act="plan1:${ex.id}">⚡ Plan en 1 minuto</button></div>
    <p class="muted small">El Profe Implacable es un personaje ficticio. Su nota se basa en tus datos reales en Apuntia: cuanto más registres, más acierta.</p>`);
}

// ---------- Simulacro de examen real ----------
function mockSetup(ex) {
  const s = subj(ex.subjectId); const ts = examTopics(ex);
  const withNotes = ts.filter((t) => notesForTopic(s.id, t).length); const past = S.notes.filter((n) => n.subjectId === s.id && n.kind === "past");
  const anyNotes = S.notes.some((n) => n.subjectId === s.id);
  modal(`<h2>🎓 Simulacro real · ${esc(s.name)}</h2>
    <p>Temas con apuntes: <b>${withNotes.length}/${ts.length}</b>${past.length ? ` · exámenes antiguos: <b>${past.length}</b>` : ""}.</p>
    ${!anyNotes && !hasAI() ? `<p class="pill bad">Necesito tus apuntes para hacerte el examen. Súbelos en 📄 Apuntes.</p>` : ""}
    ${withNotes.length < ts.length ? `<p class="muted">Los temas sin apuntes también cuentan para tu nota real: se puntúan según lo que hayas estudiado de ellos.</p>` : ""}
    <div class="row"><label>Preguntas tipo test <input type="number" id="mN" value="10" min="0" max="30" style="width:70px"></label>
      <label>Preguntas de desarrollo <input type="number" id="mO" value="2" min="0" max="6" style="width:70px"></label>
      <label>Tiempo <input type="number" id="mT" value="45" min="5" max="240" style="width:70px"> min</label>
      <label><input type="checkbox" id="mPen"> Los fallos restan (−0,33)</label></div>
    <p class="muted">Sin apuntes, como en el examen de verdad. ${hasAI() ? "La IA redactará y corregirá el examen." : "Se genera y corrige con el motor local."}</p>
    <button class="primary" id="mGo" ${!anyNotes && !hasAI() ? "disabled" : ""}>Empezar examen</button>`);
  $("#mGo").onclick = async () => { $("#mGo").disabled = true; $("#mGo").textContent = "Preparando examen…"; await runMock(ex, +$("#mN").value, +$("#mO").value, +$("#mT").value, $("#mPen").checked); };
}
async function runMock(ex, nMcq, nOpen, minutes, penalize) {
  const s = subj(ex.subjectId); const ts = examTopics(ex);
  const material = ts.flatMap((t) => notesForTopic(s.id, t).map((n) => ({ t, n })));
  const extra = S.notes.filter((n) => n.subjectId === s.id && (n.kind === "past" || !material.some((m) => m.n === n)));
  let mcq = [], open = [];
  if (hasAI()) {
    try { const text = [...material.map((m) => `## ${m.t.title}\n${m.n.text}`), ...extra.map((n) => `## ${n.title}\n${n.text}`)].join("\n\n").slice(0, 120000); const r = await aiExam(s.name, text || ts.map((t) => t.title).join("\n"), nMcq, nOpen); mcq = r.mcq; open = r.open; }
    catch (e) { toast("IA no disponible, examen local"); }
  }
  if (!mcq.length && !open.length) {
    const pool = [...material.flatMap((m) => (m.n.gen?.quiz || local.quiz(m.n.text)).map((q) => ({ ...q, topicId: m.t.id }))), ...extra.flatMap((n) => n.gen?.quiz || local.quiz(n.text)),
      ...S.decks.filter((d) => d.subjectId === s.id).flatMap((d) => local.quiz("", d.cards))];
    const seen = new Set(); mcq = pool.filter((q) => !seen.has(q.q) && seen.add(q.q)).sort(() => Math.random() - 0.5).slice(0, nMcq);
    const byWeight = [...new Map(material.map((m) => [m.t.id, m])).values()].sort((a, b) => (b.t.weight || 2) - (a.t.weight || 2) || Math.random() - 0.5);
    open = byWeight.slice(0, nOpen).map((m) => ({ ...local.openQuestions(m.t.title, m.n.text, 1)[0], topicId: m.t.id }));
  }
  if (!mcq.length && !open.length) return modal(`<h2>No hay suficiente material</h2><p>Sube apuntes de ${esc(s.name)} en 📄 Apuntes y vuelve a intentarlo.</p>`);
  const end = Date.now() + minutes * 60000;
  modal(`<div class="examhead"><b>🎓 Examen de ${esc(s.name)}</b><span id="mClock" class="pill warn"></span></div>
    <p class="muted">${mcq.length} preguntas tipo test${penalize ? " (los fallos restan)" : ""} · ${open.length} de desarrollo. Contesta y pulsa “Entregar”.</p>
    ${mcq.length ? `<h3>Parte 1 · Tipo test</h3>` + mcq.map((q, i) => `<div class="tq"><b>${i + 1}. ${esc(q.q)}</b>${q.options.map((o, k) => `<label class="topt"><input type="radio" name="m${i}" value="${k}"> ${esc(o)}</label>`).join("")}</div>`).join("") : ""}
    ${open.length ? `<h3>Parte 2 · Desarrollo</h3>` + open.map((q, i) => `<div class="tq"><b>${i + 1}. ${esc(q.q)}</b><textarea data-open="${i}" rows="6" placeholder="Tu respuesta…"></textarea></div>`).join("") : ""}
    <button class="primary" id="mSubmit">Entregar examen</button>`, true);
  const clock = setInterval(() => { const left = Math.max(0, end - Date.now()); const el = $("#mClock"); if (!el) return clearInterval(clock); el.textContent = `⏱️ ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}`; if (!left) { clearInterval(clock); toast("¡Tiempo! Se entrega el examen"); submit(); } }, 500);
  const submit = async () => {
    clearInterval(clock); const btn = $("#mSubmit"); if (!btn || btn.disabled) return; btn.disabled = true; btn.textContent = "Corrigiendo…";
    let right = 0, wrong = 0; const mres = mcq.map((q, i) => { const c = $(`input[name=m${i}]:checked`); const a = c ? +c.value : null; if (a === q.answer) right++; else if (a != null) wrong++; return { q, a }; });
    const mcqScore = mcq.length ? Math.max(0, right - (penalize ? wrong / 3 : 0)) / mcq.length : null;
    const ores = [];
    for (const [i, q] of open.entries()) {
      const ans = $(`[data-open="${i}"]`).value.trim(); let r = { score: 0, good: [], missing: [], confused: [], feedback: "En blanco." };
      if (ans.length > 10) { r = null; if (hasAI()) { try { r = await aiCorrect(q.q, q.ref, ans, true); } catch {} } if (!r) r = localCorrect(q.ref, ans); }
      ores.push({ q, ans, r });
      const t = topicOf(s.id, q.topicId); if (t) { t.mastery = t.mastery == null ? r.score / 100 : (t.mastery + r.score / 100) / 2; }
    }
    const openScore = open.length ? ores.reduce((a, o) => a + o.r.score / 100, 0) / open.length : null;
    const parts = [[mcqScore, open.length ? 0.6 : 1], [openScore, mcq.length ? 0.4 : 1]].filter(([v]) => v != null);
    const simGrade = (parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0)) * 10;
    // Temas sin apuntes: cuentan según su dominio estimado
    const covered = new Set(material.map((m) => m.t.id)); const tw = ts.reduce((a, t) => a + (t.weight || 2), 0) || 1;
    const unc = ts.filter((t) => !covered.has(t.id)); const uncW = unc.reduce((a, t) => a + (t.weight || 2), 0);
    const realGrade = hasAI() || !uncW ? simGrade : ((tw - uncW) / tw) * simGrade + (unc.reduce((a, t) => a + (t.weight || 2) * topicMastery(t), 0) / tw) * 10;
    S.quizHist.push({ mock: true, examId: ex.id, subjectId: s.id, grade: realGrade, score: right, total: mcq.length, date: today() }); save();
    const li = (a) => a.length ? a.map((x) => `<div>• ${esc(x)}</div>`).join("") : `<div class="muted">—</div>`;
    modal(`<h2>🎓 Resultado del simulacro · ${esc(s.name)}</h2>
      <div class="hero verdict ${realGrade >= 5 ? "ok" : "bad"}"><span class="muted">TU NOTA</span><div class="bignote">${realGrade.toFixed(1)}</div><div class="vtag">${realGrade >= 5 ? "APROBADO" : "SUSPENSO"}</div>
      <span class="muted">${mcq.length ? `Test: ${right} bien, ${wrong} mal, ${mcq.length - right - wrong} en blanco. ` : ""}${open.length ? `Desarrollo: ${pct(openScore)}. ` : ""}${realGrade !== simGrade ? `En lo preguntado sacas un ${simGrade.toFixed(1)}; ${unc.length} temas sin apuntes bajan/suben la nota real según lo que los domines.` : ""}</span></div>
      ${mres.filter((m) => m.a !== m.q.answer).length ? `<h3>Fallos del test</h3>${mres.filter((m) => m.a !== m.q.answer).map((m) => `<p><b>${esc(m.q.q)}</b><br>${m.a != null ? `❌ ${esc(m.q.options[m.a])}<br>` : "⚪ En blanco<br>"}✅ ${esc(m.q.options[m.q.answer])}</p>`).join("")}` : ""}
      ${ores.map((o) => `<h3>${esc(o.q.q)} · ${o.r.score}%</h3><p class="muted">${esc(o.r.feedback)}</p><div class="cols"><div class="col g"><h4>Bien</h4>${li(o.r.good)}</div><div class="col y"><h4>Te has dejado</h4>${li(o.r.missing)}</div><div class="col r"><h4>Has confundido</h4>${li(o.r.confused)}</div></div>`).join("")}
      <div class="tools"><button class="danger" data-act="verdict:${ex.id}">😈 Veredicto del Profe Implacable</button><button data-act="mock:${ex.id}">Repetir simulacro</button></div>`, true);
  };
  $("#mSubmit").onclick = submit;
}

// ---------- Plan en 1 minuto ----------
function survivalPlan(ex) {
  const s = subj(ex.subjectId);
  modal(`<h2>⚡ Plan en 1 minuto · ${esc(s.name)}</h2><p class="muted">Hora a hora hasta el examen: lo que más puntúa primero, descansos, simulacro y dormir.</p>
    <div class="row"><label>Hora del examen <input type="time" id="spExam" value="${ex.time || "09:00"}"></label><label>Me acuesto <input type="time" id="spBed" value="23:30"></label><label>Me levanto <input type="time" id="spWake" value="07:30"></label><button class="primary" id="spGo">Generar plan</button></div><div id="spOut"></div>`, true);
  $("#spGo").onclick = () => {
    ex.time = $("#spExam").value; save();
    const at = (date, hm) => { const [h, m] = hm.split(":").map(Number); const d = new Date(date + "T00:00:00"); d.setHours(h, m, 0, 0); return d; };
    const ymdL = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const examT = at(ex.date, ex.time); const bed = $("#spBed").value, wake = $("#spWake").value; const DAY = 86400000;
    let cur = new Date(); cur.setMinutes(Math.ceil(cur.getMinutes() / 15) * 15, 0, 0);
    if (cur >= examT) return ($("#spOut").innerHTML = "<p>El examen ya ha empezado. ¡Suerte!</p>");
    const sleepWindow = (d) => { const B = at(ymdL(d), bed), W = at(ymdL(d), wake); if (B > W) return d < W ? [new Date(B - DAY), W] : [B, new Date(W.getTime() + DAY)]; return d < W ? [B, W] : [new Date(B.getTime() + DAY), new Date(W.getTime() + DAY)]; };
    const tasks = examTopics(ex).filter((t) => topicMastery(t) < 0.9).map((t) => ({ t, prio: (t.weight || 2) * (1 - topicMastery(t)), need: Math.max(20, Math.round((s.perTopic || 45) * (1 - topicMastery(t)))) })).sort((a, b) => b.prio - a.prio);
    const rows = []; const fmt = (d) => d.toLocaleString("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" });
    const push = (a, b, kind, txt) => rows.push(`<tr><td>${fmt(a)}–${b.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</td><td><span class="blk ${kind}">${{ study: "Estudiar", break: "Descanso", sleep: "Dormir", test: "Simulacro" }[kind]}</span>${esc(txt)}</td></tr>`);
    const reserveEnd = new Date(examT.getTime() - 30 * 60000); let mockDone = false, sinceBreak = 0, ti = 0, guard = 0;
    while (cur < reserveEnd && guard++ < 500) {
      const [sl, wk] = sleepWindow(cur);
      if (cur >= sl && cur < wk) { const end = wk < examT ? wk : reserveEnd; push(cur, end, "sleep", " Dormir también es estudiar: consolidas la memoria."); cur = end; sinceBreak = 0; continue; }
      const limit = Math.min(sl > cur ? sl : Infinity, reserveEnd); const room = Math.round((limit - cur) / 60000);
      if (room < 10) { cur = new Date(limit); continue; }
      if (!mockDone && (ti >= tasks.length || (sl > cur && room <= 60 && examT - sl < DAY * 1.1))) { const len = Math.min(40, room); const e2 = new Date(cur.getTime() + len * 60000); push(cur, e2, "test", " Simulacro (botón 🎓) y repasa los fallos."); cur = e2; mockDone = true; continue; }
      if (sinceBreak >= 40) { const e2 = new Date(cur.getTime() + 10 * 60000); push(cur, e2, "break", " Levántate, agua, nada de móvil."); cur = e2; sinceBreak = 0; continue; }
      if (ti < tasks.length) { const task = tasks[ti]; const len = Math.min(task.need, 50 - sinceBreak, room); const e2 = new Date(cur.getTime() + len * 60000); push(cur, e2, "study", ` ${task.t.title} · ${["puntúa poco", "puntúa normal", "puntúa mucho"][(task.t.weight || 2) - 1]}${len >= task.need ? " → al acabar, 🧠 Explícalo" : ""}`); task.need -= len; if (task.need <= 0) ti++; sinceBreak += len; cur = e2; continue; }
      const len = Math.min(45, room); const e2 = new Date(cur.getTime() + len * 60000); push(cur, e2, "study", " Repaso con flashcards de lo más flojo"); sinceBreak += len; cur = e2;
    }
    push(reserveEnd, examT, "study", " Repaso rápido de esquemas y ¡al examen!");
    const left = tasks.slice(ti).map((x) => x.t.title);
    $("#spOut").innerHTML = `<table class="sched">${rows.join("")}</table>` + (left.length ? `<p class="pill warn">No da tiempo a todo. Si vas justo, sáltate: ${left.map(esc).join(", ")}</p>` : `<p class="pill ok">Da tiempo a todo el temario pendiente.</p>`);
  };
}

// =====================================================================
// POMODORO, MÉTODOS, PROGRESO, PERFIL
// =====================================================================
R.timer = () => pomo.render();
R.ctimer = () => ctimer.render();

R.methods = () => {
  const st = S.profile.style; const rec = recommendMethods(st);
  $("#view-methods").innerHTML = `<h1>🧭 Métodos de estudio</h1>${styleCard(st)}
    <div class="tools"><button id="retest">${st ? "🔁 Repetir el test" : "📝 Hacer el test"}</button></div>
    <h2>Todos los métodos</h2><p class="muted">Marca los que quieres usar. El calendario te asignará uno a cada sesión según el tipo (aprender, repasar o preparar examen) y tu estilo.</p>
    <div class="mgrid">${METHODS.map((m) => methodPick(m, rec)).join("")}</div>`;
  bindMethodPick();
  $("#doTest") && ($("#doTest").onclick = () => onboarding(4)); $("#retest").onclick = () => onboarding(4);
};

R.progress = () => {
  const d = today(); const perDay = {}; const perDaySubj = {};
  S.logs.forEach((l) => { perDay[l.date] = (perDay[l.date] || 0) + l.min; ((perDaySubj[l.date] ||= {})[l.subjectId || ""] = (perDaySubj[l.date]?.[l.subjectId || ""] || 0) + l.min); });
  const sumRange = (a, b) => { let t = 0; for (let x = a; x <= b; x = addDays(x, 1)) t += perDay[x] || 0; return t; };
  const monday = addDays(d, -weekday(d)); const week = sumRange(monday, addDays(monday, 6)); const prevWeek = sumRange(addDays(monday, -7), addDays(monday, -1));
  const diff = week - prevWeek; const diffPct = prevWeek ? Math.round((diff / prevWeek) * 100) : null;
  const goalDays = [...Array(7)].filter((_, i) => { const x = addDays(monday, i); return x <= d && (perDay[x] || 0) >= (S.profile.dailyMin[i] || 0) && (S.profile.dailyMin[i] || 0) > 0; }).length;
  const goalAvg = Math.round(S.profile.dailyMin.reduce((a, b) => a + b, 0) / 7);
  const wk = [...Array(7)].map((_, i) => ({ day: addDays(monday, i), min: perDay[addDays(monday, i)] || 0, goal: S.profile.dailyMin[i] || 0 }));
  const wmax = Math.max(60, ...wk.map((x) => x.min), ...wk.map((x) => x.goal));
  const logged = new Set(Object.keys(perDay)); let streak = 0; for (let i = logged.has(d) ? 0 : 1; logged.has(addDays(d, -i)); i++) streak++;
  const allTopics = S.subjects.flatMap((s) => s.topics); const studied = allTopics.filter((t) => t.status > 0).length;
  const total = Object.values(perDay).reduce((a, b) => a + b, 0);
  const plan = buildPlan(); const ups = upcomingExams(); const next = ups[0]; const nf = next && forecast(next, plan);
  const paceTxt = nf ? ({ ok: "Vas bien", warn: "Vas justo", bad: "Vas tarde" }[nf.level]) : "";

  // Mapa de días (17 semanas)
  const WEEKS = 17; const hmStart = addDays(monday, -7 * (WEEKS - 1)); const hmDays = []; for (let x = hmStart; x <= addDays(monday, 6); x = addDays(x, 1)) hmDays.push(x);
  const inRange = hmDays.filter((x) => x <= d); const studiedDays = inRange.filter((x) => perDay[x]).length; const hmTotal = inRange.reduce((a, x) => a + (perDay[x] || 0), 0);
  const best = inRange.reduce((b, x) => ((perDay[x] || 0) > (perDay[b] || 0) ? x : b), inRange[0]);
  const lvl = (m) => (m === 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4);
  let months = ""; let lastM = "";
  for (let w = 0; w < WEEKS; w++) { const m = addDays(hmStart, w * 7).slice(5, 7); months += `<span>${m !== lastM ? new Date(addDays(hmStart, w * 7) + "T12:00").toLocaleDateString("es-ES", { month: "short" }).replace(".", "") : ""}</span>`; lastM = m; }
  const cells = hmDays.map((x) => x > d ? `<i class="future"></i>` : `<i class="h${lvl(perDay[x] || 0)} ${x === hmSel ? "sel" : ""}" data-hday="${x}" title="${fmtDate(x)}: ${fmtMin(perDay[x] || 0)}"></i>`).join("");

  // Reparto por asignatura
  const bySubj = {}; S.logs.forEach((l) => (bySubj[l.subjectId || ""] = (bySubj[l.subjectId || ""] || 0) + l.min));
  const slices = Object.entries(bySubj).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).map(([id, m]) => ({ id, m, name: subj(id)?.name || "General", color: subj(id)?.color || "#8a8fb0" }));

  // Temario
  const tem = S.subjects.filter((s) => s.topics.length).map((s) => { const rated = s.topics.filter((t) => t.mastery != null || t.status > 0); return { s, rated: rated.length, avg: rated.length ? rated.reduce((a, t) => a + topicMastery(t), 0) / rated.length : 0 }; });
  const ratedAll = tem.reduce((a, x) => a + x.rated, 0);
  const mlvl = (t) => (t.mastery == null && !t.status ? "m0" : topicMastery(t) < 0.25 ? "m1" : topicMastery(t) < 0.5 ? "m2" : topicMastery(t) < 0.75 ? "m3" : "m4");

  $("#view-progress").innerHTML = `<h1>📈 Progreso</h1>
    <div class="weekhero">
      <span class="eyebrow">ESTA SEMANA</span>
      <div class="row" style="align-items:baseline"><span class="bigtime">${fmtMin(week)}</span>${prevWeek || week ? `<span class="chip">${diff >= 0 ? "+" : "−"}${fmtMin(Math.abs(diff))} que la anterior</span>` : ""}</div>
      <div class="muted">${goalDays} ${goalDays === 1 ? "día llegaste" : "días llegaste"} a tu objetivo diario (media ${fmtMin(goalAvg)})</div>
      <div class="wbars" role="img" aria-label="Minutos estudiados cada día de esta semana">
        <div class="goalline" style="bottom:${(goalAvg / wmax) * 100}%" title="Objetivo medio: ${fmtMin(goalAvg)}"></div>
        ${wk.map((x, i) => `<div class="wcol ${x.day === d ? "today" : ""} ${x.day > d ? "fut" : ""}" title="${DAYS[i]}: ${fmtMin(x.min)} de ${fmtMin(x.goal)}"><div class="wbar ${x.min >= x.goal && x.goal ? "hit" : ""}" style="height:${Math.max(x.min ? 3 : 1.5, (x.min / wmax) * 100)}%"></div><span>${"LMXJVSD"[i]}</span></div>`).join("")}
      </div>
    </div>
    <div class="grid2">
      ${statCard("🔥", "Racha", `${streak} ${streak === 1 ? "día" : "días"}`, "Seguidos estudiando")}
      ${statCard("🏆", "Temario", allTopics.length ? pct(studied / allTopics.length) : "—", `${studied} de ${allTopics.length} temas estudiados`)}
      ${statCard("⏱️", "Total estudiado", fmtMin(total), diffPct == null ? "Esta semana: " + fmtMin(week) : `Esta semana, ${diffPct >= 0 ? "+" : ""}${diffPct} %`)}
      ${statCard("🎯", "Próximo examen", next ? `${nf.daysLeft} ${nf.daysLeft === 1 ? "día" : "días"}` : "—", next ? `<span class="${nf.level}-t">${esc(subj(next.subjectId).name)} · ${paceTxt}</span>` : "Sin exámenes")}
    </div>
    <h2>Tus exámenes</h2><p class="muted">Toca un examen para ver qué te falta y qué repasar.</p>
    ${ups.map((ex) => { const f = forecast(ex, plan); const s = subj(ex.subjectId); const g = predictGrade(ex); return `<div class="card row exlist" data-act="grade:${ex.id}">${dot(s)}<b style="flex:1">${esc(s.name)}${ex.title !== "Examen" ? " · " + esc(ex.title) : ""}</b><span class="muted">${fmtDate(ex.date)} · ${f.daysLeft} días · nota hoy ${g.grade.toFixed(1)}</span><span class="pill ${f.level}">${f.label}</span></div>`; }).join("") || `<p class="muted">Sin exámenes próximos.</p>`}
    <div class="card row quickmock"><span class="qicon">🎓</span><div style="flex:1"><b>Simulacro rápido</b><div class="muted">12 minutos y 10 preguntas de tus apuntes: te da tu nota y qué repasar para subirla.</div></div>
      <select id="qmSubj">${S.subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select><button class="primary" id="qmGo">▶ Hacer simulacro</button></div>
    <h2>Tu tiempo</h2><p class="muted">Cada casilla es un día: cuanto más oscura, más tiempo estudiaste. Toca una para verlo.</p>
    <div class="card"><div class="row"><h3 style="flex:1;margin:0">Tus días de estudio</h3><span class="muted">${studiedDays} días · ${fmtMin(hmTotal)} en ${WEEKS} semanas</span></div>
      <div class="hm"><div class="hmonths">${months}</div><div class="hdays"><span>L</span><span></span><span>X</span><span></span><span>V</span><span></span><span>D</span></div><div class="hgrid">${cells}</div></div>
      <div class="row"><span style="flex:1">${perDay[best] ? `Tu mejor día: <b>${fmtDate(best, { day: "numeric", month: "short" })}, ${fmtMin(perDay[best])}</b>` : "Aún no hay días registrados"}</span><span class="muted hlegend">Menos <i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i> Más</span></div>
      <div id="hDetail">${hmSel ? dayDetail(hmSel, perDaySubj[hmSel]) : ""}</div></div>
    <div class="card"><h3>Reparto del tiempo</h3><p class="muted">Por asignatura, desde que empezaste</p>
      ${slices.length ? `<div class="donutwrap">${donut(slices, total)}<table class="dlegend">${slices.map((x) => `<tr><td><i class="dot" style="background:${x.color}"></i>${esc(x.name)}</td><td><b>${(x.m / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h</b></td><td class="muted">${Math.round((x.m / total) * 100)}%</td></tr>`).join("")}</table></div>` : `<p class="muted">Usa el Pomodoro para registrar tu estudio.</p>`}</div>
    <h2>Tu temario</h2><p class="muted">Cada casilla es un tema, con el color de cuánto te lo sabes. ${ratedAll} de ${allTopics.length} valorados. Toca uno para explicarlo de memoria.</p>
    <div class="card">${tem.map(({ s, avg: a, rated }) => `<div class="temrow"><div class="row"><b style="flex:1">${dot(s)}${esc(s.name)}</b><span>${rated ? pct(a) + " de media" : "sin valorar"}</span></div>
      <div class="temgrid">${s.topics.map((t) => `<i class="${mlvl(t)}" data-explain="${s.id}|${t.id}" title="${esc(t.title)}: ${t.mastery == null && !t.status ? "sin valorar" : pct(topicMastery(t))}"></i>`).join("")}</div></div>`).join("") || `<p class="muted">Añade temas en 📚 Asignaturas.</p>`}
      <div class="muted hlegend">Sin valorar <i class="m0"></i> · No lo sé <i class="m1"></i><i class="m2"></i><i class="m3"></i><i class="m4"></i> Me lo sé</div></div>
    <div class="card"><h3>🧭 Tiempo por método</h3>${methodBars()}</div>
    <form id="manualLog" class="card row"><b>Registrar estudio a mano:</b><select name="s">${subjOptions("", "(general)")}</select><input name="min" type="number" min="1" placeholder="minutos" required><button>Guardar</button></form>`;
  $$("[data-hday]").forEach((c) => (c.onclick = () => { hmSel = c.dataset.hday; R.progress(); $("#hDetail").scrollIntoView({ block: "nearest" }); }));
  $("#qmGo") && ($("#qmGo").onclick = () => quickMock($("#qmSubj").value));
  $("#manualLog").onsubmit = (e) => { e.preventDefault(); logStudy(+e.target.min.value, e.target.s.value || null, null, null); toast("Guardado"); R.progress(); };
};
let hmSel = null;
const statCard = (icon, label, value, sub) => `<div class="statcard"><span class="sicon">${icon}</span><span class="muted">${label}</span><b>${value}</b><span class="muted">${sub}</span></div>`;
function dayDetail(day, by) {
  const rows = Object.entries(by || {}).sort((a, b) => b[1] - a[1]);
  return `<div class="dayd"><b>${fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}</b>: ${rows.length ? rows.map(([id, m]) => `${dot(subj(id))}${esc(subj(id)?.name || "General")} ${fmtMin(m)}`).join(" · ") : "no estudiaste"}</div>`;
}
function donut(slices, total) {
  const R0 = 70, W = 22, C = 2 * Math.PI * R0; let off = 0; const gap = slices.length > 1 ? 2 : 0;
  const arcs = slices.map((x) => { const len = (x.m / total) * C; const a = `<circle r="${R0}" cx="90" cy="90" fill="none" stroke="${x.color}" stroke-width="${W}" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)"><title>${esc(x.name)}: ${fmtMin(x.m)} (${Math.round((x.m / total) * 100)}%)</title></circle>`; off += len; return a; }).join("");
  return `<svg viewBox="0 0 180 180" class="donut" role="img" aria-label="Reparto del tiempo por asignatura">${arcs}<text x="90" y="88" text-anchor="middle" class="dnum">${Math.round(total / 60)} h</text><text x="90" y="108" text-anchor="middle" class="dsub">en total</text></svg>`;
}
function methodBars() {
  const o = {}; S.logs.forEach((l) => (o[l.method || ""] = (o[l.method || ""] || 0) + l.min)); const rows = Object.entries(o).sort((a, b) => b[1] - a[1]); const max = Math.max(1, ...rows.map((r) => r[1]));
  return rows.map(([id, m]) => `<div>${method(id) ? method(id).icon + " " + method(id).name : "Sin método"} · ${fmtMin(m)}<div class="bar"><i style="width:${(m / max) * 100}%"></i></div></div>`).join("") || `<p class="muted">Elige un método al empezar el Pomodoro.</p>`;
}
function quickMock(sid) {
  const s = subj(sid); if (!s) return toast("Añade una asignatura");
  const ex = upcomingExams().find((e) => e.subjectId === sid) || { id: "quick-" + sid, subjectId: sid, title: "Simulacro", date: today(), topicIds: [] };
  modal(`<h2>🎓 Preparando simulacro de ${esc(s.name)}…</h2>`); runMock(ex, 10, 0, 12, false);
}
// Botón central "Estudiar": empieza lo siguiente del plan de hoy
function quickStudy() {
  if (S.timer && !S.timer.paused && S.timer.endAt) return show("timer");
  const b = (buildPlan().plan[today()] || []).find((x) => x.min > 0 && x.kind !== "exam");
  show("timer"); if (b) { pomo.presetAndStart(b.subjectId, b.topicId || null, b.method || null); toast(`A por ello: ${subj(b.subjectId)?.name} · ${b.label}`); }
}

R.settings = () => {
  const p = S.profile;
  $("#view-settings").innerHTML = `<h1>⚙️ Perfil y ajustes</h1>
    <div class="card"><h2>${esc(p.name || "Tu perfil")}</h2><p class="muted">${[p.level, p.course, p.center, p.region].filter(Boolean).map(esc).join(" · ") || "Sin datos"}</p>
      <div class="tools"><button data-ob="1">✏️ Editar datos y centro</button><button data-ob="2">📚 Asignaturas y fechas</button><button data-ob="3">⏱️ Tiempo por día</button><button data-ob="4">📝 Test de estilo</button><button data-ob="5">🧭 Métodos</button></div></div>
    <div class="card"><h2>🤖 IA avanzada (opcional)</h2>
      <p>Apuntia funciona gratis sin conexión con su motor propio. Si pegas una clave de la API de Claude, la IA redacta resúmenes, tests y exámenes más precisos, corrige como un profesor real y busca exámenes antiguos en internet por ti. La clave solo se guarda en este navegador.</p>
      <div class="row"><input id="apiKey" type="password" placeholder="sk-ant-..." value="${S.apiKey ? "••••••••" + S.apiKey.slice(-4) : ""}" style="flex:1"><button class="primary" id="saveKey">Guardar</button><button id="clearKey">Borrar</button></div></div>
    <div class="card"><h2>📲 Instalar la app</h2><p class="muted">En el móvil o la tablet: menú del navegador → “Añadir a pantalla de inicio”. Funciona sin conexión.</p><button id="installBtn" ${deferredInstall ? "" : "hidden"}>Instalar Apuntia</button></div>
    <div class="card"><h2>💾 Copia de seguridad</h2><button id="exportBtn">⬇️ Exportar datos</button> <label class="btn">⬆️ Importar <input type="file" id="importFile" accept=".json" hidden></label> <button id="resetBtn" class="danger">Borrar todo</button></div>`;
  $$("[data-ob]").forEach((b) => (b.onclick = () => onboarding(+b.dataset.ob)));
  $("#saveKey").onclick = () => { const v = $("#apiKey").value.trim(); if (v && !v.startsWith("••")) { S.apiKey = v; save(); toast("Clave guardada en este navegador"); R.settings(); } };
  $("#clearKey").onclick = () => { S.apiKey = ""; save(); R.settings(); toast("Clave borrada"); };
  $("#installBtn").onclick = () => deferredInstall?.prompt();
  $("#exportBtn").onclick = () => { const { apiKey, ...data } = S; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = `apuntia-${today()}.json`; a.click(); };
  $("#importFile").onchange = async (e) => { try { const d = JSON.parse(await e.target.files[0].text()); replaceState({ ...d, apiKey: S.apiKey }); toast("Datos importados"); location.reload(); } catch { toast("Archivo no válido"); } };
  $("#resetBtn").onclick = () => { if (confirm("¿Borrar TODOS tus datos?")) { resetState(); location.reload(); } };
};

// ---------- Tema y barra inferior ----------
const applyTheme = () => { document.documentElement.dataset.theme = S.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"); };
applyTheme();
$("#themeBtn").onclick = () => { S.theme = document.documentElement.dataset.theme === "light" ? "dark" : "light"; save(); applyTheme(); };
$$("#bottomNav [data-view]").forEach((b) => (b.onclick = () => show(b.dataset.view)));
$("#studyBtn").onclick = quickStudy;

// ---------- Arranque ----------
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
pomo.resumeOnLoad();
ctimer.resumeOnLoad();
show("dashboard");
if (!S.profile.onboarded) onboarding(0);
