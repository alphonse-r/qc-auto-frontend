import { DOMWrapper, flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import App from '@/App.vue'
import type { AccessType } from '@/auth/access'
import { can } from '@/auth/permissions'
import { fakeToken } from '@/mocks/session'
import { createFakeTransport, type FakeReply, type FakeRequest } from '@/mocks/transport'
import { TEST_API_BASE_URL } from '../../../tests/support/api'
import { mountAs } from '../../../tests/support/mountAs'
import { FORBIDDEN_REPLY, TRAPPED_DETAIL } from '../../../tests/support/refusal'
import { tenue, zone } from '../../../tests/support/statistiques'

/**
 * Configurer une campagne en préparation, ligne I, deuxième branche (plan
 * docs/plans/frontend-campagnes-configuration.md du dossier de travail, sections 2 et 3,
 * feu vert d'architect et ses huit précisions, revue du faux en section 10 ; contrat
 * 0.81). Tests d'abord, écrits par qa avant l'écran : chacun est marqué `it.fails` tant
 * que l'écran ne le tient pas ; la marque se retire quand il passe, sans rien changer
 * d'autre. Les tests sans marque sont des témoins.
 *
 * Écrits d'après le serveur livré, et non d'après le faux de fcb709b, qui a trois écarts
 * que frontend-dev corrige avant l'écran : un code hors catalogue aux paramètres vides
 * reçoit 422 ; `disabled_rules` revient trié (les listes se comparent ici triées) ; le 403
 * d'une règle du développeur est le refus ordinaire, dont aucun test ne lit le texte.
 *
 * - Qui, et par où : la route `/campagnes/:id/configurer`, son lien sur E9 pour une
 *   campagne en préparation, une campagne démarrée qui le dit (précisions 1 et 8).
 * - Les champs, et ce que la personne ne règle pas (précisions 1, 4 et 5).
 * - Ce qui part : seulement ce qui a changé, décidé sur la valeur lue ; jamais ce que
 *   l'écran ne montre pas ; un seuil lu strictement, jamais `NaN` parti comme `null`
 *   (précisions 3 et 5, section 10).
 * - Les refus, la réponse perdue, chaque envoi qui efface le refus précédent.
 * - Les demandes à l'arrivée et après un 200 (précision 6).
 * - L'historique sur E9, affiché comme du texte (section 3, précision 7).
 */

const PM: AccessType = 'projectManager'
const EN_PREPARATION = 11
const DEMARREE = 3
const CONFIGURER = `/campagnes/${EN_PREPARATION}/configurer`
const DETAIL = `GET /campaigns/${EN_PREPARATION}`
const REGLER = `PATCH /campaigns/${EN_PREPARATION}`
const HISTORIQUE = `GET /campaigns/${EN_PREPARATION}/history`
const CATALOGUE = 'GET /rules'
const TRK = 'TRK_KEYFRAME_SPACING'
const GEO = 'GEO_OUT_OF_BOUNDS'
const DEV = 'STR_EXPORT_INCOHERENT'
const SORTI = 'REGLE_SORTIE_QA'

const ECARTER = 'Écarter cette règle pour la campagne'
const REGLEE_PAR_QC = "Réglée par l'équipe QC-auto."
const MASQUES = 'Seuils masqués : la règle est écartée pour cette campagne.'
const DEJA_DEMARREE =
  'Cette campagne a démarré : cet écran ne règle que les campagnes en préparation.'
const MESSAGE_422 = "Les réglages n'ont pas été enregistrés : le serveur refuse une valeur."
const MESSAGE_409 = 'Une campagne de ce nom existe déjà dans ce projet.'
const PERDUE =
  "La réponse du serveur n'est pas arrivée : les changements ont peut-être été " +
  "enregistrés. Regardez l'historique avant de renvoyer."
const RIEN = 'Rien à enregistrer.'
// Ligne I, troisième branche (plan frontend-campagnes-demarrage.md, section 3) : une
// campagne démarrée se règle, sauf son motif.
const MOTIF_FIGE = 'Le motif ne change plus après le démarrage.'
const ENTRE_TEMPS = 'La campagne a démarré entre-temps : son motif ne change plus.'
const INTROUVABLE = 'Cette campagne est introuvable, ou ne vous est pas ouverte.'

type Reponse = FakeReply | ((request: FakeRequest) => FakeReply | Promise<FakeReply>)
interface Demande {
  route: string
  query: Record<string, string>
  json: unknown
}

/**
 * Un faux serveur à part, pour les routes de la campagne et le catalogue : chaque demande
 * est notée, puis relayée à lui (droits et état compris : un réglage relayé se relit), ou
 * reçoit la réponse que le test impose. `retouche` change le détail relayé, pour poser des
 * réglages que les données fictives n'ont pas.
 */
function serveur(
  imposees: Record<string, Reponse> = {},
  retouche: (detail: Record<string, unknown>) => void = () => undefined,
) {
  const demandes: Demande[] = []
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const relayer = async (request: FakeRequest): Promise<FakeReply> => {
    const reponse = await faux(`${TEST_API_BASE_URL}${request.path}?${request.query}`, {
      method: request.method,
      headers: {
        ...(request.access ? { Authorization: `Bearer ${fakeToken(request.access)}` } : {}),
        ...(request.json === null ? {} : { 'Content-Type': 'application/json' }),
      },
      body: request.json === null ? undefined : JSON.stringify(request.json),
    })
    const corps = await reponse.text()
    return { status: reponse.status, body: corps ? JSON.parse(corps) : undefined }
  }
  const overrides: Record<string, (request: FakeRequest) => Promise<FakeReply>> = {}
  for (const route of [
    DETAIL,
    REGLER,
    HISTORIQUE,
    CATALOGUE,
    `GET /campaigns/${DEMARREE}`,
    `PATCH /campaigns/${DEMARREE}`,
  ]) {
    overrides[route] = async (request) => {
      demandes.push({ route, query: Object.fromEntries(request.query), json: request.json })
      const imposee = imposees[route]
      if (imposee !== undefined) {
        return typeof imposee === 'function' ? imposee(request) : imposee
      }
      const reponse = await relayer(request)
      if (route === DETAIL && reponse.status === 200) {
        retouche(reponse.body as Record<string, unknown>)
      }
      return reponse
    }
  }
  return { demandes, fake: { overrides } }
}

async function ouvrir(
  chemin: string,
  imposees: Record<string, Reponse> = {},
  acces: AccessType = PM,
  retouche?: (detail: Record<string, unknown>) => void,
) {
  const { demandes, fake } = serveur(imposees, retouche)
  const monte = await mountAs(acces, App, chemin, { fake })
  await flushPromises()
  return { ...monte, demandes }
}

const texte = (wrapper: VueWrapper) => wrapper.find('main').text()
const reglages = (demandes: Demande[]) =>
  demandes.filter((d) => d.route === REGLER).map((d) => d.json)
const compte = (demandes: Demande[], route: string) =>
  demandes.filter((d) => d.route === route).length
/** Une réponse imposée qui ne fait que noter le réglage. */
const NOTER: FakeReply = { status: 422, body: { detail: [] } }

/** Le contrôle relié au libellé `libelle`, dans `dans` (toute la page par défaut). */
function champ(
  wrapper: VueWrapper,
  libelle: string,
  dans: DOMWrapper<Element> = wrapper.find('main'),
): DOMWrapper<HTMLInputElement> {
  const label = dans.findAll('label').find((l) => l.text().trim().startsWith(libelle))
  expect(label, `un libellé « ${libelle} »`).toBeDefined()
  const id = label!.attributes('for')
  expect(id, `le libellé « ${libelle} » désigne son champ`).toBeTruthy()
  return wrapper.find<HTMLInputElement>(`[id="${id}"]`)
}

/** Le bloc d'une règle : la section (ou le groupe) le plus intérieur qui nomme son code. */
function regle(wrapper: VueWrapper, code: string): DOMWrapper<Element> {
  const blocs = wrapper
    .findAll('main section, main fieldset')
    .filter((bloc) => bloc.text().includes(code))
  const interieur = blocs.find(
    (bloc) => !blocs.some((autre) => autre !== bloc && bloc.element.contains(autre.element)),
  )
  expect(interieur, `un bloc pour ${code}`).toBeDefined()
  return interieur!
}

const caseEcarter = (wrapper: VueWrapper, code: string) =>
  champ(wrapper, ECARTER, regle(wrapper, code))
const seuil = (wrapper: VueWrapper, code: string, parametre: string) =>
  champ(wrapper, parametre, regle(wrapper, code))

async function enregistrer(wrapper: VueWrapper) {
  await wrapper.find('main form').trigger('submit')
  await flushPromises()
}

/** Un réglage parti, avec ses listes triées : le serveur trie les règles écartées. */
function trie(reglage: unknown) {
  const copie = { ...(reglage as Record<string, unknown>) }
  if (Array.isArray(copie.disabled_rules)) copie.disabled_rules = [...copie.disabled_rules].sort()
  return copie
}

/** Le détail de la campagne 11 tel que le faux le rend, pour une réponse 200 imposée. */
async function detailDuFaux(acces: AccessType = PM): Promise<FakeReply> {
  const faux = createFakeTransport({ baseUrl: TEST_API_BASE_URL })
  const reponse = await faux(`${TEST_API_BASE_URL}/campaigns/${EN_PREPARATION}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${fakeToken(acces)}` },
  })
  return { status: 200, body: await reponse.json() }
}

