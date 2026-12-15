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
