/**
 * Données fictives : le catalogue des règles (GET /rules), de la forme du contrat 0.13.
 * Les codes reprennent ceux du backend ; les textes sont inventés pour l'exemple. Depuis le
 * contrat 0.136, chaque règle porte son titre et sa famille ; comme au backend, une règle
 * qui a une note reprend son titre.
 * Une gravité inconnue (« URGENT ») vérifie qu'une valeur future s'affiche telle quelle.
 */
import type { Health, Rule } from '@/api/types'

export const RULES = [
  {
    code: 'TRK_KEYFRAME_SPACING',
    title: 'Images-clés trop espacées',
    family: { code: 'TRK', label: 'Suivi' },
    scope: 'TRACK',
    severity: 'MEDIUM',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Vérifie l'écart entre deux images-clés d'un même objet.",
    recommendation: "Ajouter des images-clés là où l'écart dépasse la consigne de la campagne.",
    requires: [],
    note_title: 'Images-clés trop espacées',
    note_action: "Ajouter une image-clé dans cet intervalle pour respecter l'écart demandé.",
    // Contrat 0.18 : le vrai défaut de spacing est null (valeur déduite du lot), et non 5 ;
    // la règle a aussi factor, de défaut 1 (relevé par qa, ajouté avec E9).
    params: [
      { name: 'spacing', default: null },
      { name: 'factor', default: 1 },
    ],
  },
  {
    code: 'GEO_OUT_OF_BOUNDS',
    title: "Boîte hors de l'image",
    family: { code: 'GEO', label: 'Géométrie' },
    scope: 'KEYFRAME',
    severity: 'HIGH',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Repère une boîte qui sort du cadre de l'image.",
    recommendation: "Ramener la boîte dans le cadre de l'image.",
    requires: ['MEDIA_DIMENSIONS'],
    params: [{ name: 'tolerance_px', default: 4 }],
    note_title: "Boîte hors de l'image",
    note_action: "Ramener la boîte dans le cadre de l'image.",
  },
  {
    // Contrat 0.94 : TRK_ABANDONED sort du catalogue ; TRK_SEGMENT_JUMP y entre. Le code
    // retiré reste écarté dans la campagne fictive 7, qui le montre « sorti du catalogue ».
    code: 'TRK_SEGMENT_JUMP',
    title: 'Saut de trajectoire',
    family: { code: 'TRK', label: 'Suivi' },
    scope: 'TRACK',
    severity: 'LOW',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Repère un saut de position d'un objet suivi entre deux images voisines.",
    recommendation: "Vérifier la position de l'objet de part et d'autre du saut.",
    requires: [],
    note_title: 'Saut de trajectoire',
    note_action: "Vérifier la position de l'objet de part et d'autre du saut.",
  },
  {
    code: 'GRP_LABEL_CONFLICT',
    title: 'Catégories en conflit',
    family: { code: 'GRP', label: 'Groupes' },
    scope: 'GROUP',
    severity: 'URGENT',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Repère deux catégories incompatibles sur un même groupe d'objets.",
    recommendation: 'Choisir une seule catégorie pour le groupe.',
    requires: ['REFERENTIAL'],
    note_title: 'Catégories en conflit',
    note_action: 'Choisir une seule catégorie pour le groupe.',
  },
  {
    // Destinée à l'annotateur depuis la PR 79 du backend, qui n'en destine plus aucune au
    // project manager (« Superviseur »).
    code: 'CLS_UNDEFINED_RATE',
    title: "Trop d'objets restés indéterminés",
    family: { code: 'CLS', label: 'Classification' },
    scope: 'BATCH',
    severity: 'MEDIUM',
    impact: 'PROJET',
    recipient: 'Annotateur',
    description: 'Mesure la part des objets classés « indéterminé » sur tout le lot.',
    recommendation: 'Vérifier la consigne de classification avec les annotateurs.',
    requires: [],
    note_title: null,
    note_action: null,
  },
  {
    code: 'STR_EXPORT_INCOHERENT',
    title: 'Export du lot incohérent',
    family: { code: 'STR', label: 'Structure' },
    scope: 'MEDIA',
    severity: 'BLOCKING',
    impact: 'SYSTÈME',
    recipient: 'Développeur',
    description: "Repère une incohérence de structure dans l'export du lot.",
    recommendation: "Signaler le lot à l'équipe QC-auto.",
    requires: [],
    // Un seuil sur une règle du développeur : réglable par l'admin seul (contrat 0.79).
    params: [{ name: 'frame_gap', default: 2 }],
    note_title: null,
    note_action: null,
  },
  {
    // Contrat 0.94 : une règle d'attributs, qui lit les propriétés des objets. Ses
    // paramètres sont des textes : aucun ne se lit dans GET /rules ni ne se règle.
    code: 'ATT_INVALID_VALUE',
    title: 'Valeur d’attribut non permise',
    family: { code: 'ATT', label: 'Attributs' },
    scope: 'OBJECT',
    severity: 'MEDIUM',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Repère une valeur d'attribut hors de la liste permise.",
    recommendation: "Choisir une valeur d'attribut de la liste permise.",
    requires: ['PROPERTIES'],
    params: [],
    note_title: 'Valeur d’attribut non permise',
    note_action: "Choisir une valeur d'attribut de la liste permise.",
  },
] satisfies Rule[]

export const HEALTH = { status: 'ok', database: 'ok', rules: RULES.length } satisfies Health
