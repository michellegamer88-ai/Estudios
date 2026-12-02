// Apuntia — planificador de estudio con IA. Todo se guarda en localStorage.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
const fmtDate = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2200); };

// ---------- Estado ----------
const KEY = "apuntia-v1";
const blank = { exams: [], logs: [], notes: [], decks: [], quizzes: [], quizHist: [], apiKey: "" };
let S = { ...blank, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
const save = () => { localStorage.setItem(KEY, JSON.stringify(S)); };

// ---------- Navegación ----------
const renders = {};
function show(view) {
  $$("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  renders[view]?.();
}
$$("#nav button").forEach((b) => (b.onclick = () => show(b.dataset.view)));

// ---------- Predicción ----------
function examForecast(ex) {
  const daysLeft = Math.max(0, daysBetween(today(), ex.date));
  const remaining = ex.topics.reduce((s, t) => s + (t.status === 0 ? ex.perTopic : t.status === 1 ? ex.perTopic * 0.3 : 0), 0);
  const since = addDays(today(), -13);
  const recent = S.logs.filter((l) => l.examId === ex.id && l.date >= since);
  const firstLog = S.logs.filter((l) => l.examId === ex.id).map((l) => l.date).sort()[0];
  const span = firstLog ? Math.min(14, daysBetween(firstLog, today()) + 1) : 0;
  const realPace = span ? recent.reduce((s, l) => s + l.min, 0) / span : null;
  const pace = realPace ?? ex.daily;
  const capacity = pace * daysLeft;
  const ratio = remaining === 0 ? Infinity : capacity / remaining;
  const needed = daysLeft ? Math.ceil(remaining / daysLeft) : remaining;
  const done = ex.topics.length ? ex.topics.filter((t) => t.status > 0).length / ex.topics.length : 0;
  let level = "ok", label = "Llegas con margen";
  if (remaining === 0) label = "¡Temario completo! Solo repasar";
  else if (daysLeft === 0) { level = "bad"; label = "El examen es hoy"; }
  else if (ratio < 0.8) { level = "bad"; label = "A este ritmo no llegas"; }
  else if (ratio < 1.1) { level = "warn"; label = "Vas justo"; }
  const finishDate = pace > 0 && remaining > 0 ? addDays(today(), Math.ceil(remaining / pace)) : today();
  return { daysLeft, remaining, pace, realPace, needed, ratio, level, label, done, finishDate };
}

function nextTopic(ex) { return ex.topics.find((t) => t.status === 0) || ex.topics.find((t) => t.status === 1); }
function dueCards() { const d = today(); return S.decks.reduce((s, dk) => s + dk.cards.filter((c) => (c.due || d) <= d).length, 0); }

// ---------- Dashboard ----------
renders.dashboard = () => {
  const d = today();
  const todayMin = S.logs.filter((l) => l.date === d).reduce((s, l) => s + l.min, 0);
  const logged = new Set(S.logs.map((l) => l.date));
  let streak = 0; for (let i = logged.has(d) ? 0 : 1; logged.has(addDays(d, -i)); i++) streak++;
  const weekMin = S.logs.filter((l) => l.date > addDays(d, -7)).reduce((s, l) => s + l.min, 0);
  const upcoming = S.exams.filter((e) => e.date >= d);
  $("#stats").innerHTML = [
    ["Hoy", todayMin + " min"], ["Racha", streak + " días"], ["Esta semana", (weekMin / 60).toFixed(1) + " h"],
    ["Exámenes", upcoming.length], ["Tarjetas para hoy", dueCards()],
  ].map(([k, v]) => `<div class="stat"><span class="muted">${k}</span><b>${v}</b></div>`).join("");

  const ranked = upcoming.map((e) => ({ e, f: examForecast(e) })).sort((a, b) => a.f.ratio - b.f.ratio || a.f.daysLeft - b.f.daysLeft);
  if (!S.exams.length) $("#nextStep").innerHTML = `Añade tu primer examen en <a href="#" data-go="exams">Exámenes</a> o crea el temario con una <a href="#" data-go="ocr">foto del índice</a>.`;
  else {
    const top = ranked.find((r) => nextTopic(r.e) && r.f.daysLeft > 0);
    let html = "";
    if (top) {
      const t = nextTopic(top.e);
      const mins = Math.max(top.f.needed, 25);
      html += `<p>Estudia <b>${esc(t.title)}</b> de <b>${esc(top.e.name)}</b> (${t.status === 1 ? "repaso" : "nuevo"}) · ${Math.min(mins, top.e.perTopic)} min.
        <span class="pill ${top.f.level}">${top.f.label}</span></p>
        <button class="primary" data-start="${top.e.id}|${t.id}">▶ Empezar pomodoro</button>`;
    } else html += "<p>Todo el temario está al día. 🎉</p>";
    if (dueCards()) html += ` <button data-go="flash">🃏 Repasar ${dueCards()} tarjetas</button>`;
    $("#nextStep").innerHTML = html;
  }

  $("#forecast").innerHTML = ranked.map(({ e, f }) => `
    <div class="card">
      <h2>${esc(e.name)}</h2>
      <span class="pill ${f.level}">${f.label}</span>
      <div class="bar"><i style="width:${Math.round(f.done * 100)}%"></i></div>
      <div class="muted">${Math.round(f.done * 100)}% del temario · faltan ${f.daysLeft} días (${fmtDate(e.date)})</div>
      <div class="muted">Ritmo ${f.realPace == null ? "previsto" : "real"}: ${Math.round(f.pace)} min/día · necesitas ${f.needed} min/día</div>
      <div class="muted">Nota estimada hoy: <b>${predictGrade(e).grade.toFixed(1)}</b> · <a href="#" data-grade-exam="${e.id}">ver cómo subirla</a></div>
      <div class="muted">Terminarías el temario: ${f.remaining ? fmtDate(f.finishDate) : "—"}</div>
    </div>`).join("") || `<p class="muted">Sin exámenes próximos.</p>`;

  $("#weekPlan").innerHTML = weekPlan();
};

function weekPlan() {
  const d = today(); const plan = {};
  for (const e of S.exams.filter((x) => x.date > d)) {
    const f = examForecast(e);
    const pending = e.topics.filter((t) => t.status < 2);
    const studyDays = Math.max(1, f.daysLeft - 1); // último día: repaso general
    const perDay = Math.ceil(pending.length / studyDays);
    for (let i = 0; i < Math.min(7, f.daysLeft); i++) {
      const day = addDays(d, i);
      const items = i === f.daysLeft - 1 ? [`Repaso general + test de ${e.name}`] : pending.slice(i * perDay, (i + 1) * perDay).map((t) => `${e.name}: ${t.title}`);
      if (items.length) (plan[day] ||= []).push(...items);
    }
  }
  const days = Object.keys(plan).sort();
  return days.length ? `<table>${days.map((day) => `<tr><th>${fmtDate(day)}</th><td>${plan[day].map(esc).join("<br>")}</td></tr>`).join("")}</table>` : `<p class="muted">Nada planificado todavía.</p>`;
}

document.addEventListener("click", (ev) => {
  const ge = ev.target.closest("[data-grade-exam]"); if (ge) { ev.preventDefault(); gradeToday(S.exams.find((e) => e.id === ge.dataset.gradeExam)); }
  const go = ev.target.closest("[data-go]"); if (go) { ev.preventDefault(); show(go.dataset.go); }
  const st = ev.target.closest("[data-start]"); if (st) { const [e, t] = st.dataset.start.split("|"); show("timer"); $("#timerExam").value = e; fillTopicSel(); $("#timerTopic").value = t; startTimer(); }
});

// ---------- Exámenes ----------
$("#examForm").onsubmit = (ev) => {
  ev.preventDefault(); const f = new FormData(ev.target);
  S.exams.push({ id: uid(), name: f.get("name"), date: f.get("date"), daily: +f.get("daily") || 60, perTopic: +f.get("perTopic") || 45, topics: [] });
  save(); ev.target.reset(); renders.exams(); toast("Examen añadido");
};
renders.exams = () => {
  $("#examList").innerHTML = S.exams.sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
    const f = examForecast(e);
    return `<div class="card" data-exam="${e.id}">
      <div class="row"><h2 style="flex:1">${esc(e.name)} · ${fmtDate(e.date)}</h2><span class="pill ${f.level}">${f.label}</span></div>
      <div class="row muted">
        <label>min/día <input type="number" class="small-in" data-field="daily" value="${e.daily}" style="width:80px"></label>
        <label>min/tema <input type="number" data-field="perTopic" value="${e.perTopic}" style="width:80px"></label>
        <label>fecha <input type="date" data-field="date" value="${e.date}"></label>
        <button class="small danger" data-del-exam>Eliminar</button>
      </div>
      <div class="bar"><i style="width:${Math.round(f.done * 100)}%"></i></div>
      <div class="tools">
        <button class="primary small" data-tool="plan">⚡ Plan en 1 minuto</button>
        <button class="small" data-tool="grade">🎯 ¿Qué nota sacarías HOY?</button>
        <button class="small" data-tool="mock">📝 Examen de prueba</button>
      </div>
      ${e.topics.map((t) => `<div class="topic ${t.status === 2 ? "done" : ""}" data-topic="${t.id}">
        <select data-status>${["Pendiente", "Estudiado", "Dominado"].map((s, i) => `<option value="${i}" ${t.status === i ? "selected" : ""}>${s}</option>`).join("")}</select>
        <span>${esc(t.title)}${t.mastery != null ? ` <span class="muted">· dominio ${Math.round(t.mastery * 100)}%</span>` : ""}</span>
        <select data-weight title="¿Cuánto puntúa en el examen?">${["Puntúa poco", "Puntúa normal", "Puntúa mucho"].map((s, i) => `<option value="${i + 1}" ${(t.weight || 2) === i + 1 ? "selected" : ""}>${s}</option>`).join("")}</select>
        <button class="small" data-explain>🧠 Explícalo</button>
        <button class="small" data-del-topic>✕</button></div>`).join("")}
      <form class="row" data-add-topic style="margin-top:8px"><input name="t" placeholder="Nuevo tema" style="flex:1" required><button>Añadir tema</button></form>
    </div>`;
  }).join("") || `<p class="muted">Aún no hay exámenes.</p>`;
};
$("#examList").addEventListener("change", (ev) => {
  const card = ev.target.closest("[data-exam]"); if (!card || ev.target.closest("[data-add-topic]")) return; const ex = S.exams.find((e) => e.id === card.dataset.exam);
  if (ev.target.dataset.field) ex[ev.target.dataset.field] = ev.target.type === "number" ? +ev.target.value : ev.target.value;
  if (ev.target.hasAttribute("data-weight")) ex.topics.find((t) => t.id === ev.target.closest("[data-topic]").dataset.topic).weight = +ev.target.value;
  if (ev.target.hasAttribute("data-status")) ex.topics.find((t) => t.id === ev.target.closest("[data-topic]").dataset.topic).status = +ev.target.value;
  save(); renders.exams();
});
$("#examList").addEventListener("click", (ev) => {
  const card = ev.target.closest("[data-exam]"); if (!card) return; const ex = S.exams.find((e) => e.id === card.dataset.exam);
  const tool = ev.target.dataset.tool;
  if (tool === "plan") return survivalPlan(ex);
  if (tool === "grade") return gradeToday(ex);
  if (tool === "mock") return mockExam(ex);
  if (ev.target.hasAttribute("data-explain")) return explainTopic(ex, ex.topics.find((t) => t.id === ev.target.closest("[data-topic]").dataset.topic));
  if (ev.target.hasAttribute("data-del-exam") && confirm("¿Eliminar examen?")) S.exams = S.exams.filter((e) => e !== ex);
  else if (ev.target.hasAttribute("data-del-topic")) ex.topics = ex.topics.filter((t) => t.id !== ev.target.closest("[data-topic]").dataset.topic);
  else return;
  save(); renders.exams();
});
$("#examList").addEventListener("submit", (ev) => {
  ev.preventDefault(); const ex = S.exams.find((e) => e.id === ev.target.closest("[data-exam]").dataset.exam);
  ex.topics.push({ id: uid(), title: ev.target.t.value.trim(), status: 0 }); save(); renders.exams();
});

