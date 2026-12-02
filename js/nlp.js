// Motor local (sin conexión) para procesar apuntes
export const STOP = new Set("a al algo algunas algunos ante antes como con contra cual cuando de del desde donde dos durante e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estaba estas este esto estos fue fueron ha han hasta hay la las le les lo los mas más me mi muy no nos o otra otro para pero por porque que qué se ser si sí sin sobre son su sus también tan te tiene tienen todo todos tu un una uno unos y ya cada puede pueden entre the of and to in is".split(" "));
export const sentences = (t) => t.replace(/\s+/g, " ").match(/[^.!?;]+[.!?;]?/g)?.map((s) => s.trim()).filter((s) => s.split(" ").length >= 4) || [];
export const words = (s) => s.toLowerCase().match(/[a-záéíóúüñ0-9]+/g) || [];
export const stem = (w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().slice(0, 5);

export function scoreSentences(text) {
  const sents = sentences(text); const freq = {};
  sents.forEach((s) => words(s).forEach((w) => { if (!STOP.has(w) && w.length > 2) freq[w] = (freq[w] || 0) + 1; }));
  const max = Math.max(1, ...Object.values(freq));
  return { sents: sents.map((s, i) => { const ws = words(s).filter((w) => !STOP.has(w)); return { s, i, score: ws.reduce((a, w) => a + (freq[w] || 0) / max, 0) / Math.sqrt(ws.length + 1) + (i === 0 ? 0.3 : 0) }; }), freq };
}

const isHeading = (l) => l.length < 90 && (/^(#+\s|\d+(\.\d+)*[.)]?\s|[IVX]+[.)]\s|tema\s+\d+|unidad\s+\d+|bloque\s+\d+|cap[ií]tulo\s+\d+)/i.test(l) || /:$/.test(l) || (l === l.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(l) && l.split(" ").length <= 10));
const isMajorHeading = (l) => /^(#\s|tema\s+\d+|unidad\s+\d+|bloque\s+\d+|cap[ií]tulo\s+\d+)/i.test(l) || (l === l.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(l) && l.split(" ").length <= 10);

// Divide unos apuntes en secciones (temas) por sus títulos
export function splitSections(text) {
  const lines = text.split(/\n/);
  const major = lines.filter((l) => isMajorHeading(l.trim())).length >= 2 ? isMajorHeading : isHeading;
  const out = []; let cur = null;
  for (const raw of lines) {
    const l = raw.trim();
    if (l && major(l)) { cur = { title: l.replace(/^#+\s*/, "").replace(/:$/, ""), text: "" }; out.push(cur); }
    else { if (!cur) { cur = { title: "Introducción", text: "" }; out.push(cur); } cur.text += raw + "\n"; }
  }
  return out.filter((s) => s.text.trim().length > 30);
}

export const local = {
  summary(text) {
    const { sents } = scoreSentences(text); const n = Math.max(3, Math.round(sents.length * 0.3));
    return [...sents].sort((a, b) => b.score - a.score).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
  },
  outline(text) {
    const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean); const out = []; let any = false;
    for (const l of lines) {
      if (isHeading(l)) { any = true; out.push("## " + l.replace(/^#+\s*/, "").replace(/:$/, "")); }
      else scoreSentences(l).sents.sort((a, b) => b.score - a.score).slice(0, 2).sort((a, b) => a.i - b.i).forEach((x) => out.push("- " + x.s));
    }
    if (any) return out.join("\n");
    return text.split(/\n\s*\n/).filter((p) => p.trim()).map((p) => {
      const { sents } = scoreSentences(p); if (!sents.length) return "";
      return "## " + sents[0].s.split(" ").slice(0, 8).join(" ").replace(/[,.:;]$/, "") + "\n" + [...sents].sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.i - b.i).map((x) => "- " + x.s).join("\n");
    }).join("\n");
  },
  flashcards(text, max = 25) {
    const cards = []; const seen = new Set();
    const defRe = [/^(.{3,60}?)\s+(?:es|son|era|fue|se define como|se denomina|consiste en|significa)\s+(.{10,})$/i, /^(.{3,50}?)\s*[:—–]\s*(.{10,})$/];
    for (const line of text.split(/\n|(?<=\.)\s/)) {
      const l = line.trim().replace(/^[-*•\d.)\s]+/, "");
      for (const re of defRe) { const m = l.match(re); if (m && !seen.has(m[1].toLowerCase())) { seen.add(m[1].toLowerCase()); cards.push({ q: `¿Qué es/son ${m[1].charAt(0).toLowerCase() + m[1].slice(1)}?`, a: m[2].replace(/\.$/, "") }); break; } }
    }
    const { sents, freq } = scoreSentences(text);
    for (const x of [...sents].sort((a, b) => b.score - a.score)) {
      if (cards.length >= max) break;
      const key = words(x.s).filter((w) => !STOP.has(w) && w.length > 4).sort((a, b) => (freq[b] || 0) - (freq[a] || 0))[0];
      if (!key || seen.has(key)) continue; seen.add(key);
      const re = new RegExp(`(^|[^a-záéíóúñ])(${key})(?=[^a-záéíóúñ]|$)`, "i"); const orig = x.s.match(re)?.[2] || key;
      cards.push({ q: "Completa: " + x.s.replace(re, "$1_____"), a: orig });
    }
    return cards.slice(0, max);
  },
  quiz(text, cards) {
    cards = cards || local.flashcards(text);
    const isCloze = (c) => /^Completa:/.test(c.q) || c.a.split(" ").length <= 2;
    const { freq } = scoreSentences(text || cards.map((c) => c.q + ". " + c.a).join(". "));
    const keywords = Object.keys(freq).filter((w) => w.length > 4).sort((a, b) => freq[b] - freq[a]).slice(0, 40);
    return cards.slice(0, 15).map((c, i) => {
      const same = cards.filter((x, j) => j !== i && x.a !== c.a && isCloze(x) === isCloze(c)).map((x) => x.a);
      let pool = [...new Set(same)];
      if (isCloze(c)) pool = pool.concat(keywords.filter((k) => k.toLowerCase() !== c.a.toLowerCase() && !c.q.toLowerCase().includes(k)));
      const distract = [...new Set(pool)].sort(() => Math.random() - 0.5).slice(0, 3);
      const extra = ["Ninguna de las anteriores", "Todas las anteriores", "No se menciona en el temario"];
      while (distract.length < 3) distract.push(extra[distract.length]);
      const options = [c.a, ...distract].sort(() => Math.random() - 0.5);
      return { q: c.q, options, answer: options.indexOf(c.a) };
    });
  },
  // Preguntas abiertas de desarrollo a partir de un texto
  openQuestions(title, text, n = 2) {
    const { sents } = scoreSentences(text); const key = [...sents].sort((a, b) => b.score - a.score);
    const qs = [{ q: `Desarrolla: ${title}`, ref: text }];
    for (const k of key.slice(0, n - 1)) {
      const subject = k.s.split(/\s+(?:es|son|consiste|se|fue|permite|produce)\s+/i)[0].split(" ").slice(0, 7).join(" ");
      if (subject.length > 3) qs.push({ q: `Explica con tus palabras: ${subject.replace(/^(el|la|los|las)\s/i, "")}`, ref: k.s + " " + (key[k.i + 1]?.s || "") });
    }
    return qs.slice(0, n);
  },
};

// Corrige una explicación de memoria comparándola con los apuntes
export function localCorrect(ref, answer) {
  const { sents, freq } = scoreSentences(ref);
  const key = [...sents].sort((a, b) => b.score - a.score).slice(0, Math.min(8, sents.length));
  const userStems = new Set(words(answer).filter((w) => !STOP.has(w) && w.length > 3).map(stem));
  const refStems = new Set(words(ref).map(stem));
  const good = [], missing = []; let total = 0;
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
  const score = key.length ? Math.max(0, Math.round((total / key.length) * 100 - confused.length * 5)) : 0;
  return { score, good, missing, confused, feedback: score >= 80 ? "Muy bien, lo tienes." : score >= 50 ? "Vas bien, pero te dejas cosas importantes." : "Aún no lo dominas. Vuelve a leerlo y repite." };
}
