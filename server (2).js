const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ── Health check ──
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'LeadFinder HR Bridge', version: '2.0' });
});

// ── PROXY: imprese.openapi.it — ricerca avanzata imprese ──
// Endpoint reale: GET https://imprese.openapi.it/advance
// Parametri: nome, provincia, codice_ateco, dipendenti_min, dipendenti_max, limit, skip
app.get('/api/ricerca-imprese', async (req, res) => {
  const apikey = req.headers['x-openapi-key'];
  if (!apikey) return res.status(401).json({ error: 'Chiave OpenAPI.it mancante' });

  try {
    // Mappa i parametri dell'app verso quelli reali dell'API
    const { comune, provincia, forma_giuridica, settore_ateco, dipendenti_min, dipendenti_max, limit } = req.query;

    const params = new URLSearchParams();
    if (provincia) params.set('provincia', provincia);
    if (settore_ateco) params.set('codice_ateco', settore_ateco);
    if (dipendenti_min) params.set('dipendenti_min', dipendenti_min);
    if (dipendenti_max) params.set('dipendenti_max', dipendenti_max);
    if (limit) params.set('limit', limit);
    // Filtro forma giuridica: SRL=1, SPA=2 (codici OpenAPI.it)
    if (forma_giuridica) {
      const fg = forma_giuridica.toUpperCase();
      if (fg.includes('SRL') && !fg.includes('SPA')) params.set('natura_giuridica', '1');
      else if (fg.includes('SPA') && !fg.includes('SRL')) params.set('natura_giuridica', '2');
      // se entrambe, non filtriamo per natura giuridica
    }

    const url = `https://imprese.openapi.it/advance?${params}`;
    console.log('OpenAPI request:', url);

    const upstream = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${apikey}`,
        'Accept': 'application/json'
      }
    });

    const data = await upstream.json();
    console.log('OpenAPI status:', upstream.status, '| items:', data?.data?.length ?? 0);

    // Normalizza la risposta per l'app (che si aspetta items/results/data)
    res.status(upstream.status).json(data);
  } catch (e) {
    console.error('OpenAPI error:', e.message);
    res.status(502).json({ error: 'Errore upstream OpenAPI.it', detail: e.message });
  }
});

// ── PROXY: imprese.openapi.it — test connessione ──
app.get('/api/test-openapi', async (req, res) => {
  const apikey = req.headers['x-openapi-key'];
  if (!apikey) return res.status(401).json({ error: 'Chiave mancante' });

  try {
    const url = `https://imprese.openapi.it/advance?provincia=MI&limit=1`;
    const upstream = await fetch(url, {
      headers: { 'Authorization': `Bearer ${apikey}`, 'Accept': 'application/json' }
    });
    const data = await upstream.json();
    res.status(upstream.status).json({ ok: upstream.ok, preview: data });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// ── PROXY: company.openapi.com — dettaglio impresa per P.IVA ──
app.get('/api/impresa/:piva', async (req, res) => {
  const apikey = req.headers['x-openapi-key'];
  if (!apikey) return res.status(401).json({ error: 'Chiave OpenAPI.it mancante' });

  try {
    const url = `https://company.openapi.com/IT-start/${req.params.piva}`;
    const upstream = await fetch(url, {
      headers: { 'Authorization': `Bearer ${apikey}`, 'Accept': 'application/json' }
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (e) {
    res.status(502).json({ error: 'Errore upstream OpenAPI.it', detail: e.message });
  }
});

// ── PROXY: Apollo.io — arricchimento organizzazione ──
app.post('/api/apollo/enrich', async (req, res) => {
  const apikey = req.headers['x-apollo-key'];
  if (!apikey) return res.status(401).json({ error: 'Chiave Apollo.io mancante' });

  try {
    const upstream = await fetch('https://api.apollo.io/api/v1/organizations/enrich', {
      method: 'POST',
      headers: {
        'x-api-key': apikey,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(req.body)
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (e) {
    console.error('Apollo error:', e.message);
    res.status(502).json({ error: 'Errore upstream Apollo.io', detail: e.message });
  }
});

// ── PROXY: Apollo.io — ricerca persone ──
app.post('/api/apollo/people', async (req, res) => {
  const apikey = req.headers['x-apollo-key'];
  if (!apikey) return res.status(401).json({ error: 'Chiave Apollo.io mancante' });

  try {
    const upstream = await fetch('https://api.apollo.io/api/v1/mixed_people/search', {
      method: 'POST',
      headers: {
        'x-api-key': apikey,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(req.body)
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (e) {
    res.status(502).json({ error: 'Errore upstream Apollo.io', detail: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`LeadFinder Bridge v2.0 attivo su porta ${PORT}`);
});