const examOptions = () => S.exams.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("");

// ---------- Carga de librerías bajo demanda ----------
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

// ---------- Temario por foto ----------
renders.ocr = () => { $("#ocrExam").innerHTML = examOptions() || `<option value="">(crea antes un examen)</option>`; };
function parseIndex(text) {
  return text.split(/\n+/).map((l) => l.replace(/[.\s·…_-]{3,}\s*\d+\s*$/, "").replace(/\s+\d{1,4}\s*$/, "").replace(/^[\s•·*-]+/, "").trim())
    .filter((l) => l.length > 3 && /[a-záéíóúñ]{3}/i.test(l) && !/^(índice|indice|contenidos?|sumario)$/i.test(l));
}
$("#ocrFile").onchange = async (ev) => {
  const file = ev.target.files[0]; if (!file) return;
  const img = $("#ocrPreview"); img.src = URL.createObjectURL(file); img.hidden = false;
  $("#ocrStatus").textContent = "Leyendo imagen…";
  try { const text = await ocrImage(file, (m) => ($("#ocrStatus").textContent = m)); $("#ocrTopics").value = parseIndex(text).join("\n"); $("#ocrStatus").textContent = "Listo. Revisa y edita los temas."; }
  catch (e) { $("#ocrStatus").textContent = "No se pudo leer la imagen: " + e.message; }
};
$("#ocrAdd").onclick = () => {
  const ex = S.exams.find((e) => e.id === $("#ocrExam").value); if (!ex) return toast("Crea primero un examen");
  const lines = $("#ocrTopics").value.split("\n").map((s) => s.trim()).filter(Boolean);
  lines.forEach((t) => ex.topics.push({ id: uid(), title: t, status: 0 })); save(); toast(`${lines.length} temas añadidos a ${ex.name}`);
};

