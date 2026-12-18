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
