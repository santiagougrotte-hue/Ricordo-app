# Editor de videos de Ricordo

Santi (Ricordo, pastas caseras en Gutiérrez) se graba y deja los crudos acá. Claude es el editor:
los scripts hacen lo técnico, Claude decide qué toma va, dónde cortar y qué mostrar.

## Reglas de trabajo
- No usar la API de Anthropic. No gastar créditos de ningún servicio sin preguntar.
- `crudos/` no se toca nunca: se trabaja sobre copias en `trabajo/`.
- **No decidir nada sobre una imagen que no se abrió.** Si algo no se pudo mirar, decirlo.
- Estilo y reglas de contenido: `ESTILO.md`. Guiones: `guiones/`.
- Cardboard y VideoDB suben videos a internet: antes de usarlos, decir qué archivo, para qué y qué gasta, y esperar el OK.
- Windsor.ai es solo lectura: no publicar, responder ni borrar nada.

## Carpetas
- `crudos/AAAA-MM-DD/`: lo que grabó ese día. `producto/`: tomas de comida (con `indice.json`).
- `sonidos/`, `musica/`: con su licencia en `LICENCIAS.md`.
- `trabajo/<video>/`: transcripción, fotogramas y `edicion.json`. `trabajo/mirar/`: imágenes de revisión.
- `listos/`: videos exportados.

## Mirar un video
`python scripts/mirar.py hoja|lupa|cortes|celular|onda VIDEO` (ver `--help`).

## Estado
- Parte 0: hecha en la nube; falta revisar el equipo e instalar en la PC de Santi.
- Parte A (cortes, encuadre, exportación): probada con un video real (IMG_7706, 2026-12-28) y Whisper small en la nube. Falta que Santi la escuche y la pruebe en su PC.
- Los cortes entre tomas habladas se notan como saltos: el zoom alternado de 8% ayuda poco. Se tapan con tomas de producto (Parte C).
- Las siguientes partes esperan el OK de Santi.

## Flujo (Parte A)
1. `python scripts/preparar.py crudos/AAAA-MM-DD`
2. `python scripts/transcribir.py trabajo/<v>/prep.mkv --modelo medium`
3. `python scripts/encuadre.py trabajo/<v>/prep.mkv` + skill `mirar-video`
4. Skills `elegir-tomas` y `cortar-organico` → `trabajo/<v>/edicion.json`; mostrar el plan a Santi
5. `python scripts/armar.py trabajo/<v>/edicion.json`
6. Skill `control-final` (subagente `control-final`, hasta 3 vueltas) y recién ahí avisar