// ---------- Motor local de IA (sin conexión) ----------
const STOP = new Set("a al algo algunas algunos ante antes como con contra cual cuando de del desde donde dos durante e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estaba estas este esto estos fue fueron ha han hasta hay la las le les lo los mas más me mi muy no nos o otra otro para pero por porque que qué se ser si sí sin sobre son su sus también tan te tiene tienen todo todos tu un una uno unos y ya the of and to in is".split(" "));
const sentences = (t) => t.replace(/\s+/g, " ").match(/[^.!?;]+[.!?;]?/g)?.map((s) => s.trim()).filter((s) => s.split(" ").length >= 4) || [];
const words = (s) => s.toLowerCase().match(/[a-záéíóúüñ0-9]+/g) || [];
function scoreSentences(text) {
  const sents = sentences(text); const freq = {};
  sents.forEach((s) => words(s).forEach((w) => { if (!STOP.has(w) && w.length > 2) freq[w] = (freq[w] || 0) + 1; }));
  const max = Math.max(1, ...Object.values(freq));
  return { sents: sents.map((s, i) => { const ws = words(s).filter((w) => !STOP.has(w)); return { s, i, score: ws.reduce((a, w) => a + (freq[w] || 0) / max, 0) / Math.sqrt(ws.length + 1) + (i === 0 ? 0.3 : 0) }; }), freq };
}
const local = {
  summary(text) {
    const { sents } = scoreSentences(text); const n = Math.max(3, Math.round(sents.length * 0.3));
    return [...sents].sort((a, b) => b.score - a.score).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
  },
  outline(text) {
    const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const isHead = (l) => l.length < 80 && (/^(#+|\d+(\.\d+)*[.)]?\s|[IVX]+\.\s|tema\s+\d+)/i.test(l) || /:$/.test(l) || (l === l.toUpperCase() && /[A-ZÁÉÍÓÚ]{3}/.test(l)));
    let out = []; let any = false;
    for (const l of lines) {
      if (isHead(l)) { any = true; out.push("## " + l.replace(/^#+\s*/, "").replace(/:$/, "")); }
      else { const top = scoreSentences(l).sents.sort((a, b) => b.score - a.score).slice(0, 2).sort((a, b) => a.i - b.i); top.forEach((x) => out.push("- " + x.s)); }
    }
    if (any) return out.join("\n");
    // Sin títulos: agrupa por párrafos
    return text.split(/\n\s*\n/).filter((p) => p.trim()).map((p) => {
      const { sents } = scoreSentences(p); if (!sents.length) return "";
      const head = sents[0].s.split(" ").slice(0, 8).join(" ").replace(/[,.:;]$/, "");
      return "## " + head + "\n" + [...sents].sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.i - b.i).map((x) => "- " + x.s).join("\n");
    }).join("\n");
  },
  flashcards(text) {
    const cards = []; const seen = new Set();
    const defRe = [/^(.{3,60}?)\s+(?:es|son|era|fue|se define como|se denomina|consiste en|significa)\s+(.{10,})$/i, /^(.{3,50}?)\s*[:—–]\s*(.{10,})$/];
    for (const line of text.split(/\n|(?<=\.)\s/)) {
      const l = line.trim().replace(/^[-*•\d.)\s]+/, "");
      for (const re of defRe) { const m = l.match(re); if (m && !seen.has(m[1].toLowerCase())) { seen.add(m[1].toLowerCase()); cards.push({ q: `¿Qué es/son ${m[1].replace(/^(el|la|los|las)\s/i, (x) => x.toLowerCase())}?`, a: m[2].replace(/\.$/, "") }); break; } }
    }
    // Completar con huecos (cloze) en las frases más importantes
    const { sents, freq } = scoreSentences(text);
    for (const x of [...sents].sort((a, b) => b.score - a.score)) {
      if (cards.length >= 20) break;
      const key = words(x.s).filter((w) => !STOP.has(w) && w.length > 4).sort((a, b) => (freq[b] || 0) - (freq[a] || 0))[0];
      if (!key || seen.has(key)) continue; seen.add(key);
      const re = new RegExp(`\\b${key}\\b`, "i"); const orig = x.s.match(re)?.[0] || key;
      cards.push({ q: "Completa: " + x.s.replace(re, "_____"), a: orig });
    }
    return cards.slice(0, 25);
  },
  quiz(text, cards) {
    cards = cards || local.flashcards(text); const answers = cards.map((c) => c.a);
    return cards.slice(0, 12).map((c, i) => {
      const distract = answers.filter((a, j) => j !== i && a !== c.a).sort(() => Math.random() - 0.5).slice(0, 3);
      while (distract.length < 3) distract.push(["Ninguna de las anteriores", "Todas las anteriores", "No se menciona en el texto"][distract.length]);
      const options = [c.a, ...distract].sort(() => Math.random() - 0.5);
      return { q: c.q, options, answer: options.indexOf(c.a) };
    });
  },
};

// ---------- IA con Claude (opcional, clave del usuario) ----------
let anthropicClient = null;
async function claudeGenerate(text) {
  if (!anthropicClient) {
    const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk");
    anthropicClient = new Anthropic({ apiKey: S.apiKey, dangerouslyAllowBrowser: true });
  }
  const schema = {
    type: "object", additionalProperties: false, required: ["summary", "outline", "flashcards", "quiz"],
    properties: {
      summary: { type: "string" },
      outline: { type: "string" },
      flashcards: { type: "array", items: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" } } } },
      quiz: { type: "array", items: { type: "object", additionalProperties: false, required: ["q", "options", "answer"], properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "integer" } } } },
    },
  };
  const msg = await anthropicClient.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    system: "Eres un profesor experto que prepara material de estudio en español para estudiantes (ESO, bachillerato, selectividad, FP, universidad u oposiciones). Usa solo la información de los apuntes.",
    messages: [{ role: "user", content: `A partir de estos apuntes genera:\n- summary: resumen claro de 150-300 palabras.\n- outline: esquema jerárquico en Markdown (## para apartados, - y "  -" para puntos).\n- flashcards: entre 10 y 25 tarjetas pregunta/respuesta breves.\n- quiz: entre 8 y 12 preguntas tipo test con 4 opciones; answer es el índice (0-3) de la correcta.\n\nAPUNTES:\n${text}` }],
  });
  if (msg.stop_reason === "refusal") throw new Error("La IA rechazó la petición");
  const block = msg.content.find((b) => b.type === "text");
  return JSON.parse(block.text);
}

