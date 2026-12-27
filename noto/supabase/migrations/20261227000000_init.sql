-- Noto: Datenmodell und Zugriffsrechte
-- Grundregel: Tabellen sind per RLS nur für Mitglieder lesbar, geschrieben wird
-- ausschließlich über die Funktionen unten, die jede Berechtigung selbst prüfen.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color smallint not null default 0 check (color between 0 and 7)
);

create table public.folders (
  id uuid primary key,
  user_id uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create index on public.folders (user_id);

create table public.notes (
  id uuid primary key,
  owner uuid not null references public.profiles on delete cascade,
  title text not null default '',
  body text not null default '',
  -- Teil des Realtime-Kanalnamens. Wechselt, sobald jemand entfernt wird,
  -- damit eine noch offene Verbindung nichts mehr empfängt.
  chan uuid not null default gen_random_uuid(),
  last_editor uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on public.notes (owner);

create table public.note_members (
  note_id uuid not null references public.notes on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check (role in ('owner', 'edit', 'view')),
  can_invite boolean not null default false,
  favorite boolean not null default false,
  archived boolean not null default false,
  folder_id uuid references public.folders on delete set null,
  opened_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (note_id, user_id)
);
create index on public.note_members (user_id);
create index on public.note_members (folder_id);

-- Inhalt als Folge von Yjs-Änderungen. Es wird nur angehängt, nie überschrieben,
-- deshalb können gleichzeitige Änderungen einander nicht verdrängen.
create table public.note_updates (
  id bigint generated always as identity primary key,
  note_id uuid not null references public.notes on delete cascade,
  user_id uuid references public.profiles on delete set null,
  data text not null check (octet_length(data) <= 4000000),
  created_at timestamptz not null default now()
);
create index on public.note_updates (note_id, id);

create table public.note_links (
  note_id uuid primary key references public.notes on delete cascade,
  token text not null unique,
  role text not null check (role in ('view', 'edit'))
);

-- Hilfsfunktionen -----------------------------------------------------------

create function private.role_of(n uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.note_members m join public.notes o on o.id = m.note_id
  where m.note_id = n and m.user_id = (select auth.uid())
    and (o.deleted_at is null or m.role = 'owner')
$$;

create function private.shares_with_me(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.note_members a join public.note_members b using (note_id)
    where a.user_id = (select auth.uid()) and b.user_id = u)
$$;

create function private.may_invite(n uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.note_members m join public.notes o on o.id = m.note_id
    where m.note_id = n and m.user_id = (select auth.uid()) and o.deleted_at is null
      and (m.role = 'owner' or m.can_invite))
$$;

create function private.new_token() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

-- Kanäle: user:<id> | note:<id>:<chan> (nur Server sendet) | live:<id>:<chan> (Cursor)
create function private.topic_ok(topic text, writing boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare p text[] := string_to_array(topic, ':');
begin
  if p[1] = 'user' then
    return not writing and p[2] = (select auth.uid())::text;
  elsif p[1] = 'live' or (p[1] = 'note' and not writing) then
    return exists (
      select 1 from public.notes n join public.note_members m on m.note_id = n.id
      where n.id::text = p[2] and n.chan::text = p[3] and n.deleted_at is null
        and m.user_id = (select auth.uid()));
  end if;
  return false;
end $$;

create function private.ping(u uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select realtime.send('{}'::jsonb, 'changed', 'user:' || u, true)
$$;

create function private.ping_note(n uuid) returns void
language sql volatile security definer set search_path = '' as $$
  select private.ping(user_id) from public.note_members where note_id = n
$$;

revoke all on all functions in schema private from public;
grant execute on function private.role_of, private.shares_with_me, private.may_invite, private.topic_ok to authenticated;

-- RLS -----------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.notes enable row level security;
alter table public.note_members enable row level security;
alter table public.note_updates enable row level security;
alter table public.note_links enable row level security;

revoke all on public.profiles, public.folders, public.notes, public.note_members,
  public.note_updates, public.note_links from anon, authenticated;
grant select on public.profiles, public.folders, public.notes, public.note_members,
  public.note_updates, public.note_links to authenticated;

create policy read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_with_me(id));
create policy read on public.folders for select to authenticated
  using (user_id = (select auth.uid()));
create policy read on public.notes for select to authenticated
  using (private.role_of(id) is not null);
-- Favorit, Ordner und Archiv sind persönlich: nur die eigene Zeile ist lesbar.
create policy read on public.note_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy read on public.note_updates for select to authenticated
  using (private.role_of(note_id) is not null);
create policy read on public.note_links for select to authenticated
  using (private.may_invite(note_id));

create policy noto_receive on realtime.messages for select to authenticated
  using (private.topic_ok((select realtime.topic()), false));
create policy noto_send on realtime.messages for insert to authenticated
  with check (private.topic_ok((select realtime.topic()), true));

-- Profil --------------------------------------------------------------------

create function private.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, color) values (
    new.id,
    coalesce(nullif(left(trim(coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', '')), 60), ''), 'Gast'),
    floor(random() * 8)::int);
  return new;
end $$;
revoke all on function private.on_new_user from public;
create trigger noto_new_user after insert on auth.users
  for each row execute function private.on_new_user();

create function public.save_profile(p_name text, p_color int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set name = left(trim(p_name), 60), color = p_color where id = auth.uid();
  perform private.ping(u) from (
    select distinct b.user_id u from public.note_members a join public.note_members b using (note_id)
    where a.user_id = auth.uid()) s;
end $$;

create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare others uuid[];
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select array_agg(distinct b.user_id) into others
    from public.note_members a join public.note_members b using (note_id)
    where a.user_id = auth.uid() and b.user_id <> auth.uid();
  delete from auth.users where id = auth.uid();
  perform private.ping(u) from unnest(others) u;
end $$;

-- Notizen -------------------------------------------------------------------

create function public.my_notes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'me', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'folders', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.name), '[]')
                from public.folders f where f.user_id = auth.uid()),
    'notes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id, 'title', n.title, 'body', n.body, 'chan', n.chan, 'owner', n.owner,
        'created', n.created_at, 'updated', n.updated_at, 'deleted', n.deleted_at,
        'editor', n.last_editor, 'role', m.role, 'invite', m.can_invite, 'favorite', m.favorite,
        'archived', m.archived, 'folder', m.folder_id, 'opened', m.opened_at,
        'linked', exists (select 1 from public.note_links l where l.note_id = n.id),
        'people', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color,
              'role', x.role, 'invite', x.can_invite) order by x.role = 'owner' desc, x.joined_at)
            from public.note_members x join public.profiles p on p.id = x.user_id where x.note_id = n.id)
      )), '[]')
      from public.note_members m join public.notes n on n.id = m.note_id
      where m.user_id = auth.uid() and (n.deleted_at is null or m.role = 'owner')))
