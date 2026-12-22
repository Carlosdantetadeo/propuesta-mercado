-- Permite mas de un superadmin de Gestion (decision de la usuaria 2026-12-22: un asesor
-- pasa a ser 2.o superadmin de la matriz). Antes solo podia haber UNO (indice unico parcial).
-- Las demas reglas siguen igual:
--   * acceso_gestion solo se asigna desde el SQL Editor de Supabase (no desde la app).
--   * Un superadmin solo lee y modifica la matriz CON 2FA; sin 2FA opera como 'comercial'.
--   * Todo cambio queda en matriz_auditoria con el actor_id de quien lo hizo.
drop index if exists public.perfiles_un_solo_superadmin;
