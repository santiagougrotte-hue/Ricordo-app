---
name: cortar-organico
description: Usar al decidir los tramos de edicion.json de un video hablado: dónde cortar, qué pausas dejar, cuándo usar zoom y cómo encuadrar la cara.
---

# Cortar orgánico

Tiene que parecer editado a mano por alguien con criterio, no por una plantilla. Reglas generales en `ESTILO.md`.

## Pasos
1. Leé `transcripcion.txt` (frases, pausas y palabras dudosas) y el guion de `guiones/`.
2. Primer tramo: arranca con Santi ya hablando o con comida en movimiento. Nada de "hola, ¿cómo están?" ni silencio inicial.
3. Para cada frase que queda, fijá los bordes con los tiempos de las palabras:
   - inicio: unos **0,05 a 0,12 s antes** de la primera palabra (que no se coma el ataque).
   - fin: unos **0,10 a 0,25 s después** de la última palabra (que respire).
4. Pausas entre frases: variá. Sacá las de más de 0,7 s, pero dejá alguna de 0,3 a 0,6 s donde tenga intención (antes de un dato, después de una pregunta). **Nunca todas iguales.**
5. Muletillas: sacá las repetidas ("este... este..."). Dejá algún "eh" o "bueno" que suene a él.
6. Encuadre: corré `python scripts/encuadre.py trabajo/<v>/prep.mkv` y usá su `centro_sugerido` en `encuadre.centro`. Si es horizontal, el recorte 9:16 sale de ahí. Confirmalo mirando la hoja.
7. Zoom (`"zoom": 1.05` a `1.15` en el tramo): solo para tapar un salto entre dos tramos con la cabeza en otra posición, o para remarcar una idea. No en todos los cortes. Alterná con tramos sin zoom.
8. Escribí `edicion.json` (formato en `scripts/armar.py`), con un motivo corto en cada tramo.
9. Antes de armar, mostrale a Santi el plan: duración, frase de arranque, qué sacaste.

## Reglas
- Nunca cortes dentro de una palabra: `armar.py` se niega a armar si pasa. Si Whisper se equivocó con los tiempos, revisá con la lupa y la onda, y recién ahí usá `"forzar": true` con el motivo.
- No cambies el sentido de lo que dice al reordenar o sacar frases.
- Hablado: 30 a 45 s. Si sobra, sacá ideas enteras, no aceleres.
- Si dice "sin TACC", "certificado" o "apto celíacos", avisale antes de exportar.

## Ejemplo bueno
```json
{"inicio": 3.84, "fin": 7.31, "motivo": "'Esta es la lasaña que más me vuelven a pedir'. 0,08 s de aire antes; corto la pausa larga de después"},
{"inicio": 8.95, "fin": 12.60, "motivo": "ragú. Zoom para tapar que movió la cabeza", "zoom": 1.08}
```

## Ejemplo malo
Todos los tramos con exactamente 0,2 s de margen, zoom en cada corte y el video arrancando con "Hola, ¿cómo andan? Bueno, hoy...".
