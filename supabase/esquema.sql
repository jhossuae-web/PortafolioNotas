-- Portafolio de notas: esquema de base de datos

create table if not exists public.materias (
  id uuid primary key default gen_random_uuid(),
  docente uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null,
  sigla text,
  grupo text,
  gestion text,
  num_unidades int not null default 7,
  creado timestamptz not null default now()
);

create table if not exists public.unidades (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias(id) on delete cascade,
  numero int not null,
  momento text not null check (momento in ('1','2','F')),
  nombre text,
  unique (materia_id, numero)
);

create table if not exists public.alumnos (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias(id) on delete cascade,
  registro text not null,
  nombre text not null,
  correo text,
  unique (materia_id, registro)
);

create table if not exists public.actividades (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias(id) on delete cascade,
  unidad_id uuid references public.unidades(id) on delete cascade,
  tipo text not null check (tipo in ('control','practico','validacion','parcial1','parcial2','final')),
  nombre text not null,
  orden int not null default 1,
  publicada boolean not null default false,
  creado timestamptz not null default now()
);

create table if not exists public.notas (
  actividad_id uuid not null references public.actividades(id) on delete cascade,
  alumno_id uuid not null references public.alumnos(id) on delete cascade,
  valor numeric(5,2) check (valor >= 0 and valor <= 100),
  actualizado timestamptz not null default now(),
  primary key (actividad_id, alumno_id)
);

create index if not exists alumnos_registro_idx on public.alumnos (registro);
create index if not exists actividades_materia_idx on public.actividades (materia_id);
create index if not exists notas_alumno_idx on public.notas (alumno_id);

-- Privacidad: solo la docente dueña de cada materia puede ver y editar sus datos
alter table public.materias enable row level security;
alter table public.unidades enable row level security;
alter table public.alumnos enable row level security;
alter table public.actividades enable row level security;
alter table public.notas enable row level security;

create policy materias_docente on public.materias for all to authenticated
  using (docente = auth.uid()) with check (docente = auth.uid());

create policy unidades_docente on public.unidades for all to authenticated
  using (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()))
  with check (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()));

create policy alumnos_docente on public.alumnos for all to authenticated
  using (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()))
  with check (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()));

create policy actividades_docente on public.actividades for all to authenticated
  using (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()))
  with check (exists (select 1 from public.materias m where m.id = materia_id and m.docente = auth.uid()));

create policy notas_docente on public.notas for all to authenticated
  using (exists (select 1 from public.actividades x join public.materias m on m.id = x.materia_id
                 where x.id = actividad_id and m.docente = auth.uid()))
  with check (exists (select 1 from public.actividades x join public.materias m on m.id = x.materia_id
                      where x.id = actividad_id and m.docente = auth.uid()));

grant select, insert, update, delete on public.materias, public.unidades, public.alumnos,
  public.actividades, public.notas to authenticated;

-- Consulta del alumno: con su registro solo recibe sus propias notas publicadas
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
