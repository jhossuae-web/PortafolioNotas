-- Migración 2: medalla del Top 3 y contador de visitas
-- Se puede ejecutar más de una vez sin problema.

-- 1) Puesto del alumno (1, 2 o 3). Lo calcula el panel docente al publicar.
alter table public.alumnos add column if not exists puesto smallint;
alter table public.alumnos drop constraint if exists alumnos_puesto_check;
alter table public.alumnos add constraint alumnos_puesto_check check (puesto is null or puesto between 1 and 3);

-- 2) Visitas: una fila por registro consultado en cada materia donde está inscrito
create table if not exists public.visitas (
  id bigint generated always as identity primary key,
  materia_id uuid not null references public.materias(id) on delete cascade,
  registro text not null,
  creado timestamptz not null default now()
);
create index if not exists visitas_materia_idx on public.visitas (materia_id, creado desc);

alter table public.visitas enable row level security;
drop policy if exists visitas_ver on public.visitas;
drop policy if exists visitas_borrar on public.visitas;
create policy visitas_ver on public.visitas for select to authenticated
  using (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()));
create policy visitas_borrar on public.visitas for delete to authenticated
  using (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()));
grant select, delete on public.visitas to authenticated;

-- Los alumnos no leen ni escriben la tabla directamente: solo llaman a esta función.
-- Solo cuenta registros que existen y no repite la misma visita en 30 minutos.
create or replace function public.registrar_visita(p_registro text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.visitas (materia_id, registro)
  select a.materia_id, a.registro
  from public.alumnos a
  where a.registro = trim(p_registro)
    and not exists (
      select 1 from public.visitas v
      where v.materia_id = a.materia_id and v.registro = a.registro
        and v.creado > now() - interval '30 minutes'
    );
$$;
revoke all on function public.registrar_visita(text) from public;
grant execute on function public.registrar_visita(text) to anon, authenticated;

-- 3) La consulta del alumno ahora también devuelve su propio puesto
create or replace function public.consultar_notas(p_registro text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'materia', jsonb_build_object('id', m.id, 'nombre', m.nombre, 'sigla', m.sigla,
                                  'grupo', m.grupo, 'gestion', m.gestion, 'num_unidades', m.num_unidades),
    'alumno', a.nombre,
    'puesto', a.puesto,
    'unidades', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'numero', u.numero,
                   'momento', u.momento, 'nombre', u.nombre) order by u.numero), '[]'::jsonb)
                 from public.unidades u where u.materia_id = m.id),
    'actividades', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'unidad_id', x.unidad_id,
                      'tipo', x.tipo, 'nombre', x.nombre, 'orden', x.orden, 'valor', n.valor)
                      order by x.orden), '[]'::jsonb)
                    from public.actividades x
                    left join public.notas n on n.actividad_id = x.id and n.alumno_id = a.id
                    where x.materia_id = m.id and x.publicada)
  )), '[]'::jsonb)
  from public.alumnos a
  join public.materias m on m.id = a.materia_id
  where a.registro = trim(p_registro);
$$;
revoke all on function public.consultar_notas(text) from public;
grant execute on function public.consultar_notas(text) to anon, authenticated;
