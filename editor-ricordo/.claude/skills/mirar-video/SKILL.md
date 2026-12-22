---
name: mirar-video
description: Usar antes de cualquier decisión de edición, para ver un crudo, una toma de producto o un video terminado con hojas de fotogramas, lupa, cortes, vista de celular y onda de audio.
---

# Mirar un video

No podés reproducir video. Mirás imágenes. **No decidas nada sobre una imagen que no abriste.**

## Cuándo
- Antes de decidir tramos, tomas o encuadre de cualquier crudo.
- Al indexar tomas de `producto/`.
- Al revisar un corte dudoso o el video terminado.

## Pasos
1. Crudo nuevo: `python scripts/mirar.py hoja trabajo/<v>/prep.mkv` y abrí la imagen con Read.
2. Si hay voz: `python scripts/mirar.py onda trabajo/<v>/prep.mkv --palabras trabajo/<v>/transcripcion.json`. Mirá dónde están los silencios (gris) y si hay golpes o ruido.
3. Momento dudoso (boca a medio abrir, gesto, parpadeo, error): `python scripts/mirar.py lupa ... --t <seg>`. Son 8 cuadros seguidos, a 1/30 s cada uno.
4. Video terminado: `cortes` (cuadro antes y después de cada corte) y `celular` (zonas que tapan los botones de Instagram y TikTok).
5. Escribí lo que viste con tiempos concretos ("0:04 Santi mira para abajo"), no impresiones generales.

## Reglas
- Si una vista falla o no la abriste, decilo: "no pude revisar X".
- La hoja general muestra un cuadro por segundo. Lo que pasa entre cuadros no se ve: para un corte, siempre usá la lupa.
- El texto quemado en la imagen no aparece en la transcripción. Leelo en los fotogramas (por ejemplo, un "sin TACC" escrito).

## Ejemplo bueno
"Abrí la lupa en 12,40. En el cuadro +1 Santi ya cierra la boca después de 'casa', así que corto en 12,47, no en 12,40."

## Ejemplo malo
"El corte en 12,40 debería estar bien." (sin abrir ninguna imagen)
