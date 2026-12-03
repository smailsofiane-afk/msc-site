// Recherche d'un véhicule à partir de sa plaque (API Plaque Immatriculation, via RapidAPI).
// La clé reste sur le serveur : elle est lue dans la variable d'environnement PLAQUE_API_KEY de Netlify.
const HOST = 'api-de-plaque-d-immatriculation-france.p.rapidapi.com';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// Plaque réduite à ses lettres et chiffres, pour comparer ce qu'on a demandé et ce que l'API renvoie.
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = (v) => String(v ?? '').trim();
// Un champ d'erreur ne compte que s'il contient vraiment quelque chose : false, 0, null ou "" veulent dire « pas d'erreur ».
const err = (v) => {
  if (v === true) return 'true';
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^(false|0|ok|null|none|aucune?)$/i.test(s) ? '' : s;
};

export default async (req) => {
  const url = new URL(req.url);
  const raw = norm(url.searchParams.get('p'));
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

    // Visible dans Netlify > Logs > Functions : la réponse brute de l'API, pour comprendre un résultat étrange.
    console.log('plaque', plaque, 'statut', r.status, JSON.stringify(j).slice(0, 1500));

    if (!r.ok || !j || !j.data || typeof j.data !== 'object') return json({ error: 'introuvable' }, 404);
    const d = Object.fromEntries(Object.entries(j.data).map(([k, v]) => [k.replace(/^AWN_/, ''), v]));

    // 1. L'API signale souvent l'échec dans un champ « erreur » (en français), à côté de données vides ou par défaut.
    const erreur = err(j.error) || err(j.erreur) || err(d.error) || err(d.erreur) || err(d.message_erreur);
    if (erreur) return json({ error: 'introuvable' }, 404);

    // 2. La plaque renvoyée doit être celle demandée : sinon ce sont des données d'exemple ou un autre véhicule.
    const rendue = norm(d.immat || d.immatriculation || d.plaque || d.numero_immatriculation);
    if (rendue && rendue !== raw) return json({ error: 'introuvable' }, 404);

    // 3. Sans marque ni modèle, il n'y a pas de véhicule exploitable.
    if (!txt(d.marque) || !txt(d.modele)) return json({ error: 'introuvable' }, 404);

    return json({
      marque: txt(d.marque),
      modele: txt(d.modele),
      version: txt(d.label),
      cv: txt(d.puissance_fiscale),
      dmc: txt(d.date_mise_en_circulation),
      energie: txt(d.energie),
      // Genre (case J.1) : l'API peut le donner sous plusieurs noms et sous forme de code (VP, CAM, CTTE…)
      // ou de libellé (« CAMIONNETTE (PTAC ≤ 3.5 TONNES) »). On renvoie tout, la page fait le tri.
      genre: txt(d.genre || d.genreVCGNGC),
      genre_cg: txt(d.genre_carte_grise),
      genre_label: txt(d.genre_label),
      carrosserie: txt(d.carrosserie),
    });
  } catch (e) {
    return json({ error: 'service' }, 502);
  }
};

export const config = { path: '/api/plaque' };
