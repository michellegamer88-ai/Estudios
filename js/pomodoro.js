// Pomodoro persistente: guarda la hora de fin, así sigue contando aunque cierres la web o apagues la pantalla
import { $, $$, S, save, subj, esc, toast, fmtTime, logStudy } from "./core.js";
import { METHODS } from "./methods.js";

const PH = { work: "Estudio", short: "Descanso corto", long: "Descanso largo" };
let tick = null, alarmCtx = null, alarmTimer = null;

export async function askNotifications() {
  if ("Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch {} }
}
export async function notify(title, body) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, icon: "icon.svg", badge: "icon.svg", requireInteraction: true, vibrate: [400, 200, 400, 200, 800], tag: "apuntia-pomodoro" };
    if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
  } catch {}
}
export function ringAlarm(seconds = 60) {
  stopAlarm();
  try {
    alarmCtx = new (window.AudioContext || window.webkitAudioContext)(); let n = 0;
    const beep = () => {
      const t0 = alarmCtx.currentTime;
      [0, 0.25, 0.5].forEach((dt) => { const o = alarmCtx.createOscillator(), g = alarmCtx.createGain(); o.type = "square"; o.frequency.value = 880 + (dt ? 220 : 0); g.gain.setValueAtTime(0.18, t0 + dt); g.gain.exponentialRampToValueAtTime(0.001, t0 + dt + 0.2); o.connect(g).connect(alarmCtx.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.22); });
      if (++n < seconds) alarmTimer = setTimeout(beep, 1000);
    };
    beep();
  } catch {}
  navigator.vibrate?.([500, 250, 500, 250, 1000]);
  $("#alarmBar").hidden = false;
}
export function stopAlarm() { clearTimeout(alarmTimer); try { alarmCtx?.close(); } catch {} alarmCtx = null; navigator.vibrate?.(0); $("#alarmBar") && ($("#alarmBar").hidden = true); }