// ---------- Apuntes ----------
let lastGen = null;
const md = (s) => esc(s).split("\n").map((l) => /^#+\s/.test(l) ? `<h3>${l.replace(/^#+\s/, "")}</h3>` : /^\s*[-*]\s/.test(l) ? `<div style="margin-left:${(l.match(/^\s*/)[0].length / 2) * 16 + 8}px">• ${l.replace(/^\s*[-*]\s/, "")}</div>` : l ? `<p>${l}</p>` : "").join("");

renders.notes = () => {
  const nv = $("#noteExam").value; $("#noteExam").innerHTML = `<option value="">(sin asignatura)</option>` + examOptions(); $("#noteExam").value = nv;
  $("#genMode").textContent = S.apiKey ? "Modo: IA avanzada (Claude)" : "Modo: motor local sin conexión";
  $("#savedNotes").innerHTML = S.notes.map((n) => `<div class="card row"><b style="flex:1">${esc(n.title)}</b><button class="small" data-open-note="${n.id}">Abrir</button><button class="small danger" data-del-note="${n.id}">✕</button></div>`).join("") || `<p class="muted">Ninguno todavía.</p>`;
};
$("#savedNotes").onclick = (ev) => {
  const o = ev.target.dataset.openNote, d = ev.target.dataset.delNote;
  if (o) { const n = S.notes.find((x) => x.id === o); $("#noteTitle").value = n.title; $("#noteText").value = n.text; $("#noteExam").value = n.examId || ""; lastGen = n.gen || null; renderGen(); }
  if (d) { S.notes = S.notes.filter((x) => x.id !== d); save(); renders.notes(); }
};
$("#noteFile").onchange = async (ev) => {
  const file = ev.target.files[0]; if (!file) return; $("#genMode").textContent = "Leyendo archivo…";
  try {
    let text;
    if (file.type === "application/pdf") text = await pdfText(file);
    else if (file.type.startsWith("image/")) text = await ocrImage(file, (m) => ($("#genMode").textContent = m));
    else text = await file.text();
    $("#noteText").value = text; if (!$("#noteTitle").value) $("#noteTitle").value = file.name.replace(/\.[^.]+$/, "");
  } catch (e) { toast("Error leyendo archivo: " + e.message); }
  renders.notes();
};
$$("[data-gen]").forEach((b) => (b.onclick = () => generate(b.dataset.gen)));

async function generate(kind) {
  const text = $("#noteText").value.trim(); if (text.length < 40) return toast("Pega unos apuntes más largos");
  const title = $("#noteTitle").value.trim() || "Apuntes " + fmtDate(today());
  $("#genOut").innerHTML = `<div class="card">Generando…</div>`;
  let all;
  if (S.apiKey) {
    try { all = await claudeGenerate(text); }
    catch (e) { toast("IA avanzada no disponible, uso el motor local: " + e.message); }
  }
  if (!all) { const fc = local.flashcards(text); all = { summary: local.summary(text), outline: local.outline(text), flashcards: fc, quiz: local.quiz(text, fc) }; }
  const keep = kind === "all" ? ["summary", "outline", "flashcards", "quiz"] : [kind];
  lastGen = { title, ...Object.fromEntries(keep.map((k) => [k, all[k]])) };
  let note = S.notes.find((n) => n.title === title);
  if (!note) { note = { id: uid(), title, text, gen: {} }; S.notes.push(note); }
  note.examId = $("#noteExam").value || null; lastGen.examId = note.examId;
  note.text = text; note.gen = { ...note.gen, ...lastGen }; save(); renderGen(); renders.notes();
}
function renderGen() {
  if (!lastGen) return ($("#genOut").innerHTML = "");
  const g = lastGen; let h = "";
  if (g.summary) h += `<div class="card"><h2>📝 Resumen</h2><div class="out">${esc(g.summary)}</div></div>`;
  if (g.outline) h += `<div class="card"><h2>🗂️ Esquema</h2>${md(g.outline)}</div>`;
  if (g.flashcards?.length) h += `<div class="card"><h2>🃏 ${g.flashcards.length} flashcards</h2>${g.flashcards.slice(0, 5).map((c) => `<p><b>${esc(c.q)}</b><br>${esc(c.a)}</p>`).join("")}<button class="primary" id="toDeck">Guardar como mazo</button></div>`;
  if (g.quiz?.length) h += `<div class="card"><h2>❓ Test de ${g.quiz.length} preguntas</h2><button class="primary" id="toQuiz">Guardar y hacer el test</button></div>`;
  $("#genOut").innerHTML = h;
  $("#toDeck") && ($("#toDeck").onclick = () => { S.decks.push({ id: uid(), name: g.title, examId: g.examId || null, cards: g.flashcards.map((c) => ({ id: uid(), q: c.q, a: c.a, ease: 2.5, interval: 0, reps: 0, due: today() })) }); save(); toast("Mazo creado"); });
  $("#toQuiz") && ($("#toQuiz").onclick = () => { const q = { id: uid(), name: g.title, examId: g.examId || null, questions: g.quiz }; S.quizzes.push(q); save(); show("quiz"); $("#quizSel").value = q.id; startQuiz(); });
}

// ---------- Flashcards (repaso espaciado SM-2) ----------
let curDeck = null, queue = [];
renders.flash = () => {
  $("#deckSel").innerHTML = S.decks.map((d) => `<option value="${d.id}">${esc(d.name)} (${d.cards.length})</option>`).join("") || `<option value="">Sin mazos</option>`;
  if (curDeck && S.decks.some((d) => d.id === curDeck)) $("#deckSel").value = curDeck;
  loadDeck();
};
$("#deckSel").onchange = loadDeck;
$("#deckNew").onclick = () => { const n = prompt("Nombre del mazo"); if (!n) return; const d = { id: uid(), name: n, cards: [] }; S.decks.push(d); curDeck = d.id; save(); renders.flash(); };
function deck() { return S.decks.find((d) => d.id === $("#deckSel").value); }
function loadDeck() {
  const d = deck(); curDeck = d?.id;
  if (!d) { $("#flashArea").innerHTML = `<p class="muted">Crea un mazo o genéralo desde tus apuntes.</p>`; $("#cardList").innerHTML = ""; return; }
  queue = d.cards.filter((c) => (c.due || today()) <= today());
  $("#deckInfo").textContent = `${queue.length} para hoy · ${d.cards.length} en total`;
  $("#cardList").innerHTML = d.cards.map((c) => `<div class="topic"><span><b>${esc(c.q)}</b> — ${esc(c.a)}</span><span class="muted">próx. ${c.due ? fmtDate(c.due) : "hoy"}</span><button class="small" data-del-card="${c.id}">✕</button></div>`).join("");
  nextCard();
}
function nextCard() {
  const c = queue[0];
  if (!c) return ($("#flashArea").innerHTML = `<div class="card center"><h2>✅ No hay más tarjetas para hoy</h2><button id="studyAll">Repasar todas igualmente</button></div>`, $("#studyAll").onclick = () => { queue = [...deck().cards].sort(() => Math.random() - 0.5); nextCard(); });
  $("#flashArea").innerHTML = `<div class="flashcard" id="fc"><div class="inner"><div class="face">${esc(c.q)}</div><div class="face back">${esc(c.a)}</div></div></div>
    <div class="row center">${[["Otra vez", 0], ["Difícil", 3], ["Bien", 4], ["Fácil", 5]].map(([l, g]) => `<button data-grade="${g}">${l}</button>`).join("")}</div><p class="muted center">Toca la tarjeta para girarla · quedan ${queue.length}</p>`;
  $("#fc").onclick = () => $("#fc").classList.toggle("flip");
  $$("[data-grade]").forEach((b) => (b.onclick = () => grade(c, +b.dataset.grade)));
}
function grade(c, q) {
  if (q < 3) { c.reps = 0; c.interval = 0; queue.push(queue.shift()); }
  else { c.reps++; c.interval = c.reps === 1 ? 1 : c.reps === 2 ? 3 : Math.round(c.interval * c.ease); c.ease = Math.max(1.3, c.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)); c.due = addDays(today(), c.interval); queue.shift(); }
  if (q < 3) c.due = today();
  save(); $("#deckInfo").textContent = `${queue.length} para hoy · ${deck().cards.length} en total`; nextCard();
}
$("#cardForm").onsubmit = (ev) => { ev.preventDefault(); const d = deck(); if (!d) return toast("Crea un mazo"); d.cards.push({ id: uid(), q: ev.target.q.value, a: ev.target.a.value, ease: 2.5, interval: 0, reps: 0, due: today() }); ev.target.reset(); save(); loadDeck(); };
$("#cardList").onclick = (ev) => { const id = ev.target.dataset.delCard; if (!id) return; const d = deck(); d.cards = d.cards.filter((c) => c.id !== id); save(); loadDeck(); };

