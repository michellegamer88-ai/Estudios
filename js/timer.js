// Temporizador libre: estudio del tiempo que quieras + descanso configurable.
// Guarda la hora de fin, así sigue contando aunque cierres la web o apagues la pantalla.
import { $, $$, S, save, subj, esc, toast, fmtTime, fmtMin, logStudy } from "./core.js";
import { ringAlarm, stopAlarm, downloadICS, downloadAlarms, askNotifications, notify, toggleWake, wakeOn } from "./pomodoro.js";

const STUDY_PRESETS = [15, 25, 30, 45, 60, 90, 120];
const BREAK_PRESETS = [5, 10, 15, 20, 30];
let tick = null;

const prefs = () => { const p = (S.ctPrefs ||= { study: 45, brk: 5, subjectId: null, autoBreak: true }); p.topicIds ||= []; p.section ??= ""; p.phoneAlarm ??= true; return p; };
// Reparte los minutos entre los temas elegidos y guarda la sección
function saveStudy(t, minutes) {
  if (minutes < 1) return;
  const ids = (t.topicIds || []).filter((id) => subj(t.subjectId)?.topics.some((x) => x.id === id));
  if (!ids.length) return logStudy(minutes, t.subjectId, null, null, t.section);
  const each = Math.floor(minutes / ids.length); let rest = minutes - each * ids.length;
  ids.forEach((id) => { const m = each + (rest-- > 0 ? 1 : 0); if (m >= 1) logStudy(m, t.subjectId, id, null, t.section); });
}
const whatLabel = (t) => { const s = subj(t.subjectId); if (!s) return t.section ? esc(t.section) : ""; const ts = (t.topicIds || []).map((id) => s.topics.find((x) => x.id === id)?.title).filter(Boolean); return [esc(s.name), ts.map(esc).join(", "), t.section ? esc(t.section) : ""].filter(Boolean).join(" · "); };
const LABEL = { study: "📚 Estudio", brk: "☕ Descanso" };

