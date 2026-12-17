-- Pendientes — esquema de base de datos
-- Pegar entero en Supabase → SQL Editor → Run.


-- ─────────────────────────────────────────────
-- Proyectos (y componentes: un proyecto con parent_id)
-- ─────────────────────────────────────────────
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  area        text not null check (area in ('work', 'personal')),
  parent_id   uuid references public.projects(id) on delete cascade,
  notes       text not null default '',
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists projects_user_idx on public.projects(user_id);
create index if not exists projects_parent_idx on public.projects(parent_id);

-- ─────────────────────────────────────────────
-- Pendientes (y subtareas: un pendiente con parent_task_id)
-- priority: 1 = alta, 2 = media, 3 = baja
-- area: se usa cuando el pendiente no tiene proyecto (bandeja de entrada)
-- ─────────────────────────────────────────────
create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id      uuid references public.projects(id) on delete set null,
  parent_task_id  uuid references public.tasks(id) on delete cascade,
  area            text check (area in ('work', 'personal')),
  title           text not null check (length(trim(title)) > 0),
  notes           text not null default '',
  priority        smallint not null default 2 check (priority between 1 and 3),
  due_date        date,
  done            boolean not null default false,
  done_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists tasks_user_idx on public.tasks(user_id);
create index if not exists tasks_project_idx on public.tasks(project_id);
create index if not exists tasks_parent_idx on public.tasks(parent_task_id);

-- ─────────────────────────────────────────────
-- Comentarios (historial de novedades de un pendiente)
-- ─────────────────────────────────────────────
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id     uuid not null references public.tasks(id) on delete cascade,
  body        text not null check (length(trim(body)) > 0),
  source      text not null default 'app' check (source in ('app', 'claude')),
  created_at  timestamptz not null default now()
);
create index if not exists comments_task_idx on public.comments(task_id);

-- updated_at / done_at automáticos
create or replace function public.tasks_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.done and (old.done is distinct from true) then
    new.done_at := now();
  elsif not new.done then
    new.done_at := null;
  end if;
  return new;
end $$;

drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks
for each row execute function public.tasks_touch();

-- ─────────────────────────────────────────────
-- Seguridad: cada usuario ve y toca solo lo suyo
-- ─────────────────────────────────────────────
alter table public.projects enable row level security;
alter table public.tasks    enable row level security;
alter table public.comments enable row level security;

drop policy if exists "own projects" on public.projects;
create policy "own projects" on public.projects
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own tasks" on public.tasks;
create policy "own tasks" on public.tasks
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own comments" on public.comments;
create policy "own comments" on public.comments
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Permisos de la API (RLS sigue limitando a cada usuario a lo suyo)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.projects, public.tasks, public.comments to authenticated;
grant all on public.projects, public.tasks, public.comments to service_role;
