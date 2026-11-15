// @vitest-environment node
/**
 * Les garde-fous du lint, éprouvés : chaque façon connue d'écrire du HTML brut dans la
 * page, ou de toucher au stockage du navigateur hors des deux modules permis, doit être
 * refusée par ESLint. Ces tests passent du code fictif à ESLint, avec la configuration
 * du dépôt, et regardent les règles qui se déclenchent : une règle qu'on croit active
 * mais qui laisse passer une variante ne protège rien.
 *
 * `it.fails` marque une variante que la configuration laisse encore passer : le test
 * échoue comme prévu tant que la règle manque, puis fait échouer la suite dès qu'elle
 * existe. Le marqueur doit alors être retiré.
 */
import { fileURLToPath } from 'node:url'

import { ESLint } from 'eslint'
import { beforeAll, describe, expect, it } from 'vitest'

const racine = fileURLToPath(new URL('../', import.meta.url))
const eslint = new ESLint({ cwd: racine })

/**
 * Le délai du démarrage d'ESLint : il couvre son démarrage à froid sous forte charge (la
 * configuration, les analyseurs, le compilateur TypeScript, sous la couverture et pendant
 * que les autres fichiers démarrent), jamais le temps d'un test. Le délai des tests ne
 * bouge pas.
 */
const DELAI_DU_DEMARRAGE_MS = 60_000

/** Les règles qu'ESLint déclenche en erreur sur ce code, écrit dans ce fichier fictif. */
async function erreurs(code: string, fichier: string): Promise<string[]> {
  const resultats = await eslint.lintText(code, { filePath: `${racine}${fichier}` })
  const messages = resultats[0]?.messages ?? []
  return messages.filter((m) => m.severity === 2).map((m) => m.ruleId ?? 'syntaxe')
}

// Le démarrage d'ESLint, payé une fois avant les tests : sans cela, le premier test le
// paierait dans son propre délai, et tomberait sous charge (plan
// tests-front-demarrage-hors-delai.md). Un composant et un module chargent les deux
// analyseurs. Une configuration qui ne se charge pas fait échouer tout le fichier.
beforeAll(async () => {
  await erreurs('<template>\n  <p />\n</template>\n', 'src/SondeDemarrage.vue')
  await erreurs('export const demarrage = 1\n', 'src/sondeDemarrage.ts')
}, DELAI_DU_DEMARRAGE_MS)

function composant(gabarit: string): string {
  return [
    '<script setup lang="ts">',
    'defineProps<{ texte: string }>()',
    '</script>',
    '',
    '<template>',
    `  ${gabarit}`,
    '</template>',
    '',
  ].join('\n')
}

function script(ligne: string): string {
  return `export function sonde(): unknown {\n  return ${ligne}\n}\n`
}

describe('les témoins', () => {
  // Sans eux, une erreur sans rapport (un nom de composant, une faute de syntaxe) ferait
  // passer chaque test « refuse … » pour une mauvaise raison.
  it('un gabarit qui affiche le texte avec {{ }} ne lève aucune erreur', async () => {
    expect(await erreurs(composant('<p>{{ texte }}</p>'), 'src/SondeGabarit.vue')).toEqual([])
  })

  it('un module ordinaire ne lève aucune erreur', async () => {
    expect(await erreurs(script('1'), 'src/sonde.ts')).toEqual([])
  })
})

