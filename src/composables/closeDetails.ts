/**
 * Échap referme une alerte dépliée et rend le focus à son résumé (regles.md, section 9) :
 * l'élément natif <details> s'ouvre et se ferme au clavier avec Entrée ou Espace, mais ne
 * se referme pas seul avec Échap.
 */
export function closeDetails(event: KeyboardEvent): void {
  const details = event.currentTarget
  if (!(details instanceof HTMLDetailsElement) || !details.open) {
    return
  }
  details.open = false
  details.querySelector('summary')?.focus()
}
