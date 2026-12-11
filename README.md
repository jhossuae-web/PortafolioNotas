# Portafolio de notas

App web instalable para registrar notas por materia y que cada alumno consulte las suyas con su número de registro de la NUR.

## Páginas

1. `index.html`: vista del alumno. Ingresa su registro y ve su dashboard con notas por unidad, momentos y nota acumulada. Se actualiza sola cada 30 segundos.
2. `docente.html`: panel docente. Importar Excel, tabla de notas, carga rápida con Enter, publicar actividades y exportar a Excel.

## Cálculo

Cada unidad, por separado para controles y prácticos: 30% del promedio de esas actividades más 70% de la validación.

1. Momento 1: controles 10 pts, prácticos 10 pts (promedio de sus unidades) y parcial 1 con 15 pts.
2. Momento 2: igual, incluyendo las unidades del Momento Final, y parcial 2 con 15 pts.
3. Momento Final: examen final con 30 pts.

## Datos

Las notas viven en Supabase. El esquema está en `supabase/esquema.sql`. Solo la docente puede leer y editar; el alumno usa la función `consultar_notas`, que devuelve únicamente sus propias notas publicadas.
