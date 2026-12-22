-- =====================================================================
-- DATI DI DIMOSTRAZIONE (tutti inventati)
-- Da eseguire SOLO su un progetto Supabase creato per la demo, dopo
-- 001_installazione.sql e 002_primo_admin.sql.
-- Crea: ~24 soci, 2 magazzinieri, tipologie e articoli, carichi, ~70 attivita'
-- degli ultimi 14 mesi, 4 progetti con uscite, materiale consegnato e
-- riconsegnato, qualche voce di pianificazione.
-- Le date sono relative a oggi: rieseguendo azzera_demo.sql + questo file
-- la demo torna "fresca". Nomi, email e telefoni sono fittizi.
-- =====================================================================
create or replace function public.demo_carica() returns void
language plpgsql security definer set search_path = public, pg_temp
as $demo$
declare
  nomi text[] := array['Luca','Marta','Paolo','Giulia','Andrea','Sara','Matteo','Elena','Davide','Chiara','Marco','Laura','Simone','Anna','Giorgio','Francesca','Stefano','Valentina','Riccardo','Silvia','Fabio','Irene','Nicola','Elisa'];
  cognomi text[] := array['Bianchi','Conti','Ferri','Galli','Marini','Neri','Orsini','Pellegrini','Riva','Sala','Testa','Vitali','Zanetti','Bellini','Caruso','Donati','Fabbri','Gentile','Leone','Monti','Palumbo','Rinaldi','Serra','Villa'];
  luoghi text[] := array['Abisso Fantasma','Grotta dei Tre Camini','Buco della Volpe','Grotta del Torrente','Pozzo delle Nebbie','Grotta Azzurra','Abisso del Larice','Grotta della Sorgente','Inghiottitoio di Valle','Grotta del Camoscio','Buco del Vento','Grotta dei Cristalli'];
  tipi_att text[] := array['Accompagnamento','Battuta di zona','Esplorazione/scavo','Fotografia','Gita Sezionale','Palestra','Ricerca scientifica','Rilievo','Uscita ricreativa'];
  tipi_prog text[] := array['Esplorazione/scavo','Rilievo','Ricerca scientifica','Corso'];
  ospiti text[] := array['Tommaso Greco','Ilaria Fontana','Pietro Longo','Beatrice Costa','Enrico Mariani','Sofia Bruno'];
  i int; j int; n int; k int;
  id_s int[]; id_m int[];
  part int[]; osp text[];
  v_id text; v_tr text; v_art text; v_dt date;
  arts text[]; art_q int[];
  v_prog text[];
  qta int;
