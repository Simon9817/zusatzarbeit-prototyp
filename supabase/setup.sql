-- Automatisch zusammengefügt aus supabase/migrations. Für die Einrichtung über den SQL-Editor von Supabase.
-- Nicht von Hand ändern; neu erzeugen mit: cat supabase/migrations/*.sql > supabase/setup.sql

-- Grundschema für den Prototyp "Zusatzarbeit freigeben".
-- Jede fachliche Tabelle gehört zu genau einem Betrieb (betrieb_id) und ist per
-- Row Level Security abgesichert. Status-Übergänge prüft der Anwendungscode
-- (src/lib/domain/zustaende.ts); die Datenbank prüft nur gültige Werte.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Stammdaten
-- ---------------------------------------------------------------------------

create table public.betriebe (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  gewerk text not null check (gewerk in ('elektro', 'shk', 'sonstige')),
  anschrift text,
  telefon text,
  email text,
  logo_pfad text,
  stundensatz_cent integer check (stundensatz_cent >= 0),
  pflichtfelder jsonb not null default '{"taetigkeit": true, "stunden": true, "material_abfragen": true}'::jsonb,
  aufbewahrung_tage integer not null default 730 check (aufbewahrung_tage between 30 and 3650),
  erstellt_am timestamptz not null default now()
);

-- Büro-Nutzer (Login). id = auth.users.id
create table public.nutzer (
  id uuid primary key references auth.users (id) on delete cascade,
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  name text not null,
  rolle text not null default 'buero' check (rolle in ('chef', 'buero')),
  erstellt_am timestamptz not null default now()
);
create index on public.nutzer (betrieb_id);

-- Liefert den Betrieb der angemeldeten Person. security definer, damit die
-- RLS-Regel auf "nutzer" nicht rekursiv sich selbst abfragt.
create or replace function public.aktueller_betrieb_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select n.betrieb_id from public.nutzer n where n.id = (select auth.uid())
$$;
revoke all on function public.aktueller_betrieb_id() from public;
grant execute on function public.aktueller_betrieb_id() to authenticated;

create table public.mitarbeiter (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  name text not null,
  -- Handynummer im Format E.164 ohne Leerzeichen, z. B. +4915100000001.
  telefon text not null unique,
  stundensatz_cent integer check (stundensatz_cent >= 0),
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now()
);
create index on public.mitarbeiter (betrieb_id);

create table public.kunden (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  name text not null,
  ansprechpartner text,
  telefon text,
  email text,
  anschrift text,
  erstellt_am timestamptz not null default now()
);
create index on public.kunden (betrieb_id);

create table public.baustellen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  kunde_id uuid not null references public.kunden (id) on delete cascade,
  bezeichnung text not null,
  adresse text,
  -- Weitere Namen, unter denen Monteure die Baustelle nennen ("bei Berger", "Lindenweg").
  suchbegriffe text[] not null default '{}',
  status text not null default 'aktiv' check (status in ('aktiv', 'abgeschlossen')),
  erstellt_am timestamptz not null default now()
);
create index on public.baustellen (betrieb_id);
create index on public.baustellen (kunde_id);

create table public.materialliste (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  bezeichnung text not null,
  einheit text not null,
  preis_cent integer check (preis_cent >= 0),
  erstellt_am timestamptz not null default now()
);
create index on public.materialliste (betrieb_id);

-- ---------------------------------------------------------------------------
-- Eingang
-- ---------------------------------------------------------------------------

create table public.nachrichten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  mitarbeiter_id uuid references public.mitarbeiter (id) on delete set null,
  richtung text not null check (richtung in ('eingang', 'ausgang')),
  kanal text not null check (kanal in ('simulator', 'whatsapp')),
  -- ID des Anbieters (WhatsApp-Nachrichten-ID bzw. Simulator-ID) für Dubletten-Erkennung.
  anbieter_id text not null,
  gegenstelle text not null,
  typ text not null check (typ in ('text', 'sprache', 'bild')),
  text text,
  -- Ergebnis der Spracherkennung. Darf einmalig nachgetragen werden.
  transkript text,
  transkript_quelle text,
  roh jsonb,
  empfangen_am timestamptz not null default now(),
  unique (kanal, anbieter_id)
);
create index on public.nachrichten (betrieb_id, empfangen_am desc);
create index on public.nachrichten (mitarbeiter_id, empfangen_am desc);

-- Originalnachrichten sind unveränderlich. Erlaubt ist nur, ein fehlendes
-- Transkript einmal nachzutragen.
create or replace function public.nachricht_unveraenderlich()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Löschen nur über die Löschfunktion (setzt die Session-Variable).
    if coalesce(current_setting('app.loeschen_erlaubt', true), '') <> 'ja' then
      raise exception 'Originalnachrichten dürfen nicht gelöscht werden';
    end if;
    return old;
  end if;
  if new.text is distinct from old.text
     or new.roh is distinct from old.roh
     or new.typ is distinct from old.typ
     or new.gegenstelle is distinct from old.gegenstelle
     or new.empfangen_am is distinct from old.empfangen_am
     or new.anbieter_id is distinct from old.anbieter_id
     or new.richtung is distinct from old.richtung
     or new.betrieb_id is distinct from old.betrieb_id
     or (old.transkript is not null and new.transkript is distinct from old.transkript) then
    raise exception 'Originalnachrichten sind unveränderlich';
  end if;
  return new;
end;
$$;
create trigger nachrichten_unveraenderlich
  before update or delete on public.nachrichten
  for each row execute function public.nachricht_unveraenderlich();

create table public.medien (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  nachricht_id uuid references public.nachrichten (id) on delete cascade,
  art text not null check (art in ('foto', 'sprache', 'unterschrift', 'pdf', 'logo')),
  speicher_pfad text not null,
  mime text not null,
  groesse_bytes integer,
  standort_entfernt boolean not null default false,
  erstellt_am timestamptz not null default now()
);
create index on public.medien (betrieb_id);
create index on public.medien (nachricht_id);

create table public.verarbeitung_jobs (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  nachricht_id uuid not null unique references public.nachrichten (id) on delete cascade,
  gegenstelle text not null,
  status text not null default 'offen' check (status in ('offen', 'laeuft', 'fertig', 'fehler')),
  versuche integer not null default 0,
  -- Fehlertext ohne Nachrichteninhalt.
  fehler text,
  erstellt_am timestamptz not null default now(),
  gestartet_am timestamptz,
  beendet_am timestamptz
);
create index on public.verarbeitung_jobs (gegenstelle, erstellt_am) where status in ('offen', 'laeuft', 'fehler');
create index on public.verarbeitung_jobs (betrieb_id, status);

-- Worauf der Bot bei diesem Monteur gerade eine Antwort erwartet.
create table public.gespraeche (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  mitarbeiter_id uuid not null unique references public.mitarbeiter (id) on delete cascade,
  zustand jsonb not null default '{}'::jsonb,
  aktualisiert_am timestamptz not null default now()
);
create index on public.gespraeche (betrieb_id);

-- ---------------------------------------------------------------------------
-- Inhalt
-- ---------------------------------------------------------------------------

create table public.berichte (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  baustelle_id uuid not null references public.baustellen (id) on delete cascade,
  mitarbeiter_id uuid references public.mitarbeiter (id) on delete set null,
  art text not null check (art in ('regie', 'tages')),
  datum date not null,
  status text not null default 'entwurf'
    check (status in ('entwurf', 'bestaetigt', 'unterschrieben', 'geprueft', 'uebergeben')),
  version integer not null default 0,
  taetigkeit text,
  taetigkeit_quelle_id uuid references public.nachrichten (id) on delete set null,
  taetigkeit_zitat text,
  behinderung text,
  behinderung_quelle_id uuid references public.nachrichten (id) on delete set null,
  baustelle_quelle_id uuid references public.nachrichten (id) on delete set null,
  material_keins boolean not null default false,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);
create index on public.berichte (betrieb_id, status);
create index on public.berichte (baustelle_id, datum);

create table public.bericht_nachrichten (
  bericht_id uuid not null references public.berichte (id) on delete cascade,
  nachricht_id uuid not null references public.nachrichten (id) on delete cascade,
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  primary key (bericht_id, nachricht_id)
);
create index on public.bericht_nachrichten (betrieb_id);
create index on public.bericht_nachrichten (nachricht_id);

-- Unveränderliche Kopie jeder bestätigten Fassung eines Berichts.
create table public.bericht_versionen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  bericht_id uuid not null references public.berichte (id) on delete cascade,
  version integer not null check (version >= 1),
  inhalt jsonb not null,
  -- SHA-256 über die kanonische JSON-Form von inhalt.
  hash text not null,
  erstellt_von text not null,
  grund text not null,
  erstellt_am timestamptz not null default now(),
  unique (bericht_id, version)
);
create index on public.bericht_versionen (betrieb_id);

create or replace function public.unveraenderlich()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.loeschen_erlaubt', true), '') = 'ja' then
    return old;
  end if;
  raise exception '% ist unveränderlich', tg_table_name;
end;
$$;
create trigger bericht_versionen_unveraenderlich
  before update or delete on public.bericht_versionen
  for each row execute function public.unveraenderlich();

create table public.zusatzarbeiten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  baustelle_id uuid not null references public.baustellen (id) on delete cascade,
  bericht_id uuid references public.berichte (id) on delete set null,
  mitarbeiter_id uuid references public.mitarbeiter (id) on delete set null,
  titel text not null,
  grund text,
  abrechnungsart text not null default 'nach_aufwand' check (abrechnungsart in ('nach_aufwand', 'pauschal')),
  geschaetzte_stunden numeric(6, 2) check (geschaetzte_stunden >= 0),
  geschaetztes_material text,
  status text not null default 'entwurf' check (status in (
    'entwurf', 'beim_kunden', 'freigegeben', 'abgelehnt', 'keine_antwort',
    'erledigt', 'unterschrieben', 'abrechnungsbereit', 'uebergeben')),
  -- true, wenn die Arbeit ohne vorherige Freigabe erledigt wurde. Wird nie zurückgesetzt.
  ohne_vorherige_freigabe boolean not null default false,
  quelle_nachricht_id uuid references public.nachrichten (id) on delete set null,
  quelle_zitat text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);
create index on public.zusatzarbeiten (betrieb_id, status);
create index on public.zusatzarbeiten (baustelle_id);

create table public.freigaben (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  zusatzarbeit_id uuid not null references public.zusatzarbeiten (id) on delete cascade,
  entscheidung text not null check (entscheidung in ('freigegeben', 'abgelehnt')),
  name text not null,
  kommentar text,
  -- 'vorher' = vor Beginn der Arbeit, 'nachtraeglich' = nach Erledigung.
  zeitpunkt_art text not null check (zeitpunkt_art in ('vorher', 'nachtraeglich')),
  inhalt_hash text not null,
  entschieden_am timestamptz not null default now()
);
create index on public.freigaben (betrieb_id);
create index on public.freigaben (zusatzarbeit_id);
create trigger freigaben_unveraenderlich
  before update or delete on public.freigaben
  for each row execute function public.unveraenderlich();

create table public.stunden (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  bericht_id uuid not null references public.berichte (id) on delete cascade,
  mitarbeiter_id uuid references public.mitarbeiter (id) on delete set null,
  mitarbeiter_name text,
  datum date not null,
  von time,
  bis time,
  pause_minuten integer check (pause_minuten >= 0),
  -- Vom Code berechnet, nie von der KI.
  dauer_minuten integer not null check (dauer_minuten >= 0),
  quelle_nachricht_id uuid references public.nachrichten (id) on delete set null,
  quelle_zitat text,
  unsicher boolean not null default false,
  erstellt_am timestamptz not null default now()
);
create index on public.stunden (betrieb_id, datum);
create index on public.stunden (bericht_id);

create table public.material (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  bericht_id uuid not null references public.berichte (id) on delete cascade,
  materialliste_id uuid references public.materialliste (id) on delete set null,
  bezeichnung text not null,
  menge numeric(10, 2) check (menge >= 0),
  einheit text,
  quelle_nachricht_id uuid references public.nachrichten (id) on delete set null,
  quelle_zitat text,
  unsicher boolean not null default false,
  erstellt_am timestamptz not null default now()
);
create index on public.material (betrieb_id);
create index on public.material (bericht_id);

-- ---------------------------------------------------------------------------
-- Abschluss
-- ---------------------------------------------------------------------------

create table public.unterschriften (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  bericht_id uuid not null references public.berichte (id) on delete cascade,
  bericht_version integer not null,
  version_hash text not null,
  name text not null,
  bild_pfad text,
  unterschrieben_am timestamptz not null default now(),
  foreign key (bericht_id, bericht_version) references public.bericht_versionen (bericht_id, version)
);
create index on public.unterschriften (betrieb_id);
create index on public.unterschriften (bericht_id);
create trigger unterschriften_unveraenderlich
  before update or delete on public.unterschriften
  for each row execute function public.unveraenderlich();

create table public.kundenlinks (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  -- Nur der SHA-256-Hash des Tokens wird gespeichert.
  token_hash text not null unique,
  zweck text not null check (zweck in ('freigabe', 'unterschrift')),
  zusatzarbeit_id uuid references public.zusatzarbeiten (id) on delete cascade,
  bericht_id uuid references public.berichte (id) on delete cascade,
  bericht_version integer,
  gueltig_bis timestamptz not null,
  widerrufen_am timestamptz,
  zuletzt_geoeffnet_am timestamptz,
  erstellt_am timestamptz not null default now(),
  check ((zweck = 'freigabe' and zusatzarbeit_id is not null and bericht_id is null)
      or (zweck = 'unterschrift' and bericht_id is not null and bericht_version is not null and zusatzarbeit_id is null))
);
create index on public.kundenlinks (betrieb_id);

create table public.exporte (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  art text not null check (art in ('pdf', 'csv', 'hero_csv', 'rechnungsentwurf')),
  bericht_ids uuid[] not null,
  erstellt_von uuid references public.nutzer (id) on delete set null,
  erstellt_am timestamptz not null default now()
);
create index on public.exporte (betrieb_id);

create table public.ereignisse (
  id bigint generated always as identity primary key,
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  art text not null,
  objekt_typ text not null,
  objekt_id uuid not null,
  -- Keine Nachrichteninhalte, nur Status und IDs.
  daten jsonb not null default '{}'::jsonb,
  akteur text not null,
  zeitpunkt timestamptz not null default now()
);
create index on public.ereignisse (betrieb_id, zeitpunkt desc);
create index on public.ereignisse (objekt_id);

-- ---------------------------------------------------------------------------
-- Row Level Security: jede Tabelle nur für den eigenen Betrieb.
-- Die Hintergrundverarbeitung nutzt den Service-Schlüssel und filtert im Code
-- immer nach betrieb_id (src/lib/db/mandant.ts).
-- ---------------------------------------------------------------------------

alter table public.betriebe enable row level security;
create policy betriebe_lesen on public.betriebe for select to authenticated
  using (id = (select public.aktueller_betrieb_id()));
create policy betriebe_aendern on public.betriebe for update to authenticated
  using (id = (select public.aktueller_betrieb_id()))
  with check (id = (select public.aktueller_betrieb_id()));

alter table public.nutzer enable row level security;
create policy nutzer_lesen on public.nutzer for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));

do $$
declare
  t text;
begin
  -- Voll bearbeitbare Tabellen
  foreach t in array array[
    'mitarbeiter', 'kunden', 'baustellen', 'materialliste', 'medien', 'gespraeche',
    'berichte', 'bericht_nachrichten', 'zusatzarbeiten', 'stunden', 'material',
    'kundenlinks', 'exporte'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (betrieb_id = (select public.aktueller_betrieb_id()))
         with check (betrieb_id = (select public.aktueller_betrieb_id()))',
      t || '_eigener_betrieb', t);
  end loop;

  -- Nur lesen und anlegen (Änderungen verhindern Trigger bzw. fehlende Regel)
  foreach t in array array[
    'nachrichten', 'bericht_versionen', 'freigaben', 'unterschriften', 'ereignisse', 'verarbeitung_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (betrieb_id = (select public.aktueller_betrieb_id()))',
      t || '_lesen', t);
  end loop;
end;
$$;

-- Büro darf fehlgeschlagene Verarbeitungen erneut anstoßen.
create policy verarbeitung_jobs_neu_starten on public.verarbeitung_jobs for update to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()))
  with check (betrieb_id = (select public.aktueller_betrieb_id()));

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;

-- Live-Aktualisierung der Büro-Ansicht
alter publication supabase_realtime add table
  public.nachrichten, public.berichte, public.verarbeitung_jobs, public.zusatzarbeiten,
  public.stunden, public.material;

-- Privater Speicher für Fotos, Sprachnachrichten, Unterschriften und PDFs.
-- Pfad beginnt immer mit der betrieb_id.
insert into storage.buckets (id, name, public) values ('medien', 'medien', false)
  on conflict (id) do nothing;

create policy medien_eigener_betrieb_lesen on storage.objects for select to authenticated
  using (bucket_id = 'medien' and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text);
-- Holt den nächsten Verarbeitungsauftrag und sperrt ihn.
-- Reihenfolge pro Absender: Ein Auftrag kommt erst dran, wenn kein älterer
-- Auftrag desselben Absenders offen, in Arbeit oder fehlgeschlagen ist.
-- Aufträge, die seit über 2 Minuten "laufen", gelten als abgebrochen.
create or replace function public.naechsten_job_holen()
returns setof public.verarbeitung_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.verarbeitung_jobs;
begin
  select * into j
  from public.verarbeitung_jobs v
  where (v.status = 'offen'
         or (v.status = 'laeuft' and v.gestartet_am < now() - interval '2 minutes'))
    and v.versuche < 5
    and not exists (
      select 1 from public.verarbeitung_jobs frueher
      where frueher.gegenstelle = v.gegenstelle
        and frueher.erstellt_am < v.erstellt_am
        and frueher.status in ('offen', 'laeuft', 'fehler')
    )
  order by v.erstellt_am
  limit 1
  for update skip locked;

  if not found then
    return;
  end if;

  update public.verarbeitung_jobs
     set status = 'laeuft', gestartet_am = now(), versuche = versuche + 1, fehler = null
   where id = j.id
  returning * into j;
  return next j;
end;
$$;

revoke all on function public.naechsten_job_holen() from public, anon, authenticated;
grant execute on function public.naechsten_job_holen() to service_role;

-- Löschfunktion: entfernt einen Kunden mit allen Baustellen, Nachrichten und
-- Berichten. Hebt dafür kurz den Schutz der unveränderlichen Tabellen auf.
create or replace function public.kunde_loeschen(p_kunde_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
begin
  if v_betrieb is null
     or not exists (select 1 from public.kunden where id = p_kunde_id and betrieb_id = v_betrieb) then
    raise exception 'Kunde nicht gefunden';
  end if;
  perform set_config('app.loeschen_erlaubt', 'ja', true);
  delete from public.nachrichten n
   using public.bericht_nachrichten bn, public.berichte b, public.baustellen s
   where bn.nachricht_id = n.id and bn.bericht_id = b.id and b.baustelle_id = s.id
     and s.kunde_id = p_kunde_id and n.betrieb_id = v_betrieb;
  delete from public.kunden where id = p_kunde_id and betrieb_id = v_betrieb;
  insert into public.ereignisse (betrieb_id, art, objekt_typ, objekt_id, akteur)
  values (v_betrieb, 'geloescht', 'kunde', p_kunde_id, 'buero');
end;
$$;
revoke all on function public.kunde_loeschen(uuid) from public, anon;
grant execute on function public.kunde_loeschen(uuid) to authenticated;

-- Löscht einen ganzen Betrieb (nur für Demo-Zurücksetzen, nur Service-Schlüssel).
create or replace function public.betrieb_loeschen(p_betrieb_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.loeschen_erlaubt', 'ja', true);
  delete from public.betriebe where id = p_betrieb_id;
end;
$$;
revoke all on function public.betrieb_loeschen(uuid) from public, anon, authenticated;
grant execute on function public.betrieb_loeschen(uuid) to service_role;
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
-- Etappe 4: Breite (Löschen je Baustelle, Aufbewahrung, Nummern für den Export)

-- Nummern, mit denen die Handwerkersoftware Projekte, Personen und Artikel kennt.
alter table public.baustellen add column auftragsnummer text;
alter table public.mitarbeiter add column personalnummer text;
alter table public.materialliste add column artikelnummer text;

-- Nachrichten, die zu Baustellen gehören (über Berichte und Zusatzarbeiten).
create or replace function public.nachrichten_der_baustellen(p_betrieb uuid, p_baustellen uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select bn.nachricht_id
    from public.bericht_nachrichten bn
    join public.berichte b on b.id = bn.bericht_id
   where b.betrieb_id = p_betrieb and b.baustelle_id = any (p_baustellen)
  union
  select z.quelle_nachricht_id
    from public.zusatzarbeiten z
   where z.betrieb_id = p_betrieb and z.baustelle_id = any (p_baustellen) and z.quelle_nachricht_id is not null
  union
  select unnest(z.foto_nachrichten)
    from public.zusatzarbeiten z
   where z.betrieb_id = p_betrieb and z.baustelle_id = any (p_baustellen)
$$;
revoke all on function public.nachrichten_der_baustellen(uuid, uuid[]) from public, anon, authenticated;

-- Löscht eine Baustelle mit Berichten, Zusatzarbeiten, Nachrichten und Protokoll.
-- Dateien im Speicher entfernt die App vorher (sie kennt die Pfade).
create or replace function public.baustelle_loeschen(p_baustelle_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
begin
  if v_betrieb is null
     or not exists (select 1 from public.baustellen where id = p_baustelle_id and betrieb_id = v_betrieb) then
    raise exception 'Baustelle nicht gefunden';
  end if;
  perform set_config('app.loeschen_erlaubt', 'ja', true);
  delete from public.nachrichten
   where betrieb_id = v_betrieb
     and id in (select public.nachrichten_der_baustellen(v_betrieb, array[p_baustelle_id]));
  delete from public.ereignisse e
   using public.berichte b
   where e.betrieb_id = v_betrieb and e.objekt_id = b.id and b.baustelle_id = p_baustelle_id;
  delete from public.ereignisse e
   using public.zusatzarbeiten z
   where e.betrieb_id = v_betrieb and e.objekt_id = z.id and z.baustelle_id = p_baustelle_id;
  delete from public.baustellen where id = p_baustelle_id and betrieb_id = v_betrieb;
  insert into public.ereignisse (betrieb_id, art, objekt_typ, objekt_id, akteur)
  values (v_betrieb, 'geloescht', 'baustelle', p_baustelle_id, 'buero');
end;
$$;
revoke all on function public.baustelle_loeschen(uuid) from public, anon;
grant execute on function public.baustelle_loeschen(uuid) to authenticated;

-- Kunde löschen: jetzt auch Nachrichten der Zusatzarbeiten und das Protokoll.
create or replace function public.kunde_loeschen(p_kunde_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
  v_baustellen uuid[];
begin
  if v_betrieb is null
     or not exists (select 1 from public.kunden where id = p_kunde_id and betrieb_id = v_betrieb) then
    raise exception 'Kunde nicht gefunden';
  end if;
  select coalesce(array_agg(id), '{}') into v_baustellen
    from public.baustellen where kunde_id = p_kunde_id and betrieb_id = v_betrieb;
  perform set_config('app.loeschen_erlaubt', 'ja', true);
  delete from public.nachrichten
   where betrieb_id = v_betrieb
     and id in (select public.nachrichten_der_baustellen(v_betrieb, v_baustellen));
  delete from public.ereignisse e
   using public.berichte b
   where e.betrieb_id = v_betrieb and e.objekt_id = b.id and b.baustelle_id = any (v_baustellen);
  delete from public.ereignisse e
   using public.zusatzarbeiten z
   where e.betrieb_id = v_betrieb and e.objekt_id = z.id and z.baustelle_id = any (v_baustellen);
  delete from public.kunden where id = p_kunde_id and betrieb_id = v_betrieb;
  insert into public.ereignisse (betrieb_id, art, objekt_typ, objekt_id, akteur)
  values (v_betrieb, 'geloescht', 'kunde', p_kunde_id, 'buero');
end;
$$;

-- Aufbewahrung: entfernt Berichte, Zusatzarbeiten und Nachrichten, die älter als
-- die eingestellte Frist sind. Nur mit Service-Schlüssel aufrufbar.
create or replace function public.aufbewahrung_anwenden(p_betrieb_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tage integer;
  v_grenze timestamptz;
  v_anzahl integer := 0;
  n integer;
begin
  select aufbewahrung_tage into v_tage from public.betriebe where id = p_betrieb_id;
  if v_tage is null then
    return 0;
  end if;
  v_grenze := now() - make_interval(days => v_tage);
  perform set_config('app.loeschen_erlaubt', 'ja', true);
  delete from public.berichte where betrieb_id = p_betrieb_id and datum < v_grenze::date;
  get diagnostics n = row_count; v_anzahl := v_anzahl + n;
  delete from public.zusatzarbeiten where betrieb_id = p_betrieb_id and erstellt_am < v_grenze;
  get diagnostics n = row_count; v_anzahl := v_anzahl + n;
  delete from public.nachrichten where betrieb_id = p_betrieb_id and empfangen_am < v_grenze;
  get diagnostics n = row_count; v_anzahl := v_anzahl + n;
  delete from public.ereignisse where betrieb_id = p_betrieb_id and zeitpunkt < v_grenze;
  return v_anzahl;
end;
$$;
revoke all on function public.aufbewahrung_anwenden(uuid) from public, anon, authenticated;
grant execute on function public.aufbewahrung_anwenden(uuid) to service_role;
-- Etappe "Rest": Minuten-Job für liegengebliebene Aufträge und Fristen.
--
-- Ablauf: pg_cron ruft jede Minute public.weckruf_senden() auf. Die Funktion legt
-- einen Einmal-Code an (nur als Hash gespeichert) und ruft per pg_net die App unter
-- <app_url>/api/verarbeitung/weckruf auf. Die App prüft den Code gegen die Datenbank.
-- So braucht die Datenbank keinen geheimen Schlüssel der App.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Frist, nach der eine offene Freigabe als "keine Antwort" gilt (0 = aus).
alter table public.betriebe
  add column if not exists freigabe_frist_stunden integer not null default 4
  check (freigabe_frist_stunden between 0 and 168);

-- Einstellungen für den Zeitplan. Nur für den Dienst, nicht für angemeldete Nutzer.
create table if not exists public.system_einstellungen (
  schluessel text primary key,
  wert text not null
);
alter table public.system_einstellungen enable row level security;
revoke all on public.system_einstellungen from anon, authenticated;

create table if not exists public.weckrufe (
  code_hash text primary key,
  erstellt_am timestamptz not null default now()
);
alter table public.weckrufe enable row level security;
revoke all on public.weckrufe from anon, authenticated;

create or replace function public.weckruf_senden()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_code text;
begin
  select wert into v_url from public.system_einstellungen where schluessel = 'app_url';
  if v_url is null or v_url = '' then
    return;
  end if;
  delete from public.weckrufe where erstellt_am < now() - interval '10 minutes';
  v_code := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.weckrufe (code_hash) values (encode(extensions.digest(v_code, 'sha256'), 'hex'));
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/verarbeitung/weckruf',
    body := jsonb_build_object('code', v_code),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 5000
  );
end;
$$;
revoke all on function public.weckruf_senden() from public, anon, authenticated;

-- Löst einen Einmal-Code ein. true, wenn er gültig war (höchstens 5 Minuten alt).
create or replace function public.weckruf_einloesen(p_code_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_anzahl integer;
begin
  delete from public.weckrufe where code_hash = p_code_hash and erstellt_am > now() - interval '5 minutes';
  get diagnostics v_anzahl = row_count;
  return v_anzahl > 0;
end;
$$;
revoke all on function public.weckruf_einloesen(text) from public, anon, authenticated;
grant execute on function public.weckruf_einloesen(text) to service_role;

-- Jede Minute. Ohne eingetragene app_url passiert nichts.
select cron.unschedule(jobid) from cron.job where jobname = 'regiebuch-weckruf';
select cron.schedule('regiebuch-weckruf', '* * * * *', 'select public.weckruf_senden()');