// Descarga un evento .ics con alarma: el calendario del móvil/ordenador sonará aunque la web esté cerrada
export function downloadICS(endAt, title) { downloadAlarms([{ at: endAt, title }]); }
// Crea un archivo de calendario con una o varias alarmas. El calendario del móvil las hace sonar
// aunque la pantalla esté apagada, el móvil bloqueado o la web cerrada.
export function downloadAlarms(list) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ev = list.flatMap(({ at, title }, i) => ["BEGIN:VEVENT", `UID:${at}-${i}@apuntia`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(at)}`, `DTEND:${f(at + 60000)}`, `SUMMARY:⏰ ${title}`, "TRANSP:TRANSPARENT",
    "BEGIN:VALARM", "ACTION:AUDIO", "TRIGGER;RELATED=START:PT0M", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER;RELATED=START:PT0M", "END:VALARM", "END:VEVENT"]);
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apuntia//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...ev, "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" })); a.download = "alarma-apuntia.ics";
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

let wakeLock = null;
export const wakeOn = () => !!wakeLock;
export async function toggleWake(on) {
  try { if (on) wakeLock = await navigator.wakeLock.request("screen"); else { await wakeLock?.release(); wakeLock = null; } }
  catch { toast("Tu navegador no permite mantener la pantalla encendida"); ["#pWake", "#ctWake"].forEach((q) => $(q) && ($(q).checked = false)); }
}

export function startPhase(phase = "work", opts = {}) {
  const p = S.pomo; const len = { work: p.work, short: p.short, long: p.long }[phase];
  const prev = S.timer || {};
  S.timer = { phase, lenMin: len, startedAt: Date.now(), endAt: Date.now() + len * 60000, paused: false, cycle: opts.cycle ?? prev.cycle ?? 0,
    subjectId: opts.subjectId ?? prev.subjectId ?? null, topicId: opts.topicId ?? prev.topicId ?? null, method: opts.method ?? prev.method ?? null };
  save(); askNotifications(); run(); render();
}
function finish(late = false) {
  const t = S.timer; if (!t) return;
  if (t.phase === "work") { logStudy(t.lenMin, t.subjectId, t.topicId, t.method); t.cycle++; }
  const next = t.phase === "work" ? (t.cycle % S.pomo.cycles === 0 ? "long" : "short") : "work";
  const msg = t.phase === "work" ? `¡Pomodoro terminado${late ? " a las " + fmtTime(t.endAt) : ""}! Toca ${PH[next].toLowerCase()}.` : "Se acabó el descanso. ¡A estudiar!";
  ringAlarm(); notify("⏰ Apuntia", msg); toast(msg);
  if (S.pomo.autoStart && !late) startPhase(next);
  else { S.timer = { ...t, phase: next, lenMin: { work: S.pomo.work, short: S.pomo.short, long: S.pomo.long }[next], endAt: null, paused: true, remainingMs: null }; save(); stop(); render(); }
}
function run() { clearInterval(tick); tick = setInterval(update, 500); update(); }
function stop() { clearInterval(tick); tick = null; }
function update() {
  const t = S.timer; if (!t || t.paused || !t.endAt) return draw();
  if (Date.now() >= t.endAt) return finish();
  draw();
}
function remainingMs() { const t = S.timer; if (!t) return S.pomo.work * 60000; if (t.paused) return t.remainingMs ?? t.lenMin * 60000; return Math.max(0, t.endAt - Date.now()); }
function draw() {
  const ms = remainingMs(); const s = Math.ceil(ms / 1000); const txt = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  if ($("#clock")) $("#clock").textContent = txt;
  const running = S.timer && !S.timer.paused && S.timer.endAt;
  document.title = running ? `${txt} · ${PH[S.timer.phase]} · Apuntia` : "Apuntia · Planificador de estudio";
  const len = (S.timer?.lenMin || S.pomo.work) * 60000; if ($("#ring")) $("#ring").style.setProperty("--p", (1 - ms / len) * 100);
}
export function pause() {
  const t = S.timer; if (!t) return;
  if (t.paused) { const ms = t.remainingMs ?? t.lenMin * 60000; t.paused = false; t.endAt = Date.now() + ms; if (!t.startedAt) t.startedAt = Date.now(); run(); }
  else { t.remainingMs = remainingMs(); t.paused = true; stop(); }
  save(); render();
}
export function stopAndSave() {
  const t = S.timer; if (!t) return;
  if (t.phase === "work" && t.startedAt) { const done = Math.round((t.lenMin * 60000 - remainingMs()) / 60000); if (done >= 1) { logStudy(done, t.subjectId, t.topicId, t.method); toast(`${done} min guardados`); } }
  S.timer = null; save(); stop(); stopAlarm(); render();
}

// Al abrir la web: si el pomodoro terminó mientras estaba cerrada, avisa
export function resumeOnLoad() {
  const t = S.timer; if (!t || t.paused || !t.endAt) return;
  if (Date.now() >= t.endAt) finish(true); else run();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });

export function render() {
  const el = $("#pomoArea"); if (!el) return;
  const t = S.timer; const running = t && !t.paused && t.endAt;
  const subjOpts = `<option value="">(general)</option>` + S.subjects.map((s) => `<option value="${s.id}" ${t?.subjectId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  const s = subj(t?.subjectId);
  const topicOpts = `<option value="">(sin tema)</option>` + (s?.topics || []).map((x) => `<option value="${x.id}" ${t?.topicId === x.id ? "selected" : ""}>${esc(x.title)}</option>`).join("");
  const methodOpts = `<option value="">(método libre)</option>` + METHODS.filter((m) => m.id !== "pomodoro").map((m) => `<option value="${m.id}" ${t?.method === m.id ? "selected" : ""}>${m.icon} ${m.name}</option>`).join("");
  el.innerHTML = `
    <div class="card center">
      <div class="row center"><select id="pSubj">${subjOpts}</select><select id="pTopic">${topicOpts}</select><select id="pMethod">${methodOpts}</select></div>
      <div class="phase">${PH[t?.phase || "work"]} · ciclo ${(t?.cycle || 0) % S.pomo.cycles + 1}/${S.pomo.cycles}</div>
      <div id="ring" class="ring"><div id="clock">--:--</div></div>
      ${running ? `<p class="muted">Termina a las <b>${fmtTime(t.endAt)}</b>. Puedes cerrar la web: el tiempo sigue contando.</p>` : ""}
      <div class="row center">
        ${!t ? `<button class="primary" id="pStart">▶ Empezar pomodoro</button>` : `<button class="primary" id="pPause">${running ? "⏸ Pausar" : t.startedAt && t.remainingMs ? "▶ Continuar" : "▶ Empezar " + PH[t.phase].toLowerCase()}</button>`}
        ${t ? `<button id="pStop">■ Parar y guardar</button><button id="pSkip">⏭ Saltar fase</button>` : ""}
        ${running ? `<button id="pIcs" title="Crea un evento con alarma en el calendario de tu móvil u ordenador">⏰ Alarma en mi dispositivo</button>` : ""}
      </div>
    </div>
    <div class="card">
      <h2>Ajustes del Pomodoro</h2>
      <div class="row">
        <label>Estudio <input type="number" id="pW" min="5" max="120" value="${S.pomo.work}" style="width:70px"> min</label>
        <label>Descanso <input type="number" id="pS" min="1" max="30" value="${S.pomo.short}" style="width:70px"> min</label>
        <label>Descanso largo <input type="number" id="pL" min="5" max="60" value="${S.pomo.long}" style="width:70px"> min</label>
        <label>cada <input type="number" id="pC" min="2" max="8" value="${S.pomo.cycles}" style="width:60px"> pomodoros</label>
        <label><input type="checkbox" id="pAuto" ${S.pomo.autoStart ? "checked" : ""}> Encadenar fases automáticamente</label>
        <label><input type="checkbox" id="pWake" ${wakeLock ? "checked" : ""}> Mantener pantalla encendida</label>
      </div>
      <p class="muted">🔔 Permite las notificaciones para que suene y vibre aunque estés en otra pestaña o app. Si cierras el navegador o apagas el dispositivo, el tiempo sigue contando y al volver a abrir Apuntia verás que terminó; para que suene sí o sí con todo cerrado, pulsa <b>⏰ Alarma en mi dispositivo</b> y se añadirá una alarma a tu calendario.</p>
      <button id="pTest">🔊 Probar alarma</button> <button id="pPerm">🔔 Activar notificaciones</button>
    </div>`;
  const setT = (k, v) => { if (S.timer) { S.timer[k] = v || null; save(); } };
  $("#pSubj").onchange = (e) => { setT("subjectId", e.target.value); setT("topicId", null); renderTopicsOnly(); };
  $("#pTopic").onchange = (e) => setT("topicId", e.target.value);
  $("#pMethod").onchange = (e) => setT("method", e.target.value);
  $("#pStart") && ($("#pStart").onclick = () => startPhase("work", { subjectId: $("#pSubj").value || null, topicId: $("#pTopic").value || null, method: $("#pMethod").value || null }));
  $("#pPause") && ($("#pPause").onclick = () => (S.timer.endAt || S.timer.remainingMs ? pause() : startPhase(S.timer.phase)));
  $("#pStop") && ($("#pStop").onclick = stopAndSave);
  $("#pSkip") && ($("#pSkip").onclick = () => { stopAlarm(); const t = S.timer; const next = t.phase === "work" ? "short" : "work"; startPhase(next); if (!S.pomo.autoStart) pause(); });
  $("#pIcs") && ($("#pIcs").onclick = () => downloadICS(S.timer.endAt, `Fin del ${PH[S.timer.phase].toLowerCase()} (Apuntia)`));
  const num = (id, k) => ($(id).onchange = (e) => { S.pomo[k] = Math.max(1, +e.target.value || S.pomo[k]); save(); });
  num("#pW", "work"); num("#pS", "short"); num("#pL", "long"); num("#pC", "cycles");
  $("#pAuto").onchange = (e) => { S.pomo.autoStart = e.target.checked; save(); };
  $("#pWake").onchange = (e) => toggleWake(e.target.checked);
  $("#pTest").onclick = () => ringAlarm(3);
  $("#pPerm").onclick = async () => { await askNotifications(); toast(Notification?.permission === "granted" ? "Notificaciones activadas" : "No se han permitido las notificaciones"); };
  draw();
  function renderTopicsOnly() { const s2 = subj($("#pSubj").value); $("#pTopic").innerHTML = `<option value="">(sin tema)</option>` + (s2?.topics || []).map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join(""); }
}
export function presetAndStart(subjectId, topicId, method) {
  stopAlarm();
  if (S.timer && !S.timer.paused && S.timer.endAt) { S.timer.subjectId = subjectId; S.timer.topicId = topicId; S.timer.method = method; save(); render(); return; }
  startPhase("work", { subjectId, topicId, method });
}
