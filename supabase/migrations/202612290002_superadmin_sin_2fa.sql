-- Superadmin sin 2FA para cuentas marcadas (pedido de la usuaria 2026-12-29: la cuenta de indicadores ve
-- toda la matriz sin 2FA). perfiles.sin_2fa solo se cambia desde el SQL Editor (perfiles no tiene permisos
-- de escritura para usuarios). Los demás superadmins siguen exigiendo 2FA.
-- sesion_con_2fa() es la única puerta del 2FA (mi_gestion, matriz_lector/editor, carga real): ahora
-- responde true también para una cuenta exenta.

alter table public.perfiles add column sin_2fa boolean not null default false;

create or replace function public.sesion_con_2fa() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      or coalesce((select p.sin_2fa from public.perfiles p where p.id = (select auth.uid())), false);
$$;
revoke all on function public.sesion_con_2fa() from public, anon;
grant execute on function public.sesion_con_2fa() to authenticated;