function remainingMs() {
  const t = S.ctimer; if (!t) return prefs().study * 60000;
  if (t.endAt) return Math.max(0, t.endAt - Date.now());
  return t.remainingMs ?? t.lenMs;
}
const fmtClock = (ms) => {
  const s = Math.ceil(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
};

export function start(mode, minutes, auto = false) {
  stopAlarm();
  const min = Math.max(1, Math.min(600, Math.round(minutes)));
  if (mode === "study") prefs().study = min; else prefs().brk = min;
  S.ctimer = { mode, lenMs: min * 60000, endAt: Date.now() + min * 60000, startedAt: Date.now(), studiedMs: 0, ...(mode === "study" ? { subjectId: prefs().subjectId, topicIds: [...prefs().topicIds], section: prefs().section.trim() } : {}) };
  save(); askNotifications(); run(); render();
  if (prefs().phoneAlarm && !auto) phoneAlarms();
}
// Alarma(s) en el calendario del móvil: fin del estudio y, si el descanso empieza solo, fin del descanso
function phoneAlarms() {
  const t = S.ctimer; if (!t?.endAt) return; const p = prefs();
  const list = [{ at: t.endAt, title: t.mode === "study" ? "Fin del estudio: toca descansar (Apuntia)" : "Fin del descanso: a estudiar (Apuntia)" }];
  if (t.mode === "study" && p.autoBreak) list.push({ at: t.endAt + p.brk * 60000, title: "Fin del descanso: a estudiar (Apuntia)" });
  downloadAlarms(list); toast("📲 Abre el archivo descargado y añádelo a tu calendario: sonará aunque apagues la pantalla");
}
function pause() {
  const t = S.ctimer; if (!t) return;
  if (t.endAt) { t.remainingMs = remainingMs(); if (t.mode === "study") t.studiedMs += Date.now() - t.startedAt; t.endAt = null; stopTick(); }
  else { t.endAt = Date.now() + t.remainingMs; t.startedAt = Date.now(); run(); }
  save(); render();
}
function studiedMinutes(t) { return Math.round((t.studiedMs + (t.endAt ? Math.min(Date.now(), t.endAt) - t.startedAt : 0)) / 60000); }
function reset(keep = true) {
  const t = S.ctimer; if (!t) return;
  if (keep && t.mode === "study") { const m = studiedMinutes(t); if (m >= 1) { saveStudy(t, m); toast(`${fmtMin(m)} de estudio guardados`); } }
  S.ctimer = null; save(); stopTick(); stopAlarm(); render();
}
function finish(late = false) {
  const t = S.ctimer; if (!t) return;
  stopTick();
  if (t.mode === "study") {
    saveStudy(t, Math.round(t.lenMs / 60000));
    const msg = `¡Tiempo de estudio terminado${late ? " (a las " + fmtTime(t.endAt) + ")" : ""}! Toca descansar ${prefs().brk} min.`;
    ringAlarm(); notify("⏰ Apuntia · Temporizador", msg); toast(msg);
    if (prefs().autoBreak && !late) { S.ctimer = null; start("brk", prefs().brk, true); return; }
    S.ctimer = { mode: "done-study" };
  } else {
    const msg = "¡Se acabó el descanso! A estudiar."; ringAlarm(); notify("⏰ Apuntia · Descanso", msg); toast(msg);
    S.ctimer = { mode: "done-brk" };
  }
  save(); render();
}
function run() { stopTick(); tick = setInterval(update, 500); update(); }
function stopTick() { clearInterval(tick); tick = null; }
function update() { const t = S.ctimer; if (t?.endAt && Date.now() >= t.endAt) return finish(); draw(); }
function draw() {
  const t = S.ctimer; const el = $("#tClock"); if (!el) return;
  const active = t && (t.mode === "study" || t.mode === "brk");
  const ms = active ? remainingMs() : (t?.mode === "done-study" ? 0 : prefs().study * 60000);
  el.textContent = fmtClock(ms);
  if (active) $("#tRing").style.setProperty("--p", (1 - ms / t.lenMs) * 100);
  if (active && t.endAt) document.title = `${fmtClock(ms)} · ${t.mode === "study" ? "Estudio" : "Descanso"} · Apuntia`;
}
export function resumeOnLoad() { const t = S.ctimer; if (!t?.endAt) return; if (Date.now() >= t.endAt) finish(true); else run(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });

export function render() {
  const el = $("#ctArea"); if (!el) return;
  const t = S.ctimer; const p = prefs();
  const active = t && (t.mode === "study" || t.mode === "brk"); const running = active && t.endAt;
  const mode = active ? t.mode : null;
  const h = Math.floor(p.study / 60), m = p.study % 60;
  el.innerHTML = `
    <div class="card center ctmain ${mode === "brk" ? "isbrk" : ""}">
      <div class="phase">${active ? LABEL[mode] + (mode === "study" && whatLabel(t) ? `<div class="ctwhat">${whatLabel(t)}</div>` : "") : t?.mode === "done-study" ? "✅ Estudio terminado" : t?.mode === "done-brk" ? "✅ Descanso terminado" : "Listo para empezar"}</div>
      <div id="tRing" class="ring"><div id="tClock" class="tclock">--:--</div></div>
      ${running ? `<p class="muted">Termina a las <b>${fmtTime(t.endAt)}</b>. Puedes cerrar la web: el tiempo sigue contando.</p>` : ""}
      <div class="row center">
        ${active ? `<button class="primary" id="ctPause">${running ? "⏸ Pausar" : "▶ Continuar"}</button><button id="ctReset">■ ${mode === "study" ? "Parar y guardar" : "Terminar descanso"}</button>${running ? `<button id="ctIcs" title="Crea una alarma en el calendario de tu móvil u ordenador">📲 Poner alarma en el móvil</button>` : ""}` : ""}
        ${t?.mode === "done-study" ? `<button class="primary" id="ctGoBrk">☕ Descansar ${p.brk} min</button><button id="ctGoStudy">📚 Seguir estudiando ${fmtMin(p.study)}</button>` : ""}
        ${t?.mode === "done-brk" ? `<button class="primary" id="ctGoStudy">📚 Estudiar ${fmtMin(p.study)}</button><button id="ctGoBrk">☕ Otros ${p.brk} min</button>` : ""}
      </div>
    </div>
    <div class="grid2 ctgrid">
      <div class="card">
        <h2>📚 Tiempo de estudio</h2>
        <p class="muted small">Pon el tiempo que quieras.</p>
        <div class="row"><label class="ctin"><input type="number" id="ctH" min="0" max="9" value="${h}" inputmode="numeric"> h</label><label class="ctin"><input type="number" id="ctM" min="0" max="59" step="5" value="${m}" inputmode="numeric"> min</label></div>
        <div class="chips">${STUDY_PRESETS.map((x) => `<button class="chipbtn ${x === p.study ? "on" : ""}" data-ctstudy="${x}">${fmtMin(x)}</button>`).join("")}</div>
        <label class="muted small ctfield">Asignatura<select id="ctSubj"><option value="">(general)</option>${S.subjects.map((s) => `<option value="${s.id}" ${p.subjectId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
        ${subj(p.subjectId)?.topics.length ? `<div class="muted small">¿Qué temas vas a estudiar? (puedes marcar varios)</div><div class="chips">${subj(p.subjectId).topics.map((x) => `<button class="chipbtn ${p.topicIds.includes(x.id) ? "on" : ""}" data-cttopic="${x.id}" aria-pressed="${p.topicIds.includes(x.id)}">${esc(x.title)}</button>`).join("")}</div>` : subj(p.subjectId) ? `<p class="muted small">Esta asignatura aún no tiene temas: añádelos en 📚 Asignaturas.</p>` : ""}
        <label class="muted small ctfield">Sección o apartado (opcional)<input id="ctSec" value="${esc(p.section)}" placeholder="p. ej. 2.3 Meiosis II, páginas 40-52, ejercicios 1-10" maxlength="120"></label>
        <button class="primary big" id="ctStartStudy">▶ Empezar a estudiar</button>
      </div>
      <div class="card">
        <h2>☕ Descanso</h2>
        <p class="muted small">5 minutos o los que tú quieras.</p>
        <div class="row"><label class="ctin"><input type="number" id="ctB" min="1" max="120" value="${p.brk}" inputmode="numeric"> min</label></div>
        <div class="chips">${BREAK_PRESETS.map((x) => `<button class="chipbtn ${x === p.brk ? "on" : ""}" data-ctbrk="${x}">${x} min</button>`).join("")}</div>
        <label class="small"><input type="checkbox" id="ctAuto" ${p.autoBreak ? "checked" : ""}> Empezar el descanso solo al terminar el estudio</label>
        <button class="big" id="ctStartBrk">☕ Empezar descanso</button>
      </div>
    </div>
    <div class="card alarmcard">
      <h2>🔔 Que la alarma suene aunque apagues la pantalla</h2>
      <label class="switchrow"><input type="checkbox" id="ctPhone" ${p.phoneAlarm ? "checked" : ""}><span><b>📲 Crear la alarma en el calendario del móvil al empezar</b><br><span class="muted small">Al pulsar “Empezar” se descarga un archivo de alarma. Ábrelo y toca <b>Añadir</b> en tu calendario. El calendario del móvil sonará a la hora exacta aunque la pantalla esté apagada, el móvil bloqueado o la web cerrada.${p.autoBreak ? " Incluye también el fin del descanso." : ""}</span></span></label>
      <label class="switchrow"><input type="checkbox" id="ctWake" ${wakeOn() ? "checked" : ""}><span><b>🔆 Mantener la pantalla encendida</b><br><span class="muted small">Mientras la web esté abierta, la pantalla no se apaga y la alarma de la web suena seguro.</span></span></label>
      <div class="row"><button id="ctTest">🔊 Probar sonido</button><button id="ctNotif">🔔 Permitir notificaciones</button></div>
      <details class="small"><summary>¿Por qué hace falta?</summary><p class="muted">Una página web no puede sonar con el navegador cerrado o la pantalla apagada: el móvil la duerme para ahorrar batería. La alarma del calendario la hace sonar el propio móvil, por eso sí funciona. Si pausas o paras el temporizador, borra el evento del calendario si ya no lo necesitas. Con el móvil totalmente apagado (sin encender) no puede sonar ninguna app.</p></details>
    </div>
    <p class="muted small">Los minutos de estudio se guardan en 📈 Progreso.</p>`;
  const readStudy = () => Math.max(1, (+$("#ctH").value || 0) * 60 + (+$("#ctM").value || 0));
  const confirmReplace = () => !active || window.confirm?.("Ya hay un temporizador en marcha. ¿Empezar uno nuevo?") !== false;
  const markChips = () => { $$("[data-ctstudy]").forEach((b) => b.classList.toggle("on", +b.dataset.ctstudy === p.study)); $$("[data-ctbrk]").forEach((b) => b.classList.toggle("on", +b.dataset.ctbrk === p.brk)); };
  $("#ctH").oninput = $("#ctM").oninput = () => { p.study = readStudy(); save(); markChips(); draw(); };
  $("#ctB").oninput = () => { p.brk = Math.max(1, Math.min(120, +$("#ctB").value || 5)); save(); markChips(); };
  $$("[data-ctstudy]").forEach((b) => (b.onclick = () => { p.study = +b.dataset.ctstudy; $("#ctH").value = Math.floor(p.study / 60); $("#ctM").value = p.study % 60; save(); markChips(); draw(); }));
  $$("[data-ctbrk]").forEach((b) => (b.onclick = () => { p.brk = +b.dataset.ctbrk; $("#ctB").value = p.brk; save(); markChips(); }));
  $("#ctSubj").onchange = (e) => { p.subjectId = e.target.value || null; p.topicIds = []; syncRunning(); save(); render(); };
  $$("[data-cttopic]").forEach((b) => (b.onclick = () => { const id = b.dataset.cttopic; p.topicIds = p.topicIds.includes(id) ? p.topicIds.filter((x) => x !== id) : [...p.topicIds, id]; syncRunning(); save(); render(); }));
  $("#ctSec").oninput = () => { p.section = $("#ctSec").value; syncRunning(); save(); };
  $("#ctSec").onchange = () => { p.section = $("#ctSec").value.trim(); syncRunning(); save(); const w = $(".ctwhat"); if (w && S.ctimer?.mode === "study") w.innerHTML = whatLabel(S.ctimer); };
  function syncRunning() { const c = S.ctimer; if (c?.mode === "study") Object.assign(c, { subjectId: p.subjectId, topicIds: [...p.topicIds], section: p.section }); }
  $("#ctAuto").onchange = (e) => { p.autoBreak = e.target.checked; save(); render(); };
  $("#ctPhone").onchange = (e) => { p.phoneAlarm = e.target.checked; save(); };
  $("#ctWake").onchange = (e) => toggleWake(e.target.checked);
  $("#ctTest").onclick = () => ringAlarm(3);
  $("#ctNotif").onclick = async () => { await askNotifications(); toast(window.Notification?.permission === "granted" ? "Notificaciones activadas" : "No se han permitido las notificaciones"); };
  $("#ctStartStudy").onclick = () => { if (!confirmReplace()) return; if (S.ctimer?.mode === "study") reset(true); start("study", readStudy()); };
  $("#ctStartBrk").onclick = () => { if (!confirmReplace()) return; if (S.ctimer?.mode === "study") reset(true); start("brk", p.brk); };
  $("#ctPause") && ($("#ctPause").onclick = pause);
  $("#ctReset") && ($("#ctReset").onclick = () => reset(true));
  $("#ctIcs") && ($("#ctIcs").onclick = phoneAlarms);
  $("#ctGoBrk") && ($("#ctGoBrk").onclick = () => start("brk", p.brk));
  $("#ctGoStudy") && ($("#ctGoStudy").onclick = () => start("study", p.study));
  draw();
}
