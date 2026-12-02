// Catálogo de métodos de estudio y test de estilo de aprendizaje
// styles: v = visual, a = auditivo, r = lectura/escritura, k = kinestésico (práctico)
// use: new = aprender un tema nuevo, review = repasar, exam = antes del examen
export const METHODS = [
  { id: "pomodoro", icon: "🍅", name: "Técnica Pomodoro", styles: "vark", use: ["new", "review", "exam"], evidence: 2,
    desc: "Estudias en bloques cortos de concentración total (normalmente 25 min) seguidos de un descanso breve (5 min). Cada 4 bloques, un descanso largo (15-30 min).",
    steps: ["Elige una sola tarea.", "Pon el temporizador (25 min) y móvil lejos.", "Si te distraes, apunta la distracción y sigue.", "Descanso de 5 min de verdad: levántate.", "Cada 4 pomodoros, descanso largo."],
    best: "Si te cuesta empezar, procrastinas o pierdes la concentración." },
  { id: "spaced", icon: "📆", name: "Repetición espaciada", styles: "vark", use: ["review"], evidence: 3,
    desc: "Repasas lo aprendido en intervalos cada vez más largos (1 día, 3 días, 1 semana…) justo antes de olvidarlo. Es de las técnicas con más evidencia científica para memorizar a largo plazo.",
    steps: ["Aprende el tema.", "Repásalo al día siguiente.", "Vuelve a los 3 días, luego a la semana.", "Lo que falles, repásalo antes.", "Apuntia programa estos repasos en tu calendario."],
    best: "Para todo lo que hay que memorizar: vocabulario, fechas, fórmulas, definiciones." },
  { id: "recall", icon: "🧠", name: "Recuerdo activo (active recall)", styles: "vark", use: ["review", "exam"], evidence: 3,
    desc: "En vez de releer, cierras los apuntes y te obligas a recordar. El esfuerzo de recuperar la información es lo que la fija en la memoria.",
    steps: ["Lee una sección una vez.", "Cierra los apuntes.", "Responde preguntas o escribe lo que recuerdes.", "Compara y corrige.", "Repite solo lo fallado."],
    best: "Sustituye a releer y subrayar, que dan sensación de saber pero no funcionan." },
  { id: "feynman", icon: "👨‍🏫", name: "Técnica Feynman", styles: "ar", use: ["new", "review"], evidence: 2,
    desc: "Explicas el tema con palabras sencillas, como si se lo contaras a un niño de 12 años. Donde te atascas, está lo que no entiendes.",
    steps: ["Escribe el nombre del concepto.", "Explícalo con palabras simples.", "Detecta los huecos y vuelve a los apuntes.", "Simplifica y usa analogías.", "Usa el botón 🧠 Explícalo para que te corrijan."],
    best: "Para entender de verdad conceptos difíciles (ciencias, filosofía, economía)." },
  { id: "blurting", icon: "📝", name: "Blurting (volcado de memoria)", styles: "rk", use: ["review"], evidence: 2,
    desc: "Lees un tema, cierras todo y escribes en una hoja en blanco todo lo que recuerdes. Luego comparas con los apuntes y completas en otro color.",
    steps: ["Lee la sección.", "Hoja en blanco: escribe todo lo que recuerdes.", "Compara con los apuntes.", "Completa en rojo lo que faltaba.", "Repite al día siguiente."],
    best: "Muy útil para temas de desarrollo (historia, biología, lengua)." },
  { id: "flashcards", icon: "🃏", name: "Flashcards (sistema Leitner)", styles: "vr", use: ["review", "exam"], evidence: 3,
    desc: "Tarjetas con pregunta por un lado y respuesta por otro. Las que aciertas aparecen menos; las que fallas, más (sistema de cajas de Leitner / repetición espaciada).",
    steps: ["Crea tarjetas cortas (una idea por tarjeta).", "Intenta responder antes de girarla.", "Marca si la sabías o no.", "Repasa a diario las que tocan.", "Apuntia las crea desde tus apuntes."],
    best: "Definiciones, vocabulario, fechas, fórmulas, artículos de ley." },
  { id: "practice", icon: "📋", name: "Simulacros y exámenes antiguos", styles: "rk", use: ["exam"], evidence: 3,
    desc: "Haces exámenes reales o de años anteriores en condiciones de examen (tiempo, sin apuntes). Es la mejor forma de saber tu nota real y acostumbrarte al formato.",
    steps: ["Busca exámenes antiguos de tu centro.", "Hazlo cronometrado y sin apuntes.", "Corrígelo con la solución.", "Repasa los fallos.", "Repite unos días después."],
    best: "Siempre en la última semana antes del examen." },
  { id: "interleaving", icon: "🔀", name: "Práctica intercalada", styles: "k", use: ["review"], evidence: 2,
    desc: "Mezclas temas o tipos de ejercicio distintos en la misma sesión en vez de hacer todo un tema seguido. Cuesta más pero mejora la capacidad de elegir el método correcto.",
    steps: ["Elige 2-3 temas relacionados.", "Alterna ejercicios de cada uno.", "Antes de resolver, identifica qué tipo es.", "Corrige al final."],
    best: "Matemáticas, física, química, contabilidad, idiomas (gramática)." },
  { id: "mindmap", icon: "🗺️", name: "Mapas mentales", styles: "v", use: ["new", "review"], evidence: 1,
    desc: "Un diagrama con la idea central en medio y ramas con las ideas secundarias, usando colores, dibujos y palabras clave.",
    steps: ["Tema en el centro.", "Ramas principales = apartados.", "Palabras clave, no frases.", "Colores e iconos para cada rama.", "Reconstrúyelo de memoria al repasar."],
    best: "Si eres visual y para tener la visión global de un tema." },
  { id: "dual", icon: "🖼️", name: "Codificación dual", styles: "v", use: ["new"], evidence: 2,
    desc: "Combinas palabras con imágenes: diagramas, líneas del tiempo, esquemas gráficos. El cerebro guarda la información por dos vías.",
    steps: ["Lee un concepto.", "Dibuja un diagrama o línea del tiempo.", "Explica el dibujo con palabras.", "Al repasar, dibújalo de memoria."],
    best: "Procesos (biología, química), historia (líneas del tiempo), geografía." },
  { id: "cornell", icon: "📓", name: "Método Cornell", styles: "r", use: ["new"], evidence: 1,
    desc: "Divides la hoja en 3 zonas: notas (derecha), preguntas o palabras clave (izquierda) y resumen (abajo). Tapas la derecha y te preguntas con la izquierda.",
    steps: ["Toma notas en la columna derecha.", "Escribe preguntas clave a la izquierda.", "Resume en 2-3 frases abajo.", "Tapa las notas y respóndete."],
    best: "Para tomar apuntes en clase o al leer el libro." },
  { id: "sq3r", icon: "📖", name: "Método EPL2R (SQ3R)", styles: "r", use: ["new"], evidence: 1,
    desc: "Explorar, Preguntar, Leer, Recitar y Repasar. Una forma ordenada de estudiar un texto largo sin leerlo de forma pasiva.",
    steps: ["Explora: títulos, imágenes y resumen.", "Pregúntate qué vas a aprender.", "Lee buscando las respuestas.", "Recita en voz alta sin mirar.", "Repasa al final y al día siguiente."],
    best: "Temas largos del libro de texto." },
  { id: "summary", icon: "🗂️", name: "Resúmenes y esquemas", styles: "rv", use: ["new"], evidence: 1,
    desc: "Reduces el tema a lo esencial con tus palabras (resumen) o en estructura jerárquica (esquema). Útil si lo haces de forma activa, no copiando.",
    steps: ["Lee el apartado entero.", "Cierra y escribe lo esencial con tus palabras.", "Organízalo en un esquema.", "Apuntia te genera uno para comparar."],
    best: "Para organizar temas largos antes de memorizarlos." },
  { id: "teach", icon: "🗣️", name: "Explicar en voz alta / enseñar", styles: "a", use: ["review"], evidence: 2,
    desc: "Explicas el tema en voz alta a alguien (o a una silla). Enseñar obliga a ordenar las ideas y descubre lo que no sabes.",
    steps: ["Prepara un guion mínimo.", "Explícalo en voz alta sin mirar.", "Graba o pide que te pregunten.", "Repasa lo que se te atasque."],
    best: "Si eres auditivo o estudias con amigos." },
  { id: "audio", icon: "🎧", name: "Grabarte y escucharte", styles: "a", use: ["review"], evidence: 1,
    desc: "Te grabas leyendo o explicando el tema y lo escuchas en el bus, caminando o antes de dormir.",
    steps: ["Grábate explicando cada apartado.", "Escúchalo en ratos muertos.", "Para el audio y anticipa lo que viene.", "Regrábalo cuando lo domines."],
    best: "Para auditivos y para aprovechar trayectos." },
  { id: "loci", icon: "🏛️", name: "Palacio de la memoria (loci)", styles: "v", use: ["review"], evidence: 2,
    desc: "Asocias cada dato a un lugar de un recorrido que conoces bien (tu casa). Para recordar, recorres mentalmente el camino.",
    steps: ["Elige un recorrido conocido.", "Marca paradas (puerta, sofá, cocina…).", "Coloca en cada parada una imagen exagerada del dato.", "Recórrelo mentalmente."],
    best: "Listas ordenadas: reyes, pasos de un proceso, artículos, elementos." },
  { id: "mnemo", icon: "🔤", name: "Reglas mnemotécnicas", styles: "av", use: ["review"], evidence: 2,
    desc: "Acrónimos, frases, rimas o canciones para recordar listas y datos difíciles.",
    steps: ["Toma la lista a recordar.", "Crea un acrónimo o frase con las iniciales.", "Hazla absurda o graciosa.", "Repítela en voz alta."],
    best: "Listas y datos sueltos que no tienen lógica." },
  { id: "kinesthetic", icon: "✋", name: "Aprender haciendo", styles: "k", use: ["new", "review"], evidence: 2,
    desc: "Aprendes manipulando y practicando: ejercicios, experimentos, maquetas, escribir a mano, caminar mientras repasas o usar gestos.",
    steps: ["Convierte la teoría en ejercicios.", "Haz problemas desde el primer día.", "Usa objetos, tarjetas físicas o la pizarra.", "Repasa de pie o caminando."],
    best: "Si te cuesta estar quieto y para asignaturas prácticas." },
];
export const method = (id) => METHODS.find((m) => m.id === id);
export const STYLE_NAMES = { v: "Visual", a: "Auditivo", r: "Lectura / escritura", k: "Kinestésico (práctico)" };
export const STYLE_DESC = {
  v: "Aprendes mejor viendo: esquemas, colores, diagramas, mapas y vídeos.",
  a: "Aprendes mejor escuchando y hablando: explicaciones, debates, audios y repetir en voz alta.",
  r: "Aprendes mejor leyendo y escribiendo: resúmenes, listas, apuntes y textos.",
  k: "Aprendes mejor haciendo: ejercicios, ejemplos reales, practicar y moverte.",
};