// --------------------------------------------------------------------------
// Qui, et par où (précisions 1 et 8)
// --------------------------------------------------------------------------

describe('Configurer une campagne : qui, et par où', () => {
  it('nom et motif se règlent par le project manager et l’admin, jamais l’opérateur', () => {
    expect(can('projectManager', 'campaign.editSettings')).toBe(true)
    expect(can('admin', 'campaign.editSettings')).toBe(true)
    expect(can('operator', 'campaign.editSettings')).toBe(false)
  })

  it('témoin : l’opérateur ne règle rien', () => {
    expect(can('operator', 'campaign.editSettings')).toBe(false)
    expect(can('operator', 'campaign.editThresholds')).toBe(false)
  })

  for (const acces of ['projectManager', 'admin'] as const) {
    it(`${acces} : sur E9, « Configurer la campagne » mène au formulaire`, async () => {
      const { wrapper, router } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {}, acces)
      const lien = wrapper.findAll('main a').find((a) => a.text() === 'Configurer la campagne')
      expect(lien?.attributes('href')).toBe(CONFIGURER)
      await lien!.trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.path).toBe(CONFIGURER)
      expect(wrapper.find('main form').exists()).toBe(true)
    })

    // Troisième branche : ce témoin prouvait qu'une campagne démarrée n'avait pas de lien.
    // Démarrée, elle se règle désormais (contrat 0.82) : le lien s'y ouvre.
    it.fails(`${acces} : une campagne démarrée a son lien pour la configurer`, async () => {
      const { wrapper } = await ouvrir(`/campagnes/${DEMARREE}`, {}, acces)
      const lien = wrapper.findAll('main a').find((a) => a.text() === 'Configurer la campagne')
      expect(lien?.attributes('href')).toBe(`/campagnes/${DEMARREE}/configurer`)
    })
  }

  // Troisième branche : ce test prouvait qu'une campagne démarrée refusait le formulaire,
  // sans rien envoyer. Elle se règle désormais ; ce qui ne doit toujours pas partir, c'est
  // son motif, même identique (précision 6 d'architect).
  it.fails('une campagne démarrée : le formulaire, le motif en texte, jamais envoyé', async () => {
    const { wrapper, demandes } = await ouvrir(`/campagnes/${DEMARREE}/configurer`, {
      [`PATCH /campaigns/${DEMARREE}`]: NOTER,
    })
    expect(wrapper.find('main form').exists()).toBe(true)
    expect(texte(wrapper)).toContain(MOTIF_FIGE)
    expect(texte(wrapper)).toContain('LOT\\_DEMO\\_%')
    const valeurs = wrapper.findAll('main input').map((i) => (i.element as HTMLInputElement).value)
    expect(valeurs).not.toContain('LOT\\_DEMO\\_%')
    await seuil(wrapper, TRK, 'spacing').setValue('9')
    await enregistrer(wrapper)
    const partis = demandes.filter((d) => d.route === `PATCH /campaigns/${DEMARREE}`)
    expect(partis.map((d) => d.json)).toEqual([{ thresholds: { [TRK]: { spacing: 9 } } }])
  })

  it('témoin : l’opérateur n’atteint pas le formulaire, et rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER }, 'operator')
    expect(wrapper.find('main form').exists()).toBe(false)
    expect(reglages(demandes)).toEqual([])
  })
})