$$;

create function public.create_note(p_id uuid, p_folder uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  insert into public.notes (id, owner, last_editor) values (p_id, auth.uid(), auth.uid()) on conflict do nothing;
  if not found then return; end if; -- Wiederholung nach Verbindungsabbruch
  insert into public.note_members (note_id, user_id, role, folder_id, opened_at) values (p_id, auth.uid(), 'owner',
    (select id from public.folders where id = p_folder and user_id = auth.uid()), now());
  perform private.ping(auth.uid());
end $$;

create function public.load_note(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.role_of(p_id) is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (select jsonb_build_object('chan', n.chan, 'updates',
      (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'data', u.data) order by u.id), '[]')
       from public.note_updates u where u.note_id = n.id))
    from public.notes n where n.id = p_id);
end $$;

create function public.push_update(p_id uuid, p_data text, p_title text, p_body text, p_client text) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.notes; uid bigint;
begin
  if coalesce(private.role_of(p_id), '') not in ('owner', 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into old from public.notes where id = p_id for update;
  insert into public.note_updates (note_id, user_id, data) values (p_id, auth.uid(), p_data) returning id into uid;
  update public.notes set title = left(p_title, 200), body = left(p_body, 100000),
    last_editor = auth.uid(), updated_at = now() where id = p_id;
  perform realtime.send(
    jsonb_build_object('id', uid, 'client', p_client,
      'data', case when octet_length(p_data) < 100000 then p_data end),
    'update', 'note:' || p_id || ':' || old.chan, true);
  if old.title is distinct from left(p_title, 200) or left(old.body, 160) is distinct from left(p_body, 160)
     or old.last_editor is distinct from auth.uid() or old.updated_at < now() - interval '10 seconds' then
    perform private.ping_note(p_id);
  end if;
end $$;

-- Titel und Suchtext nachziehen, wenn sie nach dem Zusammenführen abweichen.
create function public.fix_text(p_id uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(private.role_of(p_id), '') not in ('owner', 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.notes set title = left(p_title, 200), body = left(p_body, 100000)
    where id = p_id and (title, body) is distinct from (left(p_title, 200), left(p_body, 100000));
  if found then perform private.ping_note(p_id); end if;
end $$;

-- Ersetzt genau die genannten Einträge durch ihre Zusammenfassung. Was
-- inzwischen dazugekommen ist, bleibt unberührt.
create function public.compact_note(p_id uuid, p_ids bigint[], p_data text) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce(private.role_of(p_id), '') not in ('owner', 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.notes where id = p_id for update;
  delete from public.note_updates where note_id = p_id and id = any(p_ids);
  get diagnostics n = row_count;
  if n <> cardinality(p_ids) then raise exception 'stale'; end if;
  insert into public.note_updates (note_id, user_id, data) values (p_id, auth.uid(), p_data);
end $$;

create function public.set_note_state(p_id uuid, p_favorite boolean default null, p_archived boolean default null,
  p_opened boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.note_members set favorite = coalesce(p_favorite, favorite), archived = coalesce(p_archived, archived),
    opened_at = case when p_opened then now() else opened_at end
    where note_id = p_id and user_id = auth.uid();
  perform private.ping(auth.uid());
end $$;

create function public.set_note_folder(p_id uuid, p_folder uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.note_members set folder_id =
      (select id from public.folders where id = p_folder and user_id = auth.uid())
    where note_id = p_id and user_id = auth.uid();
  perform private.ping(auth.uid());
end $$;

create function public.trash_note(p_id uuid, p_trashed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.notes set deleted_at = case when p_trashed then now() end, chan = gen_random_uuid()
    where id = p_id and owner = auth.uid();
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform private.ping_note(p_id);
end $$;

-- Endgültig löschen geht nur aus dem Papierkorb.
create function public.purge_note(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notes where id = p_id and owner = auth.uid() and deleted_at is not null;
  perform private.ping(auth.uid());
end $$;

create function public.save_folder(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.folders (id, user_id, name) values (p_id, auth.uid(), left(trim(p_name), 60))
    on conflict (id) do update set name = excluded.name where public.folders.user_id = auth.uid();
  perform private.ping(auth.uid());
end $$;

create function public.delete_folder(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.folders where id = p_id and user_id = auth.uid();
  perform private.ping(auth.uid());
end $$;

-- Teilen --------------------------------------------------------------------

create function public.set_link(p_id uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if private.role_of(p_id) is distinct from 'owner' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_role is null then
    delete from public.note_links where note_id = p_id;
  else
    insert into public.note_links as l (note_id, token, role) values (p_id, private.new_token(), p_role)
      on conflict (note_id) do update set role = excluded.role
      returning jsonb_build_object('token', l.token, 'role', l.role) into r;
  end if;
  perform private.ping(auth.uid());
  return r;
end $$;

create function public.set_member(p_id uuid, p_user uuid, p_role text, p_invite boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.role_of(p_id) is distinct from 'owner' or p_role not in ('view', 'edit') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.note_members set role = p_role, can_invite = p_invite
    where note_id = p_id and user_id = p_user and role <> 'owner';
  perform private.ping_note(p_id);
end $$;

create function public.remove_member(p_id uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare mine text := private.role_of(p_id);
begin
  if mine is null or (mine <> 'owner' and p_user is distinct from auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.note_members where note_id = p_id and user_id = p_user and role <> 'owner';
  if not found then return; end if;
  update public.notes set chan = gen_random_uuid() where id = p_id;
  -- Wer entfernt wurde, soll über den alten Link nicht zurückkommen.
  if mine = 'owner' then
    update public.note_links set token = private.new_token() where note_id = p_id;
  end if;
  perform private.ping(p_user);
  perform private.ping_note(p_id);
end $$;

create function public.join_note(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select k.* into l from public.note_links k join public.notes n on n.id = k.note_id
    where k.token = p_token and n.deleted_at is null;
  if not found then return null; end if;
  insert into public.note_members (note_id, user_id, role) values (l.note_id, auth.uid(), l.role) on conflict do nothing;
  if found then perform private.ping_note(l.note_id); end if;
  return l.note_id;
end $$;

-- Ansehen ohne Anmeldung: nur mit gültigem Link, ohne Teilnehmerdaten.
create function public.peek_note(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'title', n.title, 'role', l.role,
    'owner', (select name from public.profiles where id = n.owner),
    'updates', (select coalesce(jsonb_agg(u.data order by u.id), '[]') from public.note_updates u where u.note_id = n.id))
  from public.note_links l join public.notes n on n.id = l.note_id
  where l.token = p_token and n.deleted_at is null
$$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.save_profile, public.delete_account, public.my_notes, public.create_note, public.load_note,
  public.push_update, public.fix_text, public.compact_note, public.set_note_state, public.set_note_folder,
  public.trash_note, public.purge_note, public.save_folder, public.delete_folder, public.set_link,
  public.set_member, public.remove_member, public.join_note to authenticated;
grant execute on function public.peek_note to anon, authenticated;
