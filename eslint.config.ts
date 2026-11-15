import pluginVitest from '@vitest/eslint-plugin'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import skipFormatting from 'eslint-config-prettier/flat'
import pluginVue from 'eslint-plugin-vue'
import pluginVueA11y from 'eslint-plugin-vuejs-accessibility'
import { globalIgnores } from 'eslint/config'

/** Les seuls fichiers autorisés à toucher au stockage de l'onglet (regles.md §6, ADR 0004). */
const SESSION_STORAGE_FILES = ['src/auth/token.ts', 'src/stores/recentLots.ts']

/** Écrire du HTML brut dans la page ouvre la porte à l'injection de script. */
const RAW_HTML_SYNTAX = [
  {
    selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML)$/]',
    message: "Pas d'innerHTML ni d'outerHTML : afficher le texte avec {{ }}, jamais comme du HTML.",
  },
  {
    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
    message: "Pas d'insertAdjacentHTML : afficher le texte avec {{ }}, jamais comme du HTML.",
  },
  {
    selector: "CallExpression[callee.object.name='document'][callee.property.name='write']",
    message: 'Pas de document.write.',
  },
  {
    // L'accès calculé, el['innerHTML'] ou el[`innerHTML`], que le premier sélecteur ne voit pas.
    selector:
      'MemberExpression[property.value=/^(innerHTML|outerHTML)$/], ' +
      'MemberExpression[property.quasis.length=1][property.quasis.0.value.cooked=/^(innerHTML|outerHTML)$/]',
    message: "Pas d'innerHTML ni d'outerHTML : afficher le texte avec {{ }}, jamais comme du HTML.",
  },
  {
    selector: "CallExpression[callee.property.name='parseFromString']",
    message: "Pas de DOMParser.parseFromString : il fabrique des éléments à partir d'un texte.",
  },
  {
    selector: "CallExpression[callee.property.name='createContextualFragment']",
    message: "Pas de createContextualFragment : il fabrique des éléments à partir d'un texte.",
  },
]

const RAW_HTML_BINDING_MESSAGE =
  'Pas de liaison à innerHTML ni à outerHTML : elle vaut v-html. Afficher le texte avec {{ }}.'

/** Dans un gabarit, `v-bind="{ innerHTML: … }"` écrit aussi du HTML brut. */
const RAW_HTML_OBJECT_KEYS = [
  {
    selector:
      'Property[key.name=/^(innerHTML|outerHTML)$/], Property[key.value=/^(innerHTML|outerHTML)$/]',
    message: RAW_HTML_BINDING_MESSAGE,
  },
]

const STORAGE_MESSAGE =
  'Stockage du navigateur interdit ici : jamais localStorage, et sessionStorage seulement ' +
  'dans src/auth/token.ts et src/stores/recentLots.ts (regles.md §6).'

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,vue}'],
  },

  globalIgnores(['**/dist/**', '**/coverage/**']),

  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  ...pluginVueA11y.configs['flat/recommended'],

  {
    name: 'app/security',
    rules: {
      // Tout texte venu de l'API s'affiche comme du texte, jamais comme du HTML.
      'vue/no-v-html': 'error',
      'vue/no-v-text-v-html-on-component': 'error',
      // `:innerHTML="…"` vaut v-html, sans que vue/no-v-html le voie : refusé aussi, sous
      // toutes ses écritures (`.innerHTML`, `:inner-html`, objet passé à v-bind).
      'vue/no-restricted-v-bind': [
        'error',
        { argument: '/^(inner|outer)-?h-?t-?m-?l$/i', message: RAW_HTML_BINDING_MESSAGE },
      ],
      'vue/no-restricted-syntax': ['error', ...RAW_HTML_SYNTAX, ...RAW_HTML_OBJECT_KEYS],
      // Un style="…" écrit en dur deviendrait un style en ligne, bloqué par la CSP stricte.
      'vue/no-static-inline-styles': 'error',
      'no-restricted-syntax': ['error', ...RAW_HTML_SYNTAX],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // Aucune trace dans la console du navigateur (e-mails, jetons, réponses de l'API).
      'no-console': 'error',
      'vue/no-console': 'error',
      // Un libellé relié à son champ par for/id suffit (WCAG) : pas besoin de l'imbriquer
      // en plus. La règle exige les deux par défaut.
      'vuejs-accessibility/label-has-for': ['error', { required: { some: ['nesting', 'id'] } }],
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: STORAGE_MESSAGE },
        { name: 'sessionStorage', message: STORAGE_MESSAGE },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'localStorage', message: STORAGE_MESSAGE },
        { object: 'window', property: 'sessionStorage', message: STORAGE_MESSAGE },
        { object: 'globalThis', property: 'localStorage', message: STORAGE_MESSAGE },
        { object: 'globalThis', property: 'sessionStorage', message: STORAGE_MESSAGE },
        { object: 'self', property: 'localStorage', message: STORAGE_MESSAGE },
        { object: 'self', property: 'sessionStorage', message: STORAGE_MESSAGE },
      ],
    },
  },

  {
    name: 'app/session-storage-allowed',
    files: SESSION_STORAGE_FILES,
    rules: {
      'no-restricted-globals': ['error', { name: 'localStorage', message: STORAGE_MESSAGE }],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'localStorage', message: STORAGE_MESSAGE },
        { object: 'globalThis', property: 'localStorage', message: STORAGE_MESSAGE },
        { object: 'self', property: 'localStorage', message: STORAGE_MESSAGE },
      ],
    },
  },

  {
    ...pluginVitest.configs.recommended,
    files: ['src/**/__tests__/*', 'tests/**/*'],
  },

  {
    // Les tests vérifient justement le stockage : ils peuvent le lire.
    name: 'app/tests',
    files: ['src/**/__tests__/*', 'tests/**/*'],
    rules: {
      'no-restricted-globals': 'off',
      'no-restricted-properties': 'off',
      // `expect(valeur, message)` : Vitest accepte un message en second argument.
      'vitest/valid-expect': ['error', { maxArgs: 2 }],
      // Un test peut déclarer plusieurs petits composants de circonstance.
      'vue/one-component-per-file': 'off',
      // Les tests surveillent la console (tests/setup.ts) et en vident les avertissements
      // qu'ils provoquent exprès. Un vrai appel à la console reste attrapé à l'exécution.
      'no-console': 'off',
    },
  },

  skipFormatting,
)