// ---------- Tests ----------
renders.quiz = () => {
  $("#quizSel").innerHTML = S.quizzes.map((q) => `<option value="${q.id}">${esc(q.name)} (${q.questions.length})</option>`).join("") || `<option value="">Genera un test desde Apuntes IA</option>`;
  $("#quizHist").innerHTML = `<table>${S.quizHist.slice(-15).reverse().map((h) => `<tr><td>${fmtDate(h.date)}</td><td>${esc(h.mock ? "Examen de prueba · " + (S.exams.find((e) => e.id === h.examId)?.name || "") : S.quizzes.find((q) => q.id === h.quizId)?.name || "—")}</td><td>${h.score}/${h.total}</td></tr>`).join("")}</table>` || "";
};
$("#quizStart").onclick = startQuiz;
function startQuiz() {
  const qz = S.quizzes.find((q) => q.id === $("#quizSel").value); if (!qz) return;
  let i = 0, score = 0; const qs = [...qz.questions].sort(() => Math.random() - 0.5);
  const step = () => {
    if (i >= qs.length) { S.quizHist.push({ quizId: qz.id, score, total: qs.length, date: today() }); save(); $("#quizArea").innerHTML = `<div class="card center"><h2>Resultado: ${score}/${qs.length} (${Math.round((score / qs.length) * 100)}%)</h2><button class="primary" id="again">Repetir</button></div>`; $("#again").onclick = startQuiz; renders.quiz(); return; }
    const q = qs[i];
    $("#quizArea").innerHTML = `<div class="card"><p class="muted">Pregunta ${i + 1} de ${qs.length} · aciertos ${score}</p><h2>${esc(q.q)}</h2>${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join("")}</div>`;
    $$(".opt").forEach((b) => (b.onclick = () => {
      const k = +b.dataset.k; if (k === q.answer) score++;
      $$(".opt").forEach((x) => { x.disabled = true; if (+x.dataset.k === q.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); });
      setTimeout(() => { i++; step(); }, 1100);
    }));
  };
  step();
}