// Test de estilo (inspirado en el modelo VARK) + hábitos
export const TEST = [
  { q: "Cuando el profe explica algo nuevo, ¿qué te ayuda más a entenderlo?", o: [["Que lo dibuje en la pizarra o ponga un esquema", "v"], ["Que lo explique bien hablando y con ejemplos", "a"], ["Tener el texto para leerlo con calma", "r"], ["Hacer un ejercicio práctico enseguida", "k"]] },
  { q: "Tienes que aprender a montar un mueble. ¿Qué haces?", o: [["Miro los dibujos de las instrucciones", "v"], ["Le pido a alguien que me lo explique", "a"], ["Leo las instrucciones escritas", "r"], ["Empiezo a montarlo y voy probando", "k"]] },
  { q: "Para recordar un número de teléfono…", o: [["Me imagino los números escritos", "v"], ["Lo repito en voz alta", "a"], ["Lo apunto varias veces", "r"], ["Lo marco con los dedos o lo asocio a un gesto", "k"]] },
  { q: "En tu tiempo libre prefieres…", o: [["Ver series, vídeos o dibujar", "v"], ["Escuchar música, pódcast o hablar con amigos", "a"], ["Leer libros, artículos o escribir", "r"], ["Hacer deporte, cocinar o construir cosas", "k"]] },
  { q: "Cuando repasas para un examen, lo que más te funciona es…", o: [["Hacer mapas mentales y usar colores", "v"], ["Explicarlo en voz alta o que me pregunten", "a"], ["Hacer resúmenes y releerlos", "r"], ["Hacer ejercicios y exámenes de práctica", "k"]] },
  { q: "Si te dan indicaciones para llegar a un sitio, prefieres…", o: [["Un mapa", "v"], ["Que me lo digan", "a"], ["Las indicaciones escritas paso a paso", "r"], ["Ir y orientarme sobre la marcha", "k"]] },
  { q: "¿Qué recuerdas mejor de una clase?", o: [["Las imágenes y diapositivas", "v"], ["Lo que dijo el profe y los comentarios", "a"], ["Lo que apunté", "r"], ["Las actividades que hicimos", "k"]] },
  { q: "Al estudiar, ¿qué te distrae más?", o: [["El desorden o cosas moviéndose a la vista", "v"], ["Los ruidos y conversaciones", "a"], ["No tener los apuntes bien escritos", "r"], ["Estar mucho rato sentado sin moverme", "k"]] },
  { q: "Para aprender vocabulario de inglés…", o: [["Asocio cada palabra a una imagen", "v"], ["Las escucho y repito su pronunciación", "a"], ["Hago listas y las escribo", "r"], ["Las uso en frases o juegos", "k"]] },
  { q: "Cuando explicas algo a un amigo…", o: [["Hago un dibujo o le enseño una imagen", "v"], ["Se lo cuento hablando", "a"], ["Le paso un texto o mis apuntes", "r"], ["Se lo enseño haciéndolo", "k"]] },
  { q: "¿Cuánto tiempo aguantas concentrado sin mirar el móvil?", habit: "focus", o: [["Unos 15 minutos", 15], ["Unos 25 minutos", 25], ["Unos 45 minutos", 45], ["Más de una hora", 60]] },
  { q: "¿Qué te pasa con lo que estudias?", habit: "memory", o: [["Se me olvida a los pocos días", "forget"], ["Lo memorizo pero no lo entiendo bien", "understand"], ["Lo entiendo pero en el examen me quedo en blanco", "blank"], ["Me va bien, quiero ser más eficiente", "ok"]] },
  { q: "¿Cuál es tu mayor problema al estudiar?", habit: "problem", o: [["Me cuesta empezar / procrastino", "procrastinate"], ["Me organizo mal y todo se me junta", "organize"], ["Estudio mucho pero rindo poco", "efficiency"], ["Me pongo nervioso en los exámenes", "nerves"]] },
];