begin
  if exists (select 1 from public.soci) then
    raise exception 'Il database contiene gia'' dei soci: esegui prima azzera_demo.sql (solo su un progetto di demo!)';
  end if;
  perform setseed(0.42);

  -- soci -----------------------------------------------------------
  for i in 1..24 loop
    insert into public.soci(nome, cognome, anno_di_associazione, attivo)
    values (nomi[i], cognomi[i], 2006 + (random()*19)::int, i <= 21)
    returning id_socio into n;
    id_s := id_s || n;
    insert into public.soci_riservati(id_socio, email, numero_telefono, data_di_nascita)
    values (n, lower(nomi[i]||'.'||cognomi[i])||'@example.org', '000 000'||lpad(i::text,4,'0'), date '1965-01-01' + (random()*13000)::int);
  end loop;
  -- i soci non attivi hanno un periodo chiuso
  update public.soci_periodi_attivita set anno_fine = anno_inizio + 1
   where id_socio in (id_s[22], id_s[23], id_s[24]) and anno_fine is null;

  -- magazzinieri -----------------------------------------------------
  insert into public.magazzinieri(id_socio) values (id_s[2]), (id_s[5]);
  select array_agg(id_magazziniere order by id_magazziniere) into id_m from public.magazzinieri;

  -- tipologie e articoli ---------------------------------------------
  insert into public.tipologia_materiale(codice_tipologia, tipologia) values
    ('CRDSTT','Corda statica'),('MSCALL','Moschettone alluminio'),('NCRACC','Ancoraggio acciaio'),
    ('DPICSC','Casco'),('DPIMBR','Imbrago'),('DPIDSC','Discensore')
  on conflict do nothing;

  for i in 1..10 loop
    v_art := 'CRDSTT'||(2020+i%6)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione, lunghezza_corda)
    values (v_art,'CRDSTT',(array['Corda Alfa','Corda Beta','Corda Gamma'])[1+i%3],'Statica 10 mm',2020+i%6,(array[20,30,40,50,60,80,100])[1+i%7]);
    arts := arts || v_art;
  end loop;
  for i in 1..12 loop
    v_art := 'MSCALL'||(2021+i%5)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione, forma_moschettone, sicura_moschettone)
    values (v_art,'MSCALL','Moschettoni Delta','Modello '||i,2021+i%5,(array['Asimmetrico (D)','Simmetrico (ovale)','HMS (pera)','Falsamaglia'])[1+i%4], i%2=0);
    arts := arts || v_art;
  end loop;
  for i in 1..8 loop
    v_art := 'NCRACC'||(2022+i%4)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione, tipo_ancoraggio)
    values (v_art,'NCRACC','Ancoraggi Epsilon','Mod. '||i,2022+i%4,(array['Vrillee','Coudee','Anello'])[1+i%3]);
    arts := arts || v_art;
  end loop;
  for i in 1..4 loop
    v_art := 'DPICSC'||(2022+i%3)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione)
    values (v_art,'DPICSC','Caschi Zeta','Speleo '||i,2022+i%3);
    arts := arts || v_art;
  end loop;
  for i in 1..4 loop
    v_art := 'DPIMBR'||(2021+i%4)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione)
    values (v_art,'DPIMBR','Imbraghi Eta','Torso '||i,2021+i%4);
    arts := arts || v_art;
  end loop;
  for i in 1..3 loop
    v_art := 'DPIDSC'||(2022+i%3)||lpad(i::text,3,'0');
    insert into public.materiale(codice_articolo, codice_tipologia, marca, modello, anno_fabbricazione)
    values (v_art,'DPIDSC','Discensori Theta','Autobloccante '||i,2022+i%3);
    arts := arts || v_art;
  end loop;

  -- carichi: ogni articolo entra in magazzino con 6-10 pezzi
  for i in 1..array_length(arts,1) loop
    insert into public.carico_scarico_magazzino(carico_scarico, codice_articolo, pezzi_nuovi, data_carico)
    values ('Carico', arts[i], 6 + (random()*4)::int, current_date - 500 - (random()*400)::int);
  end loop;
  -- qualche scarico per rottamazione
  for i in 1..5 loop
    insert into public.carico_scarico_magazzino(carico_scarico, codice_articolo, pezzi_rottamati, data_scarico)
    values ('Scarico', arts[1 + (random()*(array_length(arts,1)-1))::int], 1, current_date - (random()*200)::int);
  end loop;

  -- attivita' singole -------------------------------------------------
  for i in 1..70 loop
    v_dt := current_date - (random()*420)::int;
    part := array(select id_s[x] from (select 1 + (random()*20)::int as x from generate_series(1, 2 + (random()*4)::int)) q group by x);
    osp := case when random() < 0.25 then array[ospiti[1 + (random()*5)::int]] else '{}' end;
    insert into public.attivita(id_socio, data_attivita, data_compilazione, tipo_attivita, topos_attivita, descrizione_attivita, organizzatore, id_partecipanti, ospiti_partecipanti)
    values (part[1], v_dt, v_dt, tipi_att[1 + (random()*8)::int], luoghi[1 + (random()*11)::int], 'Attivita'' di dimostrazione, dati inventati.', (select label_socio from public.soci where id_socio = part[1]), part, osp)
    returning id_attivita into v_id;

    -- circa un'attivita' su tre usa materiale
    if random() < 0.35 then
      insert into public.trasferimento_materiale_attivita(id_attivita, id_socio, id_magazziniere)
      values (v_id, part[1], id_m[1 + (random())::int]) returning id_trasferimento_materiale_attivita into v_tr;
      for j in 1..(1 + (random()*2)::int) loop
        v_art := arts[1 + (random()*(array_length(arts,1)-1))::int];
        qta := 1 + (random()*2)::int;
        insert into public.dettaglio_trasferimento_attivita(id_trasferimento_materiale_attivita, data_trasferimento_materiale, ingresso_uscita, codice_articolo, pezzi_consegnati)
        values (v_tr, v_dt, 'Consegna', v_art, qta);
        -- le attivita' piu' vecchie di 10 giorni hanno restituito tutto
        if v_dt < current_date - 10 then
          insert into public.dettaglio_trasferimento_attivita(id_trasferimento_materiale_attivita, data_trasferimento_materiale, ingresso_uscita, codice_articolo, pezzi_restituiti)
          values (v_tr, v_dt + 1, 'Riconsegna', v_art, qta);
        end if;
      end loop;
    end if;
  end loop;

  -- progetti con uscite ------------------------------------------------
  for i in 1..4 loop
    part := array(select id_s[x] from (select 1 + (random()*20)::int as x from generate_series(1,5)) q group by x);
    insert into public.progetti(id_socio, tipo_progetto, topos_progetto, descrizione_progetto, organizzatore, id_partecipanti, data_inizio_progetto, data_fine_progetto, chiuso)
    values (part[1], tipi_prog[i], luoghi[i], 'Progetto di dimostrazione, dati inventati.', (select label_socio from public.soci where id_socio = part[1]), part,
            current_date - 380 + i*20, case when i <= 2 then current_date - 120 + i*10 end, i <= 2)
    returning id_progetto into v_id;
    v_prog := v_prog || v_id;
    for j in 1..(3 + (random()*3)::int) loop
      insert into public.uscite_di_progetto(progetto_padre, id_socio, data_uscita, data_compilazione, tipo_uscita, topos_uscita, descrizione_uscita, organizzatore, id_partecipanti)
      values (v_id, part[1], current_date - 360 + i*20 + j*9, current_date - 360 + i*20 + j*9, tipi_prog[i], luoghi[i], 'Uscita di dimostrazione.', (select label_socio from public.soci where id_socio = part[1]), part[1:1+(random()*4)::int + 1]);
    end loop;
  end loop;
  -- materiale consegnato a un progetto ancora aperto
  insert into public.trasferimento_materiale_progetto(id_progetto, id_socio, id_magazziniere)
  values (v_prog[3], id_s[3], id_m[1]) returning id_trasferimento_materiale_progetto into v_tr;
  insert into public.dettaglio_trasferimento_progetti(id_trasferimento_materiale_progetto, data_trasferimento_materiale, ingresso_uscita, codice_articolo, pezzi_consegnati)
  values (v_tr, current_date - 30, 'Consegna', arts[1], 2), (v_tr, current_date - 30, 'Consegna', arts[11], 4);
  insert into public.dettaglio_trasferimento_progetti(id_trasferimento_materiale_progetto, data_trasferimento_materiale, ingresso_uscita, codice_articolo, pezzi_restituiti)
  values (v_tr, current_date - 10, 'Riconsegna', arts[11], 1);

  -- pianificazione -----------------------------------------------------
  for i in 1..8 loop
    insert into public.pianificazione(id_socio, tipo, topos, descrizione, organizzatore, stato, priorita, data_inizio, perche_interessante)
    values (id_s[1 + (random()*20)::int], tipi_att[1 + (random()*8)::int], luoghi[1 + (random()*11)::int], 'Idea di dimostrazione.', null,
            case when i <= 5 then 'programmata' else 'da_pianificare' end, (array['alta','media','bassa'])[1+i%3],
            case when i <= 5 then current_date + i*6 end, 'Voce inventata per la demo.');
  end loop;
  -- elenchi dei tipi (modificabili dagli admin) ---------------------------
  insert into public.tipi_attivita(nome) select unnest(tipi_att) on conflict do nothing;
  insert into public.tipi_attivita(nome) values ('Escursione in grotta') on conflict do nothing;
  insert into public.tipi_progetto(nome)
    select unnest(array['Battuta di zona','Corso','Esplorazione/scavo','Fotografia','Palestra','Ricerca scientifica','Rilievo','Speleo-gita/postcorso','Stage'])
    on conflict do nothing;

  -- qualche commento di esempio (l'elenco delle persone esterne si riempie da solo) ----
  insert into public.commenti_relazioni(id_attivita, user_id, id_socio, testo, creato_il)
  select a.id_attivita, gen_random_uuid(),
         (select s.id_socio from public.soci s where s.id_socio <> coalesce(a.id_socio, 0) order by random() limit 1),
         (array['Bella uscita, grazie per la relazione!','Aggiungo che il torrente era in piena.','Le foto sono nella cartella condivisa.'])[1 + (a.n % 3)::int],
         now() - interval '2 days'
  from (select id_attivita, id_socio, row_number() over (order by data_attivita desc) as n
        from public.attivita order by data_attivita desc limit 4) a;
end
$demo$;

revoke execute on function public.demo_carica() from public, anon, authenticated;

select public.demo_carica();

select 'OK: dati di demo caricati' as esito,
       (select count(*) from public.soci) as soci,
       (select count(*) from public.attivita) as attivita,
       (select count(*) from public.progetti) as progetti,
       (select count(*) from public.materiale) as articoli;
