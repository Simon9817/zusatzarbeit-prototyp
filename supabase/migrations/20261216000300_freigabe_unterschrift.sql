-- Etappe 3: Freigabe und Unterschrift
alter table public.zusatzarbeiten add column stundensatz_cent integer check (stundensatz_cent >= 0);
alter table public.zusatzarbeiten add column freigabe_angefragt_am timestamptz;

alter publication supabase_realtime add table public.unterschriften, public.freigaben, public.kundenlinks;

-- Eine Unterschrift je Berichtsversion
create unique index unterschriften_eine_je_version on public.unterschriften (bericht_id, bericht_version);
-- Eine Entscheidung je Zusatzarbeit und Zeitpunkt-Art
create unique index freigaben_eine_je_art on public.freigaben (zusatzarbeit_id, zeitpunkt_art);

-- Fotos, die der Monteur zur Zusatzarbeit geschickt hat (Verweis auf die Originalnachrichten).
alter table public.zusatzarbeiten add column foto_nachrichten uuid[] not null default '{}';

-- "Ohne vorherige Freigabe" bleibt dauerhaft sichtbar: einmal gesetzt, nie zurück.
create function public.ohne_freigabe_bleibt() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ohne_vorherige_freigabe and not new.ohne_vorherige_freigabe then
    raise exception 'ohne_vorherige_freigabe kann nicht zurückgesetzt werden';
  end if;
  return new;
end;
$$;
create trigger zusatzarbeiten_ohne_freigabe_bleibt
  before update on public.zusatzarbeiten
  for each row execute function public.ohne_freigabe_bleibt();