export function scoreTest(answers) {
  const c = { v: 0, a: 0, r: 0, k: 0 }; const habits = {};
  TEST.forEach((q, i) => { const a = answers[i]; if (a == null) return; const val = q.o[a][1]; if (q.habit) habits[q.habit] = val; else c[val]++; });
  const total = Object.values(c).reduce((a, b) => a + b, 0) || 1;
  const pct = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round((v / total) * 100)]));
  const sorted = Object.entries(pct).sort((a, b) => b[1] - a[1]);
  const dominant = sorted[0][1] - sorted[1][1] <= 10 ? [sorted[0][0], sorted[1][0]] : [sorted[0][0]];
  return { pct, dominant, habits };
}

export function recommendMethods(style) {
  const rec = new Set(["recall", "spaced", "practice"]); // los más respaldados por la evidencia, para todos
  const h = style?.habits || {};
  if (h.focus <= 25 || h.problem === "procrastinate") rec.add("pomodoro");
  if (h.memory === "forget") rec.add("flashcards");
  if (h.memory === "understand") rec.add("feynman");
  if (h.memory === "blank" || h.problem === "nerves") rec.add("practice").add("blurting");
  if (h.problem === "efficiency") rec.add("interleaving").add("blurting");
  for (const d of style?.dominant || []) METHODS.filter((m) => m.styles.includes(d) && m.styles.length <= 2).sort((a, b) => b.evidence - a.evidence).slice(0, 3).forEach((m) => rec.add(m.id));
  return [...rec];
}

// Elige el método para una sesión según su tipo y el estilo del usuario
export function pickMethod(kind, profile, seed = 0) {
  const chosen = (profile.methods?.length ? profile.methods : ["recall", "spaced", "pomodoro"]).map(method).filter(Boolean);
  let opts = chosen.filter((m) => m.use.includes(kind) && m.id !== "pomodoro" && m.id !== "spaced");
  if (!opts.length) opts = METHODS.filter((m) => m.use.includes(kind) && m.evidence >= 2 && m.id !== "pomodoro" && m.id !== "spaced");
  const dom = profile.style?.dominant || [];
  opts.sort((a, b) => (dom.some((d) => b.styles.includes(d)) ? 1 : 0) - (dom.some((d) => a.styles.includes(d)) ? 1 : 0) || b.evidence - a.evidence);
  return opts[seed % Math.min(opts.length, 3)];
}
