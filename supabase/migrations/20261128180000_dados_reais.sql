-- RioWay: real data. Loaded by scripts/ingest-supabase.mjs from the Prefeitura's open data portal
-- (data.rio, ArcGIS) and from the organizers' GPS files (SMTR). Public read, no public write.

create table if not exists public.bairros (
  codbairro integer primary key,
  nome text not null,
  ra text,
  ap text,
  regiao text not null,
  area_km2 real not null,
  populacao integer not null,
  domicilios integer not null,
  renda_media real,
  lng double precision not null,
  lat double precision not null,
  contorno jsonb not null
);
comment on table public.bairros is 'Censo 2022 por bairro (IBGE, via data.rio): população, domicílios, renda e contorno simplificado.';

create table if not exists public.paradas (
  stop_id text primary key,
  nome text,
  lng double precision not null,
  lat double precision not null,
  codbairro integer references public.bairros (codbairro)
);
comment on table public.paradas is 'Pontos de parada da rede de ônibus SPPO (SMTR, via data.rio).';
create index if not exists paradas_codbairro on public.paradas (codbairro);

create table if not exists public.servicos_onibus (
  id integer primary key,
  servico text not null,
  destino text,
  direcao text,
  tipo_dia text,
  extensao_m real,
  consorcio text,
  tipo_rota text,
  descricao text
);
comment on table public.servicos_onibus is 'Itinerários de serviços de ônibus regulares (SMTR, via data.rio), sem a geometria.';

create table if not exists public.garagens (
  id integer primary key,
  operador text not null,
  endereco text,
  bairro text,
  lng double precision not null,
  lat double precision not null
);
comment on table public.garagens is 'Garagens de operadores do SPPO em 2021 (data.rio).';

create table if not exists public.oferta_bairro (
  codbairro integer primary key references public.bairros (codbairro),
  paradas integer not null,
  linhas integer not null,
  veiculos_gps real not null,
  veiculos_pico integer not null,
  velocidade_kmh real,
  janela text not null
);
comment on table public.oferta_bairro is 'Oferta de ônibus por bairro: paradas e linhas (data.rio) e frota observada no GPS da SMTR (conjunto do Builders Day).';

create table if not exists public.replay_frames (
  seq integer primary key,
  t bigint not null,
  veiculos jsonb not null
);
comment on table public.replay_frames is 'GPS real da SMTR (sábado 21/11/2026, conjunto do Builders Day) em quadros de 20 s, para a simulação da visão civil. veiculos: [id, linha, lng, lat, kmh, rumo, idade_s].';

create or replace view public.alocacao_bairro with (security_invoker = on) as
select
  b.codbairro, b.nome, b.ra, b.ap, b.regiao, b.area_km2, b.populacao, b.domicilios, b.renda_media,
  b.lng, b.lat, b.contorno,
  coalesce(o.paradas, 0) as paradas,
  coalesce(o.linhas, 0) as linhas,
  coalesce(o.veiculos_gps, 0) as veiculos_gps,
  coalesce(o.veiculos_pico, 0) as veiculos_pico,
  o.velocidade_kmh
from public.bairros b
left join public.oferta_bairro o using (codbairro);

alter table public.bairros enable row level security;
alter table public.paradas enable row level security;
alter table public.servicos_onibus enable row level security;
alter table public.garagens enable row level security;
alter table public.oferta_bairro enable row level security;
alter table public.replay_frames enable row level security;

create policy "leitura publica" on public.bairros for select to anon, authenticated using (true);
create policy "leitura publica" on public.paradas for select to anon, authenticated using (true);
create policy "leitura publica" on public.servicos_onibus for select to anon, authenticated using (true);
create policy "leitura publica" on public.garagens for select to anon, authenticated using (true);
create policy "leitura publica" on public.oferta_bairro for select to anon, authenticated using (true);
create policy "leitura publica" on public.replay_frames for select to anon, authenticated using (true);

grant select on public.alocacao_bairro to anon, authenticated;
