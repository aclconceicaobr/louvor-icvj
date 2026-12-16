-- Link do Cifra Club em cada música (2026-12-16)
-- O app e o painel mostram o botão "Cifra Club", que abre a página da música já no tom do culto.
-- Guardamos só o endereço da página; a cifra continua no Cifra Club.
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.

alter table public.songs add column if not exists cifraclub_url text;

alter table public.songs drop constraint if exists songs_cifraclub_url_check;
alter table public.songs add constraint songs_cifraclub_url_check
  check (cifraclub_url is null or (cifraclub_url ~* '^https://([a-z0-9-]+\.)?cifraclub\.com(\.br)?/' and length(cifraclub_url) <= 500));

-- avisa a API (PostgREST) da coluna nova
notify pgrst, 'reload schema';
