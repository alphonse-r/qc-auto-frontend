/**
 * La chaîne témoin des données fictives, convenue avec devsecops.
 *
 * Le faux transport la pose dans un en-tête de chacune de ses réponses : elle est donc
 * présente dans le code dès que les données fictives sont embarquées. La CI vérifie
 * qu'elle est absente de dist/ (scripts/verifier-dist.mjs) : si elle y est, des données
 * fictives sont parties dans un build de production.
 *
 * Elle n'apparaît nulle part ailleurs dans src/.
 */
export const MOCK_MARKER = 'QC_AUTO_DONNEES_FICTIVES'

export const MOCK_MARKER_HEADER = 'X-QC-Auto-Donnees'