// --------------------------------------------------------------------------
// Les champs (précisions 1, 4 et 5)
// --------------------------------------------------------------------------

describe('Configurer une campagne : les champs', () => {
  it('les valeurs lues : nom, motif, règle écartée, seuils et leurs défauts', async () => {
    const { wrapper } = await ouvrir(CONFIGURER)
    expect(champ(wrapper, 'Nom').element.value).toBe('Campagne démo B')
    expect(champ(wrapper, 'Motif des noms de lots').element.value).toBe('LOT\\_DEMO\\_B\\_%')
    expect(caseEcarter(wrapper, GEO).element.checked).toBe(true)
    expect(caseEcarter(wrapper, TRK).element.checked).toBe(false)
    expect(seuil(wrapper, TRK, 'spacing').element.value).toBe('6')
    expect(seuil(wrapper, TRK, 'factor').element.value).toBe('')
    expect(regle(wrapper, TRK).text()).toContain('par défaut : 1')
    expect(regle(wrapper, TRK).text()).toContain('par défaut : déduite du lot')
    // Écartée : ses seuils sont masqués, avec la phrase.
    expect(regle(wrapper, GEO).text()).toContain(MASQUES)
    const libelles = regle(wrapper, GEO)
      .findAll('label')
      .map((l) => l.text())
    expect(libelles.some((l) => l.includes('tolerance_px'))).toBe(false)
  })

  it('le project manager voit la règle du développeur sans case ni champ', async () => {
    const { wrapper } = await ouvrir(CONFIGURER)
    const bloc = regle(wrapper, DEV)
    expect(bloc.text()).toContain(REGLEE_PAR_QC)
    expect(bloc.findAll('input')).toHaveLength(0)
  })

  it('l’admin règle aussi la règle du développeur', async () => {
    const { wrapper } = await ouvrir(CONFIGURER, {}, 'admin')
    expect(caseEcarter(wrapper, DEV).exists()).toBe(true)
    expect(seuil(wrapper, DEV, 'frame_gap').exists()).toBe(true)
    expect(regle(wrapper, DEV).text()).not.toContain(REGLEE_PAR_QC)
  })

  it('une valeur enregistrée s’affiche avec la virgule', async () => {
    const { wrapper } = await ouvrir(CONFIGURER, {}, PM, (detail) => {
      detail.thresholds = { [TRK]: { spacing: 6, factor: 1.5 } }
    })
    expect(seuil(wrapper, TRK, 'factor').element.value).toBe('1,5')
  })

  // Défaut trouvé à la validation de 096eb31 (qa) : le serveur admet un seuil de 1e-7
  // (strictement positif). Écrit par String(), il s'affichait « 1e-7 », que la lecture
  // stricte refuse : plus aucun réglage ne partait, sans que la personne ait touché ce champ.
  it('un seuil enregistré sous le millionième s’écrit en entier, sans rien bloquer', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER }, PM, (detail) => {
      detail.thresholds = { [TRK]: { spacing: 1e-7, factor: 0.000000123 } }
    })
    expect(seuil(wrapper, TRK, 'spacing').element.value).toBe('0,0000001')
    expect(seuil(wrapper, TRK, 'factor').element.value).toBe('0,000000123')
    await champ(wrapper, 'Nom').setValue('Campagne démo C')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ name: 'Campagne démo C' }])
  })

  it('un code hors catalogue déjà écarté : l’admin est prévenu qu’il sera retiré', async () => {
    const { wrapper } = await ouvrir(CONFIGURER, {}, 'admin', (detail) => {
      detail.disabled_rules = [GEO, SORTI]
    })
    expect(regle(wrapper, SORTI).text()).toMatch(/retiré/)
  })

  it('un code hors catalogue déjà écarté : le project manager le voit sans case', async () => {
    const { wrapper } = await ouvrir(CONFIGURER, {}, PM, (detail) => {
      detail.disabled_rules = [GEO, SORTI]
    })
    const bloc = regle(wrapper, SORTI)
    expect(bloc.text()).toContain(REGLEE_PAR_QC)
    expect(bloc.findAll('input')).toHaveLength(0)
  })
})

