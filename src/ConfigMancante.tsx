/* Pagina mostrata quando mancano le variabili d'ambiente di Supabase */
export default function ConfigMancante() {
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 20px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>Configurazione mancante</h1>
      <p>L&apos;app non sa a quale database Supabase collegarsi. Mancano queste due variabili d&apos;ambiente:</p>
      <pre style={{ background: '#f3f4f6', padding: 12, borderRadius: 8, overflowX: 'auto' }}>
VITE_SUPABASE_URL{'\n'}VITE_SUPABASE_ANON_KEY
      </pre>
      <ul style={{ paddingLeft: 20 }}>
        <li><b>In locale:</b> copia <code>.env.example</code> in <code>.env</code> e inserisci i tuoi valori.</li>
        <li><b>Su Netlify:</b> Site configuration &rarr; Environment variables, poi pubblica di nuovo il sito.</li>
      </ul>
      <p>Trovi i valori in Supabase: Project Settings &rarr; API (Project URL e chiave <i>anon / publishable</i>). Mai la chiave service_role.</p>
      <p>Guida completa: <code>docs/GUIDA_AVVIO.md</code>.</p>
    </div>
  );
}
