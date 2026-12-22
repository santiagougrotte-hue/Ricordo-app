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
- Parte 0 (equipo, carpetas, `mirar.py`): en curso. Las siguientes partes esperan el OK de Santi.
