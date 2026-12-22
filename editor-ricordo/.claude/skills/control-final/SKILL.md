---
name: control-final
description: Usar después de armar un video y antes de avisarle a Santi. Corre el control técnico y le pasa el video a un revisor aparte, que no editó y no conoce los motivos.
---

# Control final

El editor no se revisa a sí mismo. Revisa el subagente `control-final` (`.claude/agents/control-final.md`).

## Pasos
1. Corré `python scripts/controlar.py trabajo/<v>/edicion.json --retranscribir`. Genera `control.json` y las imágenes de `trabajo/<v>/control/`.
2. Llamá al subagente `control-final` y pasale **solo**: la ruta del video final, la ruta de `control.json` y la de la transcripción final. **No le pases** `edicion.json`, los motivos ni lo que pensabas lograr.
3. Si informa problemas: arreglalos en `edicion.json`, volvé a armar y volvé a mandarlo. Hasta **3 vueltas**.
4. Si después de 3 vueltas queda algo, no lo escondas: contáselo a Santi.
5. Al avisarle, decile qué se revisó, qué no se pudo revisar y qué tiene que mirar él.

## Lista que aplica el revisor
- Ninguna palabra cortada. Los subtítulos (desde la Parte B) dicen lo mismo que la voz.
- Segundo 0, cada corte y el final: cara encuadrada, sin cuadros negros, nada importante en las zonas de botones.
- La voz se entiende siempre (desde la Parte D, por encima de la música).
- Audio y boca sincronizados al final.
- Ningún texto en pantalla con "sin TACC", "certificado" o "apto celíacos", tampoco quemado en la imagen.
- Que no haya nada de la lista de prohibidos de `ESTILO.md`.

## Ejemplo bueno
"Vuelta 1: el revisor marcó que en el corte de 0:14 la boca queda abierta. Moví el fin del tramo 3 a 13,92. Vuelta 2: sin problemas."

## Ejemplo malo
Revisar uno mismo, con los motivos en la cabeza, y concluir "está bien" sin abrir las imágenes.
