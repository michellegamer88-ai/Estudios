# Apuntia · Planificador de estudio con IA

Web app gratuita, sin registro, con todas las funciones desbloqueadas. Los datos se guardan en tu navegador (localStorage).

## Funciones
- **Exámenes y temario**: fecha, minutos al día, minutos por tema, estado de cada tema y cuánto puntúa.
- **¿Llegas al examen?**: compara tu ritmo real (últimos 14 días) con lo que te falta y te dice si llegas, vas justo o no llegas, y cuántos min/día necesitas.
- **Siguiente paso** y **plan de 7 días** automáticos.
- **⚡ Plan en 1 minuto**: plan de supervivencia hora a hora hasta el examen (lo que más puntúa primero, descansos, examen de prueba y dormir).
- **🧠 Explícalo de memoria**: el *Profe Exigente* corrige tu explicación: % de dominio, “Bien explicado”, “Te has dejado” y “Has confundido”.
- **🎯 ¿Qué nota sacarías HOY?** y cuántos puntos subes repasando cada apartado.
- **📝 Examen de prueba** con las preguntas de tus apuntes.
- **Temario desde una foto del índice** (OCR en el navegador).
- **Apuntes → resumen, esquema, flashcards y test** (pega texto o sube PDF / TXT / foto).
- **Flashcards con repaso espaciado**, **tests**, **Pomodoro** que registra el tiempo y **progreso** con mapa de días de estudio.
- Exportar / importar copia de seguridad.

## IA
Funciona sin conexión con un motor propio. Opcionalmente puedes pegar en *Ajustes* una clave de la API de Claude para obtener resúmenes, tests y correcciones de mayor calidad (la clave solo se guarda en tu navegador).

## Uso
Abre `index.html` con un servidor estático, por ejemplo:

```
python3 -m http.server 8000
```

y entra en http://localhost:8000. También se puede publicar tal cual en GitHub Pages, Netlify o Hostinger.
