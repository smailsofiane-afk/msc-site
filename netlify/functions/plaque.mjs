// Recherche  d'un véhicule à partir de sa plaque (API Plaque Immatriculation, via RapidAPI).
// La clé reste sur le serveur : elle est lue dans la variable d'environnement PLAQUE_API_KEY de Netlify.
const HOST = 'api-de-plaque-d-immatriculation-france.p.rapidapi.com';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export default async (req) => {
  const url = new URL(req.url);
  const raw = (url.searchParams.get('p') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{5,10}$/.test(raw)) return json({ error: 'plaque_invalide' }, 400);

  const key = (globalThis.Netlify && Netlify.env && Netlify.env.get('PLAQUE_API_KEY')) || process.env.PLAQUE_API_KEY;
  if (!key) return json({ error: 'cle_absente' }, 503);

  // Format SIV avec tirets (AB-123-CD) quand la plaque s'y prête
  const plaque = /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(raw) ? `${raw.slice(0, 2)}-${raw.slice(2, 5)}-${raw.slice(5)}` : raw;

  try {
    const r = await fetch(`https://${HOST}/?plaque=${encodeURIComponent(plaque)}`, {
      headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': HOST },
    });
    if (r.status === 429) return json({ error: 'quota' }, 429);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.error || !j.data) return json({ error: 'introuvable' }, 404);
    const d = Object.fromEntries(Object.entries(j.data).map(([k, v]) => [k.replace(/^AWN_/, ''), v]));
    return json({
      marque: d.marque || '',
      modele: d.modele || '',
      version: d.label || '',
      cv: d.puissance_fiscale || '',
      dmc: d.date_mise_en_circulation || '',
      energie: d.energie || '',
      // Genre (case J.1) : l'API peut le donner sous plusieurs noms et sous forme de code (VP, CAM, CTTE…)
      // ou de libellé (« CAMIONNETTE (PTAC ≤ 3.5 TONNES) »). On renvoie tout, la page fait le tri.
      genre: d.genre || d.genreVCGNGC || '',
      genre_cg: d.genre_carte_grise || '',
      genre_label: d.genre_label || '',
      carrosserie: d.carrosserie || '',
    });
  } catch (e) {
    return json({ error: 'service' }, 502);
  }
};

export const config = { path: '/api/plaque' };
