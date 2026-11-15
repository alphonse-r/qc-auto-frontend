/**
 * Vrai si l'adresse reçue dans le paramètre `retour` peut être suivie après la connexion.
 *
 * Seul un chemin interne est accepté : il commence par un seul « / ». Sinon, un lien
 * piégé (`/connexion?retour=//autre-site.example`) renverrait la personne, une fois
 * connectée, vers un autre site : c'est une « redirection ouverte ».
 */
export function isSafeReturnPath(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('/')) {
    return false
  }
  // « //hôte » et « /\hôte » sont lus par le navigateur comme une autre origine.
  if (value.startsWith('//') || value.startsWith('/\\')) {
    return false
  }
  // Aucun caractère de contrôle (retour à la ligne, tabulation…).
  for (const character of value) {
    const code = character.charCodeAt(0)
    if (code < 0x20 || code === 0x7f) {
      return false
    }
  }
  // Dernière vérification : résolue depuis une origine factice, l'adresse y reste.
  const base = 'http://origine.invalid'
  return new URL(value, base).origin === base
}
