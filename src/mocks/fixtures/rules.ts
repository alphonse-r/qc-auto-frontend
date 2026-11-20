/**
 * Données fictives : le catalogue des règles (GET /rules), de la forme du contrat 0.13.
 * Les codes reprennent ceux du backend ; les textes sont inventés pour l'exemple.
 * Une gravité inconnue (« URGENT ») vérifie qu'une valeur future s'affiche telle quelle.
 */
import type { Health, Rule } from '@/api/types'

export const RULES = [
  {
    code: 'TRK_KEYFRAME_SPACING',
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
    code: 'TRK_ABANDONED',
    scope: 'TRACK',
    severity: 'LOW',
    impact: 'OPÉRATEUR',
    recipient: 'Annotateur',
    description: "Repère un objet suivi qui s'arrête avant la fin de sa présence à l'écran.",
    recommendation: "Prolonger l'objet jusqu'à sa dernière image visible.",
    requires: ['TRACK_END'],
    note_title: 'Objet abandonné',
    note_action: "Prolonger l'objet jusqu'à sa dernière image visible.",
  },
  {
    code: 'GRP_LABEL_CONFLICT',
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
    code: 'CLS_UNDEFINED_RATE',
    scope: 'BATCH',
    severity: 'MEDIUM',
    impact: 'PROJET',
    recipient: 'Superviseur',
    description: 'Mesure la part des objets classés « indéterminé » sur tout le lot.',
    recommendation: 'Vérifier la consigne de classification avec les annotateurs.',
    requires: [],
    note_title: null,
    note_action: null,
  },
  {
    code: 'STR_EXPORT_INCOHERENT',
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
] satisfies Rule[]

export const HEALTH = { status: 'ok', database: 'ok', rules: RULES.length } satisfies Health
