import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface BodyRequest {
  azione?: 'crea' | 'reimposta_password' | 'revoca';
  id_socio?: number;
  email?: string;
  ruolo?: 'utente' | 'admin';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      },
    );

    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ errore: 'Non autorizzato.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Solo gli admin possono gestire le utenze
    const { data: profilo, error: profiloError } = await supabase
      .from('profili_utenti')
      .select('ruolo')
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (profiloError) {
      return new Response(JSON.stringify({ errore: profiloError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (profilo?.ruolo !== 'admin') {
      return new Response(JSON.stringify({ errore: 'Solo gli amministratori possono gestire le utenze.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Per gli interventi su auth.users serve il client amministrativo
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    const { azione, id_socio, email, ruolo } = await req.json() as BodyRequest;

    if (!id_socio || typeof id_socio !== 'number') {
      return new Response(JSON.stringify({ errore: 'id_socio mancante o non valido.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const generaPassword = () => {
      const alfabeto = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let p = '';
      for (let i = 0; i < 12; i++) p += alfabeto[crypto.getRandomValues(new Uint32Array(1))[0] % alfabeto.length];
      return p;
    };

    if (azione === 'crea') {
      if (!email || typeof email !== 'string') {
        return new Response(JSON.stringify({ errore: 'Email obbligatoria per la creazione.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (ruolo !== 'utente' && ruolo !== 'admin') {
        return new Response(JSON.stringify({ errore: "Ruolo non valido: deve essere 'utente' o 'admin'." }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const passwordTemporanea = generaPassword();

      const { data: nuovo, error: creaError } = await admin.auth.admin.createUser({
        email,
        password: passwordTemporanea,
        email_confirm: true,
        user_metadata: { id_socio, must_change_password: true },
      });

      if (creaError) {
        return new Response(JSON.stringify({ errore: creaError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const nuovoId = nuovo?.user?.id;
      if (nuovoId) {
        const { error: profiloInsertError } = await admin
          .from('profili_utenti')
          .upsert({ user_id: nuovoId, id_socio, ruolo }, { onConflict: 'user_id' });
        if (profiloInsertError) {
          return new Response(JSON.stringify({ errore: profiloInsertError.message }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      return new Response(JSON.stringify({ ok: true, password_temporanea: passwordTemporanea }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Per reimposta_password e revoca serve l'id auth dell'utenza del socio
    const { data: profiloSocio, error: profiloSocioError } = await admin
      .from('profili_utenti')
      .select('user_id')
      .eq('id_socio', id_socio)
      .maybeSingle();

    if (profiloSocioError) {
      return new Response(JSON.stringify({ errore: profiloSocioError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!profiloSocio?.user_id) {
      return new Response(JSON.stringify({ errore: 'Nessuna utenza trovata per questo socio.' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (azione === 'reimposta_password') {
      const passwordTemporanea = generaPassword();
      const { error: updError } = await admin.auth.admin.updateUserById(profiloSocio.user_id, {
        password: passwordTemporanea,
        user_metadata: { must_change_password: true },
      });
      if (updError) {
        return new Response(JSON.stringify({ errore: updError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, password_temporanea: passwordTemporanea }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (azione === 'revoca') {
      const { error: delError } = await admin.auth.admin.deleteUser(profiloSocio.user_id);
      if (delError) {
        return new Response(JSON.stringify({ errore: delError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error: profiloDelError } = await admin
        .from('profili_utenti')
        .delete()
        .eq('id_socio', id_socio);
      if (profiloDelError) {
        return new Response(JSON.stringify({ errore: profiloDelError.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ errore: 'Azione non riconosciuta.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Errore inatteso.';
    return new Response(JSON.stringify({ errore: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
