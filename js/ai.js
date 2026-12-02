// IA avanzada opcional con la clave de Claude del usuario (se guarda solo en el navegador)
import { S } from "./core.js";

let client = null, clientKey = null;
export const hasAI = () => !!S.apiKey;
async function getClient() {
  if (!client || clientKey !== S.apiKey) {
    const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk");
    client = new Anthropic({ apiKey: S.apiKey, dangerouslyAllowBrowser: true }); clientKey = S.apiKey;
  }
  return client;
}
const base = { model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

export async function claudeJSON(system, user, schema, effort = "medium") {
  const c = await getClient();
  const msg = await c.beta.messages.create({ ...base, output_config: { effort, format: { type: "json_schema", schema } }, system, messages: [{ role: "user", content: user }] });
  if (msg.stop_reason === "refusal") throw new Error("La IA rechazó la petición");
  return JSON.parse(msg.content.find((b) => b.type === "text").text);
}

const strArr = { type: "array", items: { type: "string" } };
const obj = (props) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const QUIZ = { type: "array", items: obj({ q: { type: "string" }, options: strArr, answer: { type: "integer" } }) };

export const aiGenerate = (text) => claudeJSON(
  "Eres un profesor experto que prepara material de estudio en español (ESO, bachillerato, selectividad, FP, universidad, oposiciones). Usa solo la información de los apuntes.",
  `A partir de estos apuntes genera:\n- summary: resumen claro de 150-300 palabras.\n- outline: esquema jerárquico en Markdown (## apartados, - y "  -" puntos).\n- flashcards: entre 10 y 25 tarjetas pregunta/respuesta breves.\n- quiz: entre 8 y 12 preguntas tipo test con 4 opciones; answer es el índice (0-3) de la correcta.\n\nAPUNTES:\n${text}`,
  obj({ summary: { type: "string" }, outline: { type: "string" }, flashcards: { type: "array", items: obj({ q: { type: "string" }, a: { type: "string" } }) }, quiz: QUIZ }));

export const aiCorrect = (title, ref, answer, strict) => claudeJSON(
  strict ? "Eres el Profe Implacable, un profesor ficticio brutalmente honesto. Corriges en español sin regalar nada, con frases cortas y algo de sarcasmo, pero siempre útil y sin insultar." : "Eres un profesor exigente pero justo. Corriges en español, directo y breve.",
  `Tema: ${title}\n\nREFERENCIA:\n${ref || "(no hay apuntes; usa tu conocimiento del tema)"}\n\nRESPUESTA DEL ESTUDIANTE:\n${answer}\n\nDevuelve score (0-100), good (ideas bien explicadas), missing (ideas importantes que faltan), confused (errores, con la versión correcta) y feedback (una frase).`,
  obj({ score: { type: "integer" }, good: strArr, missing: strArr, confused: strArr, feedback: { type: "string" } }));

export const aiExam = (subject, material, nMcq, nOpen) => claudeJSON(
  "Eres un profesor que redacta exámenes realistas en español, del estilo de los exámenes de instituto, universidad, selectividad u oposiciones.",
  `Redacta un examen de ${subject} basado en este material. Incluye ${nMcq} preguntas tipo test (4 opciones, answer = índice correcto) y ${nOpen} preguntas de desarrollo (con ref = respuesta modelo completa).\n\nMATERIAL:\n${material}`,
  obj({ mcq: QUIZ, open: { type: "array", items: obj({ q: { type: "string" }, ref: { type: "string" } }) } }));

export const aiVerdict = (data) => claudeJSON(
  "Eres el Profe Implacable, un profesor ficticio brutalmente honesto: dices al estudiante si aprobaría o no aunque duela. Usa humor seco y sarcasmo, sin insultos ni humillaciones, y termina siempre con un plan concreto. En español de España.",
  `Datos reales del estudiante para este examen (JSON):\n${JSON.stringify(data)}\n\nDevuelve verdict ("APROBARÍAS", "EN EL FILO" o "SUSPENDERÍAS"), grade (nota estimada 0-10 con un decimal), roast (2-4 frases honestas y crueles), saves (lo que le salva), sinks (lo que le hunde) y plan (3-5 acciones concretas).`,
  obj({ verdict: { type: "string" }, grade: { type: "number" }, roast: { type: "string" }, saves: strArr, sinks: strArr, plan: strArr }));

// Busca exámenes antiguos en internet con la herramienta de búsqueda web de Claude
export async function aiSearchPastExams(query) {
  const c = await getClient();
  let messages = [{ role: "user", content: `Busca en internet exámenes antiguos (preferiblemente en PDF, con soluciones si las hay) para: ${query}.\nAl final responde SOLO con una lista, una línea por resultado, con el formato: TÍTULO | URL | breve descripción.` }];
  const found = new Map();
  for (let i = 0; i < 3; i++) {
    const msg = await c.beta.messages.create({ ...base, max_tokens: 8000, output_config: { effort: "low" }, tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 6 }], messages });
    for (const b of msg.content) {
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) b.content.forEach((r) => r.url && !found.has(r.url) && found.set(r.url, { title: r.title || r.url, url: r.url, desc: "" }));
      if (b.type === "text") b.text.split("\n").forEach((l) => { const m = l.match(/^\s*[-*\d.]*\s*(.+?)\s*\|\s*(https?:\/\/\S+)\s*(?:\|\s*(.*))?$/); if (m) found.set(m[2], { title: m[1], url: m[2], desc: m[3] || "", ai: true }); });
    }
    if (msg.stop_reason !== "pause_turn") break;
    messages = [...messages, { role: "assistant", content: msg.content }];
  }
  return [...found.values()].sort((a, b) => (b.ai ? 1 : 0) - (a.ai ? 1 : 0)).slice(0, 15);
}
