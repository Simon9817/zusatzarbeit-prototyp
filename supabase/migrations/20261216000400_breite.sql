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