describe('aucun HTML brut dans la page', () => {
  it('refuse v-html', async () => {
    expect(await erreurs(composant('<p v-html="texte"></p>'), 'src/SondeGabarit.vue')).toContain(
      'vue/no-v-html',
    )
  })

  it('refuse innerHTML dans le code', async () => {
    const code = 'export function sonde(e: HTMLElement, t: string): void {\n  e.innerHTML = t\n}\n'
    expect(await erreurs(code, 'src/sonde.ts')).toContain('no-restricted-syntax')
  })

  it('refuse :innerHTML dans un gabarit, qui vaut v-html', async () => {
    expect(
      await erreurs(composant('<p :innerHTML="texte"></p>'), 'src/SondeGabarit.vue'),
    ).toContain('vue/no-restricted-v-bind')
  })

  it('refuse :outerHTML dans un gabarit', async () => {
    expect(
      await erreurs(composant('<p :outerHTML="texte"></p>'), 'src/SondeGabarit.vue'),
    ).toContain('vue/no-restricted-v-bind')
  })

  it('refuse les autres écritures de la même liaison', async () => {
    for (const [gabarit, regle] of [
      ['<p .innerHTML="texte"></p>', 'vue/no-restricted-v-bind'],
      ['<p :inner-html="texte"></p>', 'vue/no-restricted-v-bind'],
      ['<p v-bind:innerHTML="texte"></p>', 'vue/no-restricted-v-bind'],
      ['<p v-bind="{ innerHTML: texte }"></p>', 'vue/no-restricted-syntax'],
      [`<p v-bind="{ 'outerHTML': texte }"></p>`, 'vue/no-restricted-syntax'],
    ]) {
      expect(await erreurs(composant(gabarit!), 'src/SondeGabarit.vue'), gabarit).toContain(regle)
    }
  })
})

describe('les écritures de HTML brut qui passent encore (à fermer)', () => {
  // Trois écritures de HTML brut que le lint laissait passer, relevées par qa : elles sont
  // refusées par no-restricted-syntax (RAW_HTML_SYNTAX dans eslint.config.ts).
  it("refuse l'accès calculé el['innerHTML']", async () => {
    const code =
      "export function sonde(e: HTMLElement, t: string): void {\n  e['innerHTML'] = t\n}\n"
    const trouvees = await erreurs(code, 'src/sonde.ts')
    expect(trouvees).toContain('no-restricted-syntax')
    expect(trouvees).not.toContain('syntaxe')
    const gabarit =
      'export function sonde(e: HTMLElement, t: string): void {\n  e[`outerHTML`] = t\n}\n'
    expect(await erreurs(gabarit, 'src/sonde.ts')).toContain('no-restricted-syntax')
  })

  it('refuse DOMParser.parseFromString en text/html', async () => {
    const code = script("new DOMParser().parseFromString('<p></p>', 'text/html')")
    const trouvees = await erreurs(code, 'src/sonde.ts')
    expect(trouvees).toContain('no-restricted-syntax')
    expect(trouvees).not.toContain('syntaxe')
  })

  it('refuse createContextualFragment', async () => {
    const code = script("document.createRange().createContextualFragment('<p></p>')")
    const trouvees = await erreurs(code, 'src/sonde.ts')
    expect(trouvees).toContain('no-restricted-syntax')
    expect(trouvees).not.toContain('syntaxe')
  })
})

describe('le stockage du navigateur, seulement là où il est permis', () => {
  it('refuse localStorage et window.sessionStorage hors des modules permis', async () => {
    expect(await erreurs(script('localStorage'), 'src/sonde.ts')).toContain('no-restricted-globals')
    expect(await erreurs(script('window.sessionStorage'), 'src/sonde.ts')).toContain(
      'no-restricted-properties',
    )
  })

  it('refuse globalThis.localStorage', async () => {
    expect(await erreurs(script('globalThis.localStorage'), 'src/sonde.ts')).toContain(
      'no-restricted-properties',
    )
  })

  it('refuse self.sessionStorage', async () => {
    expect(await erreurs(script('self.sessionStorage'), 'src/sonde.ts')).toContain(
      'no-restricted-properties',
    )
  })

  it('refuse globalThis.sessionStorage et self.localStorage', async () => {
    expect(await erreurs(script('globalThis.sessionStorage'), 'src/sonde.ts')).toContain(
      'no-restricted-properties',
    )
    expect(await erreurs(script('self.localStorage'), 'src/sonde.ts')).toContain(
      'no-restricted-properties',
    )
  })

  it('permet sessionStorage dans le module du jeton, jamais localStorage', async () => {
    expect(await erreurs(script('sessionStorage'), 'src/auth/token.ts')).toEqual([])
    expect(await erreurs(script('localStorage'), 'src/auth/token.ts')).toContain(
      'no-restricted-globals',
    )
    expect(await erreurs(script('globalThis.localStorage'), 'src/auth/token.ts')).toContain(
      'no-restricted-properties',
    )
    expect(await erreurs(script('self.localStorage'), 'src/auth/token.ts')).toContain(
      'no-restricted-properties',
    )
  })
})
