// Lectura de documentos: Word/Google Docs (.docx), OpenDocument (.odt/.odp), PowerPoint/Google Slides (.pptx), HTML, RTF y enlaces de Google
const loadScript = (src) => new Promise((res, rej) => { if ([...document.scripts].some((s) => s.src === src)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("No se pudo cargar " + src)); document.head.appendChild(s); });
const MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js";
const JSZIP = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";

// HTML → texto conservando títulos (# ) y listas (- ) para poder dividir por temas
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html"); const out = [];
  const walk = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) continue;
      if (n.nodeType !== 1) continue; const tag = n.tagName.toLowerCase();
      if (["script", "style", "head", "title"].includes(tag)) continue;
      const txt = () => n.textContent.replace(/\s+/g, " ").trim();
      if (/^h[1-6]$/.test(tag)) { const t = txt(); if (t) out.push("", "#".repeat(Math.min(3, +tag[1])) + " " + t); }
      else if (tag === "li") { const t = txt(); if (t) out.push("- " + t); }
      else if (["p", "tr", "pre", "blockquote"].includes(tag)) { const t = txt(); if (t) out.push(t); }
      else if (tag === "br") out.push("");
      else walk(n);
    }
  };
  walk(doc.body || doc.documentElement);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function docxText(file) {
  await loadScript(MAMMOTH);
  const { value } = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return htmlToText(value);
}
async function zip(file) { await loadScript(JSZIP); return window.JSZip.loadAsync(await file.arrayBuffer()); }
async function odfText(file) {
  const z = await zip(file); const xml = await z.file("content.xml")?.async("string"); if (!xml) throw new Error("Documento OpenDocument vacío");
  const d = new DOMParser().parseFromString(xml, "application/xml"); const out = [];
  for (const el of d.getElementsByTagName("*")) {
    const ln = el.localName; const t = el.textContent.replace(/\s+/g, " ").trim(); if (!t) continue;
    if (ln === "h") out.push("", "# " + t);
    else if (ln === "p" && el.parentNode.localName !== "list-item") out.push(t);
    else if (ln === "list-item") out.push("- " + t);
  }
  return out.join("\n").trim();
}
async function pptxText(file) {
  const z = await zip(file);
  const slides = Object.keys(z.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
  const out = [];
  for (const [i, f] of slides.entries()) {
    const d = new DOMParser().parseFromString(await z.file(f).async("string"), "application/xml");
    const paras = [...d.getElementsByTagName("a:p")].map((p) => [...p.getElementsByTagName("a:t")].map((t) => t.textContent).join("").trim()).filter(Boolean);
    if (!paras.length) continue;
    out.push("", `# ${paras[0].length < 90 ? paras[0] : "Diapositiva " + (i + 1)}`, ...paras.slice(paras[0].length < 90 ? 1 : 0).map((p) => "- " + p));
  }
  return out.join("\n").trim();
}
const rtfText = (s) => s.replace(/\\par[d]?/g, "\n").replace(/\{\\\*[^}]*\}/g, "").replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\[a-z]+-?\d* ?/gi, "").replace(/[{}]/g, "").trim();

export const DOC_ACCEPT = ".pdf,.txt,.md,.docx,.odt,.odp,.pptx,.html,.htm,.rtf,image/*";
export async function readDocument(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith(".docx")) return docxText(file);
  if (n.endsWith(".odt") || n.endsWith(".odp")) return odfText(file);
  if (n.endsWith(".pptx")) return pptxText(file);
  if (n.endsWith(".html") || n.endsWith(".htm")) return htmlToText(await file.text());
  if (n.endsWith(".rtf")) return rtfText(await file.text());
  if (n.endsWith(".doc") || n.endsWith(".ppt")) throw new Error("Formato antiguo de Office: guárdalo como .docx o .pptx");
  return null;
}

// Enlaces de Google Docs / Slides compartidos como “Cualquier persona con el enlace”
export function parseGoogleLink(url) {
  const m = url.match(/docs\.google\.com\/(document|presentation)\/(?:u\/\d+\/)?d\/(e\/)?([\w-]{20,})/);
  return m ? { kind: m[1], published: !!m[2], id: m[3] } : null;
}
export async function fetchGoogleDoc(url) {
  const g = parseGoogleLink(url); if (!g) throw new Error("No parece un enlace de Google Docs o Presentaciones");
  const tries = g.published
    ? [[`https://docs.google.com/${g.kind}/d/e/${g.id}/pub?output=html`, "html"], [`https://docs.google.com/${g.kind}/d/e/${g.id}/pub`, "html"]]
    : g.kind === "document"
      ? [[`https://docs.google.com/document/d/${g.id}/export?format=html`, "html"], [`https://docs.google.com/document/d/${g.id}/export?format=txt`, "txt"]]
      : [[`https://docs.google.com/presentation/d/${g.id}/export/txt`, "txt"]];
  let lastErr;
  for (const [u, type] of tries) {
    try {
      const r = await fetch(u, { credentials: "omit" }); if (!r.ok) throw new Error("HTTP " + r.status);
      const body = await r.text(); if (/accounts\.google\.com|ServiceLogin/.test(body.slice(0, 5000))) throw new Error("El documento no es público");
      const text = type === "html" ? htmlToText(body) : body.trim();
      const title = type === "html" ? new DOMParser().parseFromString(body, "text/html").title.replace(/\s*-\s*Google.*$/, "") : "";
      if (text.length > 20) return { text, title: title || (g.kind === "document" ? "Documento de Google" : "Presentación de Google") };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("No se pudo leer el documento");
}
