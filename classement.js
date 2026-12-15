// ─── Le classement ────────────────────────────────────────────────────────────
// Les 10 meilleures distances, gardées dans le navigateur (localStorage) :
// elles restent après avoir fermé la page, mais seulement sur cet ordinateur.
const CLE = 'deadwood-classement';
const CLE_NOM = 'deadwood-nom';
export const TAILLE_CLASSEMENT = 10;
export const NOM_MAX = 12;

export function lireClassement() {
  try {
    const liste = JSON.parse(localStorage.getItem(CLE));
    if (!Array.isArray(liste)) return [];
    return liste
      .filter((l) => l && typeof l.nom === 'string' && Number.isFinite(l.score))
      .sort((a, b) => b.score - a.score)
      .slice(0, TAILLE_CLASSEMENT);
  } catch {
    return [];   // stockage bloqué ou abîmé : on joue quand même
  }
}

export function meilleurScore() {
  return lireClassement()[0]?.score ?? 0;
}

// Ce score entre-t-il dans le top 10 ?
export function estClasse(score) {
  const liste = lireClassement();
  return score > 0 && (liste.length < TAILLE_CLASSEMENT || score > liste.at(-1).score);
}

// Enregistre le score et renvoie sa place (0 = premier)
export function ajouterScore(nom, score) {
  const propre = nom.trim().slice(0, NOM_MAX) || 'Anonyme';
  const ligne = { nom: propre, score };
  const liste = lireClassement();
  const place = liste.filter((l) => l.score >= score).length;   // à égalité : derrière l'ancien
  liste.splice(place, 0, ligne);
  try {
    localStorage.setItem(CLE, JSON.stringify(liste.slice(0, TAILLE_CLASSEMENT)));
    localStorage.setItem(CLE_NOM, propre);
  } catch { /* stockage bloqué : tant pis */ }
  return place;
}

export function dernierNom() {
  try { return localStorage.getItem(CLE_NOM) ?? ''; } catch { return ''; }
}
