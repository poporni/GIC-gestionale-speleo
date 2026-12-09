-- =====================================================================
-- Gestionale Speleo - 002 - Primo amministratore
--
-- Prima di eseguire questo script:
--   1) Supabase > Authentication > Users > Add user > Create new user
--      (email + password; spunta "Auto Confirm User").
--   2) Sostituisci qui sotto l'email con quella appena creata.
--   3) SQL Editor > incolla > Run.
-- Dopo il primo accesso all'app, gli altri utenti si creano dalla pagina
-- Soci (sempre partendo da un socio): non servono altri script.
-- =====================================================================
insert into public.profili_utenti (user_id, ruolo)
select id, 'admin'
from auth.users
where email = 'LA-TUA-EMAIL@ESEMPIO.IT'
on conflict (user_id) do update set ruolo = 'admin';

-- Deve mostrare una riga con ruolo = admin
select u.email, p.ruolo
from public.profili_utenti p
join auth.users u on u.id = p.user_id
where p.ruolo = 'admin';

-- ---------------------------------------------------------------------
-- FACOLTATIVO, dopo aver inserito il tuo socio nella pagina Soci:
-- collega il tuo account admin al tuo socio (togli i "--" davanti).
-- ---------------------------------------------------------------------
-- update public.profili_utenti
-- set id_socio = (select id_socio from public.soci
--                 where cognome = 'IL-TUO-COGNOME' and nome = 'IL-TUO-NOME')
-- where user_id = (select id from auth.users where email = 'LA-TUA-EMAIL@ESEMPIO.IT');