// --------------------------------------------------------------------------
// Ce qui part (précisions 3 et 5, section 10)
// --------------------------------------------------------------------------

describe('Configurer une campagne : ce qui part', () => {
  it('sans changement, rien ne part, et l’écran le dit', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(RIEN)
  })

  it('un seuil changé part seul, comme un nombre, puis l’écran mène à E9', async () => {
    const reponse = await detailDuFaux()
    const { wrapper, demandes, router } = await ouvrir(CONFIGURER, { [REGLER]: reponse })
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ thresholds: { [TRK]: { spacing: 8 } } }])
    expect(router.currentRoute.value.path).toBe(`/campagnes/${EN_PREPARATION}`)
  })

  for (const [saisi, envoye] of [
    ['8,5', 8.5],
    ['8.5', 8.5],
    ['1000000', 1_000_000],
    ['0,000001', 0.000001],
  ] as const) {
    it(`« ${saisi} » part comme ${envoye}`, async () => {
      const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
      await seuil(wrapper, TRK, 'spacing').setValue(saisi)
      await enregistrer(wrapper)
      expect(reglages(demandes)).toEqual([{ thresholds: { [TRK]: { spacing: envoye } } }])
    })
  }

  it('« 6,0 » vaut la valeur lue : rien ne part', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await seuil(wrapper, TRK, 'spacing').setValue('6,0')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(RIEN)
  })

  it('vider un seuil enregistré le rend au défaut : null', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await seuil(wrapper, TRK, 'spacing').setValue('')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ thresholds: { [TRK]: { spacing: null } } }])
  })

  it('vider un seuil jamais réglé ne change rien', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await seuil(wrapper, TRK, 'factor').setValue('2')
    await seuil(wrapper, TRK, 'factor').setValue('')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
  })

  it('« Revenir au défaut » vide le champ, et le défaut part en null', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER }, PM, (detail) => {
      detail.disabled_rules = []
      detail.thresholds = { [GEO]: { tolerance_px: 7 } }
    })
    const bouton = regle(wrapper, GEO)
      .findAll('button')
      .find((b) => b.text() === 'Revenir au défaut')
    await bouton!.trigger('click')
    expect(seuil(wrapper, GEO, 'tolerance_px').element.value).toBe('')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ thresholds: { [GEO]: { tolerance_px: null } } }])
  })

  // Ni `Number()` (« 0x10 » vaut 16, un blanc vaut 0), ni `parseFloat` (« 8abc » vaut 8) :
  // une forme stricte. Et rien qui deviendrait `NaN` ou l'infini, que JSON.stringify
  // écrirait `null`, c'est-à-dire « revenir au défaut » (section 10).
  for (const saisi of [
    'abc',
    '8abc',
    '0x10',
    '1e3',
    '-5',
    '0',
    '0,0',
    '1 000',
    'NaN',
    'Infinity',
    '1000000,5',
    '5,',
    ',5',
    '5,5,5',
  ]) {
    it(`« ${saisi} » ne part pas, et le champ est signalé`, async () => {
      const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
      await seuil(wrapper, TRK, 'spacing').setValue(saisi)
      await enregistrer(wrapper)
      expect(reglages(demandes)).toEqual([])
      expect(seuil(wrapper, TRK, 'spacing').attributes('aria-invalid')).toBe('true')
    })
  }

  it('cocher « Écarter » part en liste entière, et abandonne les seuils de la règle', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await seuil(wrapper, TRK, 'spacing').setValue('9')
    await caseEcarter(wrapper, TRK).setValue(true)
    await enregistrer(wrapper)
    expect(reglages(demandes).map(trie)).toEqual([{ disabled_rules: [GEO, TRK] }])
  })

  // Validation de 096eb31 (qa) : un mutant qui ne remettait pas les seuils à la case
  // cochée survivait, l'envoi les écartant de toute façon. Décochée, la règle rend les
  // seuils lus, pas ceux qui avaient été tapés.
  it('témoin : décocher « Écarter » rend les seuils lus, pas ceux tapés avant', async () => {
    const { wrapper } = await ouvrir(CONFIGURER)
    await seuil(wrapper, TRK, 'spacing').setValue('9')
    await caseEcarter(wrapper, TRK).setValue(true)
    await caseEcarter(wrapper, TRK).setValue(false)
    expect(seuil(wrapper, TRK, 'spacing').element.value).toBe('6')
  })

  // Validation de 096eb31 (qa) : un mutant qui vérifiait aussi un nom inchangé survivait.
  // Une campagne d'avant peut porter un nom hors des règles d'aujourd'hui : il ne doit pas
  // bloquer le réglage d'un seuil.
  it('témoin : un nom d’avant hors des règles ne bloque pas un autre réglage', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER }, PM, (detail) => {
      detail.name = 'Campagne démo B '
    })
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ thresholds: { [TRK]: { spacing: 8 } } }])
  })

  it('décocher la seule règle écartée part en liste vide', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await caseEcarter(wrapper, GEO).setValue(false)
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ disabled_rules: [] }])
  })

  it('la liste du project manager ne porte jamais ce qu’il ne règle pas', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER }, PM, (detail) => {
      detail.disabled_rules = [GEO, DEV, SORTI]
    })
    await caseEcarter(wrapper, GEO).setValue(false)
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([{ disabled_rules: [] }])
  })

  it('la liste de l’admin retire un code hors catalogue, qu’il ne peut pas renvoyer', async () => {
    const { wrapper, demandes } = await ouvrir(
      CONFIGURER,
      { [REGLER]: NOTER },
      'admin',
      (detail) => {
        detail.disabled_rules = [GEO, SORTI]
      },
    )
    await caseEcarter(wrapper, TRK).setValue(true)
    await enregistrer(wrapper)
    expect(reglages(demandes).map(trie)).toEqual([{ disabled_rules: [GEO, TRK] }])
  })

  it('le nom et le motif changés partent seuls', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await champ(wrapper, 'Nom').setValue('Campagne démo C')
    await champ(wrapper, 'Motif des noms de lots').setValue('LOT\\_DEMO\\_C\\_%')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([
      { name: 'Campagne démo C', dataset_pattern: 'LOT\\_DEMO\\_C\\_%' },
    ])
  })

  it('un nom vide ne part pas', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await champ(wrapper, 'Nom').setValue('')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
    expect(champ(wrapper, 'Nom').attributes('aria-invalid')).toBe('true')
  })

  it('la raison part avec un changement, jamais seule', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await champ(wrapper, 'Raison').setValue('Demande du client')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
    expect(texte(wrapper)).toContain(RIEN)
    await seuil(wrapper, TRK, 'spacing').setValue('7')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([
      { thresholds: { [TRK]: { spacing: 7 } }, reason: 'Demande du client' },
    ])
  })

  it('une raison de 501 points de code ne part pas ; de 500, elle part', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await seuil(wrapper, TRK, 'spacing').setValue('7')
    await champ(wrapper, 'Raison').setValue('é'.repeat(501))
    await enregistrer(wrapper)
    expect(reglages(demandes)).toEqual([])
    await champ(wrapper, 'Raison').setValue('😀'.repeat(500))
    await enregistrer(wrapper)
    expect(reglages(demandes)).toHaveLength(1)
  })

  it('le compte des modifications, et « Annuler les modifications »', async () => {
    const { wrapper } = await ouvrir(CONFIGURER)
    await champ(wrapper, 'Nom').setValue('Campagne démo C')
    await seuil(wrapper, TRK, 'spacing').setValue('7')
    expect(texte(wrapper)).toContain('2 modifications non enregistrées.')
    const annuler = wrapper
      .findAll('main button')
      .find((b) => b.text() === 'Annuler les modifications')
    await annuler!.trigger('click')
    await flushPromises()
    expect(champ(wrapper, 'Nom').element.value).toBe('Campagne démo B')
    expect(seuil(wrapper, TRK, 'spacing').element.value).toBe('6')
    expect(texte(wrapper)).not.toContain('modifications non enregistrées')
  })
})