// ---------- Pomodoro ----------
let tLen = 25 * 60, tLeft = tLen, tInt = null, tStart = null;
const drawClock = () => { $("#clock").textContent = `${String(Math.floor(tLeft / 60)).padStart(2, "0")}:${String(tLeft % 60).padStart(2, "0")}`; document.title = tInt ? `${$("#clock").textContent} · Apuntia` : "Apuntia · Planificador de estudio con IA"; };
function fillTopicSel() { const ex = S.exams.find((e) => e.id === $("#timerExam").value); $("#timerTopic").innerHTML = `<option value="">(sin tema)</option>` + (ex?.topics || []).map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join(""); }
renders.timer = () => { const v = $("#timerExam").value; $("#timerExam").innerHTML = `<option value="">(general)</option>` + examOptions(); $("#timerExam").value = v; fillTopicSel(); drawClock(); };
$("#timerExam").onchange = fillTopicSel;
$$(".tbtn").forEach((b) => (b.onclick = () => { if (tInt) return; tLen = tLeft = +b.dataset.min * 60; drawClock(); }));
function startTimer() {
  if (tInt) return; tStart = Date.now(); const end = Date.now() + tLeft * 1000;
  tInt = setInterval(() => { tLeft = Math.max(0, Math.round((end - Date.now()) / 1000)); drawClock(); if (!tLeft) { stopTimer(true); try { new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=").play(); } catch {} alert("¡Tiempo! Tómate un descanso."); } }, 500);
}
function stopTimer(finished) {
  if (!tInt) return; clearInterval(tInt); tInt = null;
  const min = Math.round((Date.now() - tStart) / 60000);
  if (min >= 1 && tLen > 5 * 60) logStudy(min, $("#timerExam").value, $("#timerTopic").value);
  tLeft = tLen; drawClock(); if (!finished) toast(min >= 1 ? `${min} min guardados` : "Sesión demasiado corta");
}
function logStudy(min, examId, topicId) {
  S.logs.push({ date: today(), min, examId: examId || null, topicId: topicId || null });
  const ex = S.exams.find((e) => e.id === examId); const t = ex?.topics.find((x) => x.id === topicId);
  if (t) { t.spent = (t.spent || 0) + min; if (t.status === 0 && t.spent >= ex.perTopic) { t.status = 1; toast(`"${t.title}" marcado como estudiado`); } else if (t.status === 1 && t.spent >= ex.perTopic * 1.3) t.status = 2; }
  save();
}
$("#timerGo").onclick = startTimer;
$("#timerStop").onclick = () => stopTimer(false);
$("#manualLog").onsubmit = (ev) => { ev.preventDefault(); logStudy(+ev.target.min.value, $("#timerExam").value, $("#timerTopic").value); ev.target.reset(); toast("Estudio registrado"); };

// ---------- Ajustes ----------
renders.settings = () => { $("#apiKey").value = S.apiKey ? "••••••••" + S.apiKey.slice(-4) : ""; };
$("#saveKey").onclick = () => { const v = $("#apiKey").value.trim(); if (v && !v.startsWith("••")) { S.apiKey = v; anthropicClient = null; save(); toast("Clave guardada en este navegador"); } };
$("#clearKey").onclick = () => { S.apiKey = ""; anthropicClient = null; save(); renders.settings(); toast("Clave borrada"); };
$("#exportBtn").onclick = () => { const { apiKey, ...data } = S; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = `apuntia-${today()}.json`; a.click(); };
$("#importFile").onchange = async (ev) => { try { const d = JSON.parse(await ev.target.files[0].text()); S = { ...blank, ...d, apiKey: S.apiKey }; save(); toast("Datos importados"); show("dashboard"); } catch { toast("Archivo no válido"); } };
$("#resetBtn").onclick = () => { if (confirm("¿Borrar todos los datos?")) { S = { ...blank }; save(); show("dashboard"); } };

// ---------- Modal ----------
const modal = (html) => { $("#modalBody").innerHTML = html; $("#modal").hidden = false; };
const closeModal = () => { $("#modal").hidden = true; $("#modalBody").innerHTML = ""; };
$("#modalClose").onclick = closeModal;
$("#modal").onclick = (ev) => { if (ev.target.id === "modal") closeModal(); };

// ---------- Llamada genérica a Claude con salida JSON ----------
async function claudeJSON(system, user, schema) {
  if (!anthropicClient) {
    const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk");
    anthropicClient = new Anthropic({ apiKey: S.apiKey, dangerouslyAllowBrowser: true });
  }
  const msg = await anthropicClient.beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    system, messages: [{ role: "user", content: user }],
  });
  if (msg.stop_reason === "refusal") throw new Error("La IA rechazó la petición");
  return JSON.parse(msg.content.find((b) => b.type === "text").text);
}

// ---------- Dominio y nota estimada ----------
const topicMastery = (t) => t.mastery ?? [0, 0.55, 0.9][t.status];
function predictGrade(ex) {
  const tw = ex.topics.reduce((s, t) => s + (t.weight || 2), 0) || 1;
  let base = ex.topics.reduce((s, t) => s + (t.weight || 2) * topicMastery(t), 0) / tw * 10;
  const mock = S.quizHist.filter((h) => h.mock && h.examId === ex.id && h.date > addDays(today(), -7)).pop();
  const grade = mock ? 0.6 * base + 0.4 * (mock.score / mock.total) * 10 : base;
  const gains = ex.topics.map((t) => ({ t, gain: ((t.weight || 2) * (0.95 - topicMastery(t))) / tw * 10 }))
    .filter((g) => g.gain > 0.05).sort((a, b) => b.gain - a.gain);
  return { grade: Math.max(0, Math.min(10, grade)), gains, mock };
}

function gradeToday(ex) {
  if (!ex.topics.length) return toast("Añade temas a este examen primero");
  const { grade, gains, mock } = predictGrade(ex);
  const top = gains.slice(0, 3); const plus = top.reduce((s, g) => s + g.gain, 0);
  modal(`<h2>${esc(ex.name)} · ¿Qué nota sacarías HOY?</h2>
    <div class="hero"><span class="muted">SI EL EXAMEN FUERA HOY</span><div class="bignote">${grade.toFixed(1)}</div>
    <span class="muted">sobre 10 · ${ex.topics.filter((t) => topicMastery(t) >= 0.5).length} de ${ex.topics.length} temas bien · ${grade >= 5 ? "Aprobarías" : "Suspenderías"}${mock ? ` · incluye tu examen de prueba (${mock.score}/${mock.total})` : ""}</span></div>
    ${top.length ? `<p><b>Repasa ${top.length === 1 ? "este apartado" : `estos ${top.length} apartados`} y puedes subir hasta +${plus.toFixed(1)} puntos</b></p>
    <div class="cols">${top.map((g) => `<div class="col y"><h3>${esc(g.t.title)} · +${g.gain.toFixed(1)}</h3>
      <div>Dominio actual ${Math.round(topicMastery(g.t) * 100)}% · ${["puntúa poco", "puntúa normal", "puntúa mucho"][(g.t.weight || 2) - 1]}</div>
      <button class="small" data-mexplain="${g.t.id}" style="margin-top:8px">🧠 Explícalo ahora</button></div>`).join("")}</div>` : "<p>¡Lo tienes todo dominado! 🎉</p>"}
    <div class="tools" style="margin-top:14px"><button class="primary" id="mGoMock">📝 Hacer examen de prueba</button></div>`);
  $$("[data-mexplain]").forEach((b) => (b.onclick = () => explainTopic(ex, ex.topics.find((t) => t.id === b.dataset.mexplain))));
  $("#mGoMock").onclick = () => mockExam(ex);
}

// ---------- Examen de prueba ----------
function examQuestions(ex) {
  let qs = S.quizzes.filter((q) => q.examId === ex.id).flatMap((q) => q.questions);
  S.decks.filter((d) => d.examId === ex.id).forEach((d) => (qs = qs.concat(local.quiz("", d.cards.map((c) => ({ q: c.q, a: c.a }))))));
  if (qs.length < 5) S.notes.filter((n) => n.examId === ex.id).forEach((n) => (qs = qs.concat(n.gen?.quiz || local.quiz(n.text))));
  const seen = new Set(); return qs.filter((q) => !seen.has(q.q) && seen.add(q.q));
}
function mockExam(ex) {
  const pool = examQuestions(ex).sort(() => Math.random() - 0.5).slice(0, 10);
  if (!pool.length) return modal(`<h2>Examen de prueba</h2><p>Aún no hay material de <b>${esc(ex.name)}</b>. Ve a <b>Apuntes IA</b>, elige la asignatura “${esc(ex.name)}” y genera un test o unas flashcards.</p><button class="primary" data-go="notes" onclick="document.getElementById('modal').hidden=true">Ir a Apuntes IA</button>`);
  let i = 0, score = 0; const fails = [];
  const step = () => {
    if (i >= pool.length) {
      S.quizHist.push({ quizId: "mock:" + ex.id, examId: ex.id, mock: true, score, total: pool.length, date: today() }); save();
      const nota = (score / pool.length) * 10;
      modal(`<h2>Examen de prueba · ${esc(ex.name)}</h2><div class="hero"><div class="bignote">${nota.toFixed(1)}</div><span class="muted">${score}/${pool.length} correctas</span></div>
        ${fails.length ? `<h3>Repasa estas preguntas</h3>${fails.map((q) => `<p><b>${esc(q.q)}</b><br>✅ ${esc(q.options[q.answer])}</p>`).join("")}` : "<p>¡Perfecto! 🎉</p>"}
        <div class="tools"><button class="primary" id="mAgain">Repetir</button><button id="mGrade">Ver nota estimada</button></div>`);
      $("#mAgain").onclick = () => mockExam(ex); $("#mGrade").onclick = () => gradeToday(ex);
      renders.dashboard(); return;
    }
    const q = pool[i];
    modal(`<p class="muted">Examen de prueba · ${esc(ex.name)} · pregunta ${i + 1}/${pool.length}</p><h2>${esc(q.q)}</h2>${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join("")}`);
    $$("#modal .opt").forEach((b) => (b.onclick = () => {
      const k = +b.dataset.k; if (k === q.answer) score++; else fails.push(q);
      $$("#modal .opt").forEach((x) => { x.disabled = true; if (+x.dataset.k === q.answer) x.classList.add("right"); else if (x === b) x.classList.add("wrong"); });
      setTimeout(() => { i++; step(); }, 1000);
    }));
  };
  step();
}

// ---------- Explícalo de memoria (Profe Exigente) ----------
const stem = (w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 5);
function localCorrect(ref, answer) {
  const { sents, freq } = scoreSentences(ref);
  const key = [...sents].sort((a, b) => b.score - a.score).slice(0, Math.min(8, sents.length));
  const userStems = new Set(words(answer).filter((w) => !STOP.has(w) && w.length > 3).map(stem));
  const refStems = new Set(words(ref).map(stem));
  const good = [], missing = [];
  let total = 0;
  for (const k of key) {
    const kw = [...new Set(words(k.s).filter((w) => !STOP.has(w) && w.length > 3))].sort((a, b) => (freq[b] || 0) - (freq[a] || 0)).slice(0, 4);
    if (!kw.length) continue;
    const cov = kw.filter((w) => userStems.has(stem(w))).length / kw.length; total += cov;
    (cov >= 0.5 ? good : missing).push(k.s);
  }
  const confused = sentences(answer).filter((s) => {
    const ws = words(s).filter((w) => !STOP.has(w) && w.length > 3); if (ws.length < 3) return false;
    const nums = (s.match(/\d+/g) || []).filter((n) => !ref.includes(n));
    return nums.length > 0 || ws.filter((w) => !refStems.has(stem(w))).length / ws.length > 0.6;
  });
  const score = Math.max(0, Math.round((total / Math.max(1, key.length)) * 100 - confused.length * 5));
  return { score, good, missing, confused, feedback: score >= 80 ? "Muy bien, lo tienes." : score >= 50 ? "Vas bien, pero te dejas cosas importantes." : "Aún no lo dominas. Vuelve a leerlo y repite." };
}
function explainTopic(ex, t) {
  const notes = S.notes.filter((n) => n.examId === ex.id);
  modal(`<h2>🧠 Explícaselo al Profe Exigente</h2>
    <p class="muted">Tema: <b>${esc(t.title)}</b>. Escribe (o dicta con el micrófono del teclado) todo lo que recuerdes, sin mirar. El profe lo comparará con tus apuntes.</p>
    <div class="row"><select id="exRef"><option value="">Apuntes de referencia: pegar abajo</option>${notes.map((n) => `<option value="${n.id}">${esc(n.title)}</option>`).join("")}</select></div>
    <textarea id="exRefText" rows="4" placeholder="Pega aquí el texto del tema (si no has elegido apuntes guardados)"></textarea>
    <textarea id="exAnswer" rows="8" placeholder="Explica el tema con tus palabras…"></textarea>
    <button class="primary" id="exGo">Corregir</button> <span class="muted">${S.apiKey ? "Corrige: IA avanzada" : "Corrige: motor local"}</span>
    <div id="exOut"></div>`);
  if (notes.length) $("#exRef").value = notes[0].id;
  $("#exGo").onclick = async () => {
    const n = S.notes.find((x) => x.id === $("#exRef").value);
    const ref = (n?.text || $("#exRefText").value).trim(); const answer = $("#exAnswer").value.trim();
    if (answer.length < 20) return toast("Escribe una explicación más larga");
    if (ref.length < 40 && !S.apiKey) return toast("Elige o pega los apuntes del tema para poder corregirte");
    $("#exOut").innerHTML = "<p>Corrigiendo…</p>";
    let r = null;
    if (S.apiKey) {
      try {
        r = await claudeJSON(
          "Eres el 'Profe Exigente': un profesor muy estricto pero justo que corrige en español la explicación de memoria de un estudiante. Sé directo, concreto y breve.",
          `Tema: ${t.title}\n\nAPUNTES DE REFERENCIA:\n${ref || "(no hay; usa tu conocimiento del tema)"}\n\nEXPLICACIÓN DEL ESTUDIANTE:\n${answer}\n\nDevuelve score (0-100, cuánto domina el tema), good (ideas bien explicadas), missing (ideas importantes que se ha dejado), confused (errores o conceptos confundidos, explicando la versión correcta) y feedback (una frase).`,
          { type: "object", additionalProperties: false, required: ["score", "good", "missing", "confused", "feedback"], properties: { score: { type: "integer" }, good: { type: "array", items: { type: "string" } }, missing: { type: "array", items: { type: "string" } }, confused: { type: "array", items: { type: "string" } }, feedback: { type: "string" } } });
      } catch (e) { toast("IA avanzada no disponible, corrijo en local: " + e.message); }
    }
    if (!r) r = localCorrect(ref, answer);
    t.mastery = Math.max(0, Math.min(1, r.score / 100));
    t.status = r.score >= 80 ? 2 : r.score >= 50 ? Math.max(t.status, 1) : t.status;
    (t.explains ||= []).push({ date: today(), score: r.score }); save();
    const li = (a) => a.length ? a.map((x) => `<div>• ${esc(x)}</div>`).join("") : `<div class="muted">—</div>`;
    $("#exOut").innerHTML = `<div class="hero"><span class="muted">PROFE EXIGENTE</span><div class="bignote">${r.score}%</div><div>${esc(r.feedback)}</div></div>
      <div class="cols"><div class="col g"><h3>✅ Bien explicado</h3>${li(r.good)}</div><div class="col y"><h3>⚠️ Te has dejado</h3>${li(r.missing)}</div><div class="col r"><h3>❌ Has confundido</h3>${li(r.confused)}</div></div>
      <div class="tools"><button id="exNext" class="primary">Hecho</button></div>`;
    $("#exNext").onclick = () => { closeModal(); renders.exams(); renders.dashboard(); };
  };
}

// ---------- Plan en 1 minuto (supervivencia hora a hora) ----------
function survivalPlan(ex) {
  modal(`<h2>⚡ Plan en 1 minuto · ${esc(ex.name)}</h2>
    <p class="muted">Te organizo hora a hora hasta el examen: lo que más puntúa primero, descansos, examen de prueba y a dormir.</p>
    <div class="row">
      <label>Hora del examen <input type="time" id="spExam" value="09:00"></label>
      <label>Me acuesto <input type="time" id="spBed" value="23:30"></label>
      <label>Me levanto <input type="time" id="spWake" value="07:30"></label>
      <button class="primary" id="spGo">Generar plan</button>
    </div><div id="spOut"></div>`);
  $("#spGo").onclick = () => {
    const at = (date, hm) => { const [h, m] = hm.split(":").map(Number); const d = new Date(date + "T00:00:00"); d.setHours(h, m, 0, 0); return d; };
    const examT = at(ex.date, $("#spExam").value); const bed = $("#spBed").value, wake = $("#spWake").value;
    let cur = new Date(); cur.setMinutes(Math.ceil(cur.getMinutes() / 15) * 15, 0, 0);
    if (cur >= examT) return ($("#spOut").innerHTML = "<p>El examen ya ha empezado. ¡Suerte!</p>");
    const dayStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const DAY = 86400000;
    const sleepWindow = (d) => { // ventana de sueño actual o la siguiente
      const B = at(dayStr(d), bed), W = at(dayStr(d), wake);
      if (B > W) return d < W ? [new Date(B - DAY), W] : [B, new Date(W.getTime() + DAY)];
      return d < W ? [B, W] : [new Date(B.getTime() + DAY), new Date(W.getTime() + DAY)];
    };
    // Tareas por prioridad: más puntuación y menos dominio primero
    const tasks = ex.topics.filter((t) => topicMastery(t) < 0.9)
      .map((t) => ({ t, prio: (t.weight || 2) * (1 - topicMastery(t)), need: Math.max(20, Math.round(ex.perTopic * (1 - topicMastery(t)))) }))
      .sort((a, b) => b.prio - a.prio);
    const rows = []; const fmt = (d) => d.toLocaleString("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" });
    const push = (a, b, kind, txt) => rows.push(`<tr><td>${fmt(a)}–${b.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</td><td><span class="blk ${kind}">${{ study: "Estudiar", break: "Descanso", sleep: "Dormir", test: "Examen de prueba" }[kind]}</span>${esc(txt)}</td></tr>`);
    const reserveEnd = new Date(examT.getTime() - 30 * 60000); // últimos 30 min: repaso flash + ir al examen
    let mockDone = false, sinceBreak = 0, ti = 0;
    let guard = 0;
    while (cur < reserveEnd && guard++ < 500) {
      const [s, w] = sleepWindow(cur);
      if (cur >= s && cur < w) { const end = w < examT ? w : reserveEnd; push(cur, end, "sleep", " Dormir también es estudiar: consolidas la memoria."); cur = end; sinceBreak = 0; continue; }
      const limit = Math.min(s > cur ? s : Infinity, reserveEnd);
      const room = Math.round((limit - cur) / 60000);
      if (room < 10) { cur = new Date(limit); continue; }
      if (!mockDone && (ti >= tasks.length || (s > cur && room <= 60 && (examT - s) < 86400000 * 1.1))) {
        const len = Math.min(40, room); const e2 = new Date(cur.getTime() + len * 60000); push(cur, e2, "test", " Examen de prueba (botón 📝) y repasa los fallos."); cur = e2; mockDone = true; continue;
      }
      if (sinceBreak >= 40) { const e2 = new Date(cur.getTime() + 10 * 60000); push(cur, e2, "break", " Levántate, agua, nada de móvil."); cur = e2; sinceBreak = 0; continue; }
      if (ti < tasks.length) {
        const task = tasks[ti]; const len = Math.min(task.need, 50 - sinceBreak, room);
        const e2 = new Date(cur.getTime() + len * 60000);
        push(cur, e2, "study", ` ${task.t.title} · ${["puntúa poco", "puntúa normal", "puntúa mucho"][(task.t.weight || 2) - 1]}${len >= task.need ? " → al acabar, 🧠 Explícalo" : ""}`);
        task.need -= len; if (task.need <= 0) ti++; sinceBreak += len; cur = e2; continue;
      }
      // Todo cubierto: repaso con flashcards
      const len = Math.min(45, room); const e2 = new Date(cur.getTime() + len * 60000); push(cur, e2, "study", " Repaso con flashcards de lo más flojo"); sinceBreak += len; cur = e2;
    }
    push(reserveEnd, examT, "study", " Repaso rápido de esquemas y ¡al examen!");
    const left = tasks.slice(ti).map((x) => x.t.title);
    $("#spOut").innerHTML = `<table class="sched">${rows.join("")}</table>` + (left.length ? `<p class="pill warn">No da tiempo a todo. Si vas justo, sáltate: ${left.map(esc).join(", ")}</p>` : `<p class="pill ok">Da tiempo a todo el temario pendiente.</p>`);
  };
}

// ---------- Progreso ----------
renders.progress = () => {
  const perDay = {}; S.logs.forEach((l) => (perDay[l.date] = (perDay[l.date] || 0) + l.min));
  const d = today(); const dow = (new Date(d + "T12:00:00").getDay() + 6) % 7; const start = addDays(d, -(7 * 21 + dow));
  let cells = ""; for (let x = start; x <= d; x = addDays(x, 1)) { const m = perDay[x] || 0; const l = m === 0 ? "" : m < 30 ? "l1" : m < 60 ? "l2" : m < 120 ? "l3" : "l4"; cells += `<i class="${l}" title="${x}: ${m} min"></i>`; }
  $("#heatmap").innerHTML = `<div class="heat">${cells}</div>`;
  const days = Object.keys(perDay).length; const total = Object.values(perDay).reduce((a, b) => a + b, 0);
  $("#heatInfo").textContent = `${days} días estudiando · ${(total / 60).toFixed(1)} h en total`;
  const by = {}; S.logs.forEach((l) => (by[l.examId || ""] = (by[l.examId || ""] || 0) + l.min)); const max = Math.max(1, ...Object.values(by));
  $("#perSubject").innerHTML = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([id, m]) => `<div>${esc(S.exams.find((e) => e.id === id)?.name || "General")} · ${(m / 60).toFixed(1)} h<div class="bar"><i style="width:${(m / max) * 100}%"></i></div></div>`).join("") || `<p class="muted">Usa el Pomodoro para registrar tu estudio.</p>`;
};

show("dashboard");
