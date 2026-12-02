# Apuntia · Planificador de estudio con IA

Web app gratuita y sin registro en servidores: tu perfil y tus datos se guardan en tu dispositivo. Se puede instalar como app (PWA) y funciona sin conexión.

## Funciones
- **Registro guiado**: tus datos y tu centro de estudios; asignaturas con el nombre que quieras y sus fechas de examen; tiempo disponible cada día; **test de estilo de aprendizaje** (visual, auditivo, lectura/escritura, kinestésico + hábitos); elección de métodos.
- **18 métodos de estudio explicados** (Pomodoro, repetición espaciada, recuerdo activo, Feynman, blurting, flashcards/Leitner, simulacros, práctica intercalada, mapas mentales, codificación dual, Cornell, EPL2R/SQ3R, resúmenes, explicar en voz alta, audio, palacio de la memoria, mnemotecnia, aprender haciendo). Te recomienda los tuyos según el test.
- **Calendario automático**: reparte el tiempo de cada día entre asignaturas y temas según la cercanía de cada examen, lo que falta y lo que más puntúa. Añade repasos espaciados, simulacro el día antes, el método para cada sesión y **qué apuntes estudiar**. Se puede exportar a tu calendario (.ics).
- **Subir apuntes** (PDF, fotos, texto): se dividen solos por temas y se asocian a los de la asignatura.
- **Resumen, esquema, flashcards y test** a partir de los apuntes.
- **Flashcards con repetición espaciada**, creadas desde los apuntes o de toda la asignatura.
- **😈 Profe Implacable**: profe ficticio que revisa lo que has estudiado y te dice, sin anestesia, si aprobarías.
- **🎓 Simulacro de examen real**: test + desarrollo, cronometrado, con fallos que restan opcionales, corrección y nota.
- **🧠 Explícalo de memoria**, **🎯 nota estimada hoy**, **⚡ plan de supervivencia hora a hora**.
- **🍅 Pomodoro persistente**: sigue contando aunque cierres la web o apagues la pantalla; alarma con sonido, vibración y notificación; botón para crear una alarma en el calendario del dispositivo.
- **🔎 Exámenes antiguos** de tu centro: búsquedas preparadas, búsqueda automática con IA y subida de exámenes para tus simulacros.
- **Progreso**: mapa de días de estudio, tiempo por asignatura y por método, historial de simulacros.

## IA
Funciona gratis con un motor local. Opcionalmente, con una clave de la API de Claude (en Perfil) mejora resúmenes, tests, exámenes y correcciones, y busca exámenes en internet. La clave solo se guarda en tu navegador.

## Uso
```
python3 -m http.server 8000
```
Abre http://localhost:8000. Para tenerla en internet, sube la carpeta tal cual a GitHub Pages, Netlify o Hostinger (necesita HTTPS para notificaciones e instalación).