// --------------------------------------------------------------------------
// Les refus
// --------------------------------------------------------------------------

async function apresUnRefus(reponse: Reponse, acces: AccessType = PM) {
  const monte = await ouvrir(CONFIGURER, { [REGLER]: reponse }, acces)
  await seuil(monte.wrapper, TRK, 'spacing').setValue('8')
  await enregistrer(monte.wrapper)
  return monte
}

describe('Configurer une campagne : les refus', () => {
  it('un 422 : la phrase générale, rien du serveur, ce qui a été tapé gardé', async () => {
    const { wrapper } = await apresUnRefus({
      status: 422,
      body: { detail: [{ type: 'x', loc: ['body'], msg: 'Secret-QA' }] },
    })
    expect(texte(wrapper)).toContain(MESSAGE_422)
    expect(texte(wrapper)).not.toContain('Secret-QA')
    expect(seuil(wrapper, TRK, 'spacing').element.value).toBe('8')
  })

  // Troisième branche : ce test prouvait qu'un 409 suivi d'une relecture « démarrée » le
  // disait, avec un lien. Démarrée, une campagne se règle encore : seul un motif changé
  // reçoit ce 409, et l'écran le dit en figeant le motif.
  it.fails(
    'un 409 sur un motif, campagne démarrée entre-temps : le motif devient du texte',
    async () => {
      let lectures = 0
      const { wrapper, demandes } = await ouvrir(CONFIGURER, {
        [REGLER]: { status: 409, body: { detail: 'Campagne déjà démarrée' } },
        [DETAIL]: async () => {
          const reponse = await detailDuFaux()
          if (lectures++ > 0) {
            Object.assign(reponse.body as object, {
              state: 'started',
              started_at: '2026-11-20T10:00:00Z',
            })
          }
          return reponse
        },
      })
      await champ(wrapper, 'Motif des noms de lots').setValue('LOT\\_DEMO\\_C\\_%')
      await enregistrer(wrapper)
      expect(compte(demandes, DETAIL)).toBe(2)
      expect(texte(wrapper)).toContain(ENTRE_TEMPS)
      const valeurs = wrapper
        .findAll('main input')
        .map((i) => (i.element as HTMLInputElement).value)
      expect(valeurs).not.toContain('LOT\\_DEMO\\_C\\_%')
    },
  )

  // Défaut trouvé à la validation de 096eb31 (qa) : feu vert d'architect, « si la
  // relecture échoue, l'état d'erreur ordinaire ». La relecture en échec gardait l'ancien
  // détail, et l'écran concluait au nom pris, peut-être à tort.
  it('un 409 dont la relecture échoue : l’état d’erreur, pas le nom pris', async () => {
    let lectures = 0
    const { wrapper } = await ouvrir(CONFIGURER, {
      [REGLER]: { status: 409, body: { detail: 'Campagne déjà démarrée' } },
      [DETAIL]: async () =>
        lectures++ === 0 ? detailDuFaux() : { status: 503, body: { detail: 'Indisponible' } },
    })
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    expect(lectures, 'la campagne est relue').toBe(2)
    expect(texte(wrapper)).not.toContain(MESSAGE_409)
    expect(texte(wrapper)).not.toContain(DEJA_DEMARREE)
    expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
  })

  // Validation de c3c2221 (qa) : le test précédent n'envoie qu'un seuil. Un mutant qui
  // concluait au nom pris quand la demande portait un nom, malgré la relecture en échec,
  // survivait.
  it('témoin : un nom envoyé, un 409, une relecture en échec : pas le nom pris', async () => {
    let lectures = 0
    const { wrapper } = await ouvrir(CONFIGURER, {
      [REGLER]: { status: 409, body: { detail: 'Conflit fictif' } },
      [DETAIL]: async () =>
        lectures++ === 0 ? detailDuFaux() : { status: 503, body: { detail: 'Indisponible' } },
    })
    await champ(wrapper, 'Nom').setValue('Campagne démo C')
    await enregistrer(wrapper)
    expect(lectures, 'la campagne est relue').toBe(2)
    expect(texte(wrapper)).not.toContain(MESSAGE_409)
    expect(champ(wrapper, 'Nom').attributes('aria-invalid')).not.toBe('true')
    expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
  })

  it('un 409, nom pris : sous « Nom », avec le focus', async () => {
    const { wrapper } = await ouvrir(CONFIGURER)
    await champ(wrapper, 'Nom').setValue('Campagne démo')
    await enregistrer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_409)
    expect(champ(wrapper, 'Nom').attributes('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(champ(wrapper, 'Nom').element)
  })

  it('un 404 : introuvable, comme E9', async () => {
    const { wrapper } = await apresUnRefus({
      status: 404,
      body: { detail: 'Campagne 11 inconnue' },
    })
    expect(texte(wrapper)).toContain(INTROUVABLE)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  it('un 403 : accès refusé à la place du formulaire, sans rien du serveur', async () => {
    const { wrapper } = await apresUnRefus(FORBIDDEN_REPLY)
    expect(texte(wrapper)).toContain('Cette page ne vous est pas ouverte.')
    expect(texte(wrapper)).not.toContain(TRAPPED_DETAIL)
    expect(wrapper.find('main img').exists()).toBe(false)
    expect(wrapper.find('main form').exists()).toBe(false)
  })

  for (const statut of [429, 502, 503]) {
    it(`un ${statut} : l’état d’erreur, sans nouvel envoi`, async () => {
      const { wrapper, demandes } = await apresUnRefus({
        status: statut,
        body: { detail: 'Indisponible' },
      })
      await flushPromises()
      expect(reglages(demandes)).toHaveLength(1)
      expect(texte(wrapper)).not.toContain(MESSAGE_422)
      expect(texte(wrapper)).not.toContain(PERDUE)
      expect(wrapper.find('main [role="alert"]').exists()).toBe(true)
    })
  }

  it('la réponse perdue : regarder l’historique avant de renvoyer', async () => {
    const { wrapper } = await apresUnRefus(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(texte(wrapper)).toContain(PERDUE)
  })

  it('le bouton est occupé pendant l’envoi, un second envoi ne part pas', async () => {
    const reponse = tenue()
    const { wrapper, demandes } = await ouvrir(CONFIGURER, { [REGLER]: reponse.handler })
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    await enregistrer(wrapper)
    const bouton = wrapper.findAll('main button').find((b) => b.text().includes('Enregistrer'))
    expect(bouton?.attributes('aria-busy') ?? bouton?.attributes('disabled')).toBeDefined()
    expect(reglages(demandes)).toHaveLength(1)
    reponse.liberer(NOTER)
    await flushPromises()
  })

  it('chaque envoi efface le refus précédent', async () => {
    let envois = 0
    const { wrapper } = await ouvrir(CONFIGURER, {
      [REGLER]: () => {
        if (envois++ === 0) return NOTER
        throw new TypeError('Failed to fetch')
      },
    })
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    expect(texte(wrapper)).toContain(MESSAGE_422)
    await enregistrer(wrapper)
    expect(texte(wrapper)).toContain(PERDUE)
    expect(texte(wrapper)).not.toContain(MESSAGE_422)
  })

  it('rien de tapé ne sort de l’écran : ni adresse, ni stockage', async () => {
    const { wrapper, router } = await ouvrir(CONFIGURER, { [REGLER]: NOTER })
    await champ(wrapper, 'Nom').setValue('Nom-secret-QA')
    await seuil(wrapper, TRK, 'spacing').setValue('424242')
    await champ(wrapper, 'Raison').setValue('Raison-secrete-QA')
    expect(router.currentRoute.value.fullPath).toBe(CONFIGURER)
    const stocke = [
      ...Object.keys(sessionStorage).map((cle) => sessionStorage.getItem(cle) ?? ''),
      ...Object.keys(localStorage).map((cle) => localStorage.getItem(cle) ?? ''),
    ].join(' ')
    for (const tape of ['Nom-secret-QA', '424242', 'Raison-secrete-QA']) {
      expect(stocke).not.toContain(tape)
    }
  })
})

// --------------------------------------------------------------------------
// Les demandes (précision 6)
// --------------------------------------------------------------------------

describe('Configurer une campagne : les demandes', () => {
  it('à l’arrivée : le détail et le catalogue, une fois chacun', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER)
    expect(wrapper.find('main form').exists()).toBe(true)
    expect([compte(demandes, DETAIL), compte(demandes, CATALOGUE)]).toEqual([1, 1])
  })

  it('après un 200 : E9 relit le détail et l’historique, une fois chacun', async () => {
    const { wrapper, demandes } = await ouvrir(CONFIGURER)
    await seuil(wrapper, TRK, 'spacing').setValue('8')
    await enregistrer(wrapper)
    expect(reglages(demandes)).toHaveLength(1)
    expect([compte(demandes, DETAIL), compte(demandes, HISTORIQUE)]).toEqual([2, 1])
    // Relayé au faux, le réglage se relit : E9 montre le nouveau seuil dans l'historique.
    expect(zone(wrapper, 'Historique des réglages').text()).toContain('8')
  })
})

// --------------------------------------------------------------------------
// L'historique sur E9 (section 3, précision 7)
// --------------------------------------------------------------------------

/** Les lignes de l'historique : les rangées du corps d'un tableau, ou les éléments de liste. */
function lignes(section: DOMWrapper<Element>): string[] {
  const rangees = section.findAll('tbody tr')
  return (rangees.length ? rangees : section.findAll('li')).map((l) => l.text())
}

describe('L’historique des réglages sur E9', () => {
  it('le project manager : la plus récente d’abord, « Vous » et « un autre responsable »', async () => {
    const { wrapper } = await ouvrir(`/campagnes/${EN_PREPARATION}`)
    const [recente, ancienne] = lignes(zone(wrapper, 'Historique des réglages'))
    expect(recente).toContain('Vous')
    expect(recente).toContain('Demande du client')
    expect(recente).toContain(TRK)
    expect(ancienne).toContain('un autre responsable')
    expect(ancienne).toContain(GEO)
  })

  it('l’admin : l’auteur de chaque ligne, jamais « Vous »', async () => {
    const { wrapper } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {}, 'admin')
    const section = zone(wrapper, 'Historique des réglages')
    expect(section.text()).toContain('idah-42')
    expect(section.text()).toContain('idah-77')
    expect(section.text()).not.toContain('Vous')
  })

  it('sans ligne : « Aucun changement enregistré. »', async () => {
    const { wrapper } = await ouvrir(`/campagnes/${DEMARREE}`)
    expect(zone(wrapper, 'Historique des réglages').text()).toContain(
      'Aucun changement enregistré.',
    )
  })

  it('un historique en erreur garde le détail affiché', async () => {
    const { wrapper } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {
      [HISTORIQUE]: { status: 503, body: { detail: 'Indisponible' } },
    })
    expect(wrapper.find('main h1').text()).toBe('Campagne démo B')
    expect(texte(wrapper)).toContain('Règles désactivées')
    expect(zone(wrapper, 'Historique des réglages').find('[role="alert"]').exists()).toBe(true)
  })

  it('un champ inconnu et une valeur inattendue s’affichent comme du texte', async () => {
    const { wrapper } = await ouvrir(`/campagnes/${EN_PREPARATION}`, {
      [HISTORIQUE]: {
        status: 200,
        body: {
          total: 1,
          limit: 50,
          offset: 0,
          changes: [
            {
              changed_at: '2026-11-20T10:00:00Z',
              field: 'champ_inconnu_qa',
              rule_code: null,
              param: null,
              old_value: { b: '<b>gras</b>' },
              new_value: null,
              reason: '<i>raison</i>',
              by_caller: false,
              changed_by: null,
            },
          ],
        },
      },
    })
    const section = zone(wrapper, 'Historique des réglages')
    expect(section.text()).toContain('champ_inconnu_qa')
    expect(section.text()).toContain('<b>gras</b>')
    expect(section.text()).toContain('<i>raison</i>')
    expect(section.find('b').exists()).toBe(false)
    expect(section.find('i').exists()).toBe(false)
  })

  it('changer de page ne relit que l’historique, 50 par page', async () => {
    const page = (request: FakeRequest): FakeReply => ({
      status: 200,
      body: {
        total: 150,
        limit: Number(request.query.get('limit')),
        offset: Number(request.query.get('offset')),
        changes: [],
      },
    })
    const { router, demandes } = await ouvrir(`/campagnes/${EN_PREPARATION}?page=2`, {
      [HISTORIQUE]: page,
    })
    await router.push(`/campagnes/${EN_PREPARATION}?page=3`)
    await flushPromises()
    const lectures = demandes.filter((d) => d.route === HISTORIQUE).map((d) => d.query)
    expect(lectures).toEqual([
      { limit: '50', offset: '50' },
      { limit: '50', offset: '100' },
    ])
    expect(compte(demandes, DETAIL)).toBe(1)
  })
})
