import type { RouteRecordRaw } from 'vue-router'

import { ACCESS_TYPES, landingRoute, type AccessType } from '@/auth/access'
import { PERMISSIONS } from '@/auth/permissions'
import { useSessionStore } from '@/auth/session'
import CampaignCreateView from '@/views/CampaignCreateView.vue'
import CampaignSettingsView from '@/views/CampaignSettingsView.vue'
import CampaignStartView from '@/views/CampaignStartView.vue'
import CampaignsView from '@/views/CampaignsView.vue'
import CampaignStatsView from '@/views/CampaignStatsView.vue'
import CampaignView from '@/views/CampaignView.vue'
import DocsView from '@/views/DocsView.vue'
import GlobalStatsView from '@/views/GlobalStatsView.vue'
import StatsAlertsView from '@/views/StatsAlertsView.vue'
import LaunchRunView from '@/views/LaunchRunView.vue'
import LoginView from '@/views/LoginView.vue'
import LotHistoryView from '@/views/LotHistoryView.vue'
import LotsView from '@/views/LotsView.vue'
import MyVideosView from '@/views/MyVideosView.vue'
import MyViolationsView from '@/views/MyViolationsView.vue'
import ProjectsView from '@/views/ProjectsView.vue'
import ProjectView from '@/views/ProjectView.vue'
import RunDetailView from '@/views/RunDetailView.vue'
import RunViolationsView from '@/views/RunViolationsView.vue'
import TeamAccountsView from '@/views/TeamAccountsView.vue'
import UsersView from '@/views/UsersView.vue'
import UserView from '@/views/UserView.vue'
import AccessDeniedView from '@/views/states/AccessDeniedView.vue'
import NotFoundView from '@/views/states/NotFoundView.vue'

const PM_AND_ADMIN: readonly AccessType[] = ['projectManager', 'admin']

/**
 * Les écrans, leur adresse et à qui ils sont ouverts (docs/ux/parcours.md, section 4).
 */
export const routes: RouteRecordRaw[] = [
  {
    path: '/connexion',
    name: 'login',
    component: LoginView,
    meta: { title: 'Connexion', public: true },
  },
  {
    // L'écran d'arrivée dépend du type d'accès (regles.md, section 10). Sans session, la
    // connexion, sans adresse de retour : renvoyer vers /lots y mènerait un opérateur, qui
    // n'y a pas accès. Un compte sans type d'accès prévu voit « Accès non prévu ».
    path: '/',
    name: 'home',
    redirect: () => {
      const session = useSessionStore()
      if (session.me === null && !session.startupError) {
        return { name: 'login' }
      }
      return session.access ? landingRoute(session.access) : { name: 'lots' }
    },
  },
  {
    path: '/lots',
    name: 'lots',
    component: LotsView,
    meta: { title: 'Lots', access: PM_AND_ADMIN, section: 'lots' },
  },
  {
    path: '/lots/:dataset',
    name: 'lot',
    component: LotHistoryView,
    meta: { title: 'Historique du lot', access: PM_AND_ADMIN, section: 'lots' },
  },
  {
    path: '/controles/:runId(\\d+)',
    name: 'run',
    component: RunDetailView,
    meta: { title: 'Détail du contrôle', access: PM_AND_ADMIN, section: 'lots' },
  },
  {
    path: '/controles/:runId(\\d+)/alertes',
    name: 'run-violations',
    component: RunViolationsView,
    meta: { title: 'Alertes du contrôle', access: PM_AND_ADMIN, section: 'lots' },
  },
  {
    // Réservé à l'opérateur : GET /me/violations ne désigne personne d'autre que l'appelant.
    path: '/mes-alertes',
    name: 'my-violations',
    component: MyViolationsView,
    meta: { title: 'Mes alertes', access: ['operator'], section: 'my-violations' },
  },
  {
    // Ses lots en cours et le contrôle des vidéos qui lui sont assignées (contrat 0.115) :
    // l'opérateur seul à l'écran ; le serveur refuse l'admin et le gestionnaire du lot.
    path: '/controler-mes-videos',
    name: 'my-videos',
    component: MyVideosView,
    meta: { title: 'Contrôler mes vidéos', access: ['operator'], section: 'my-videos' },
  },
  {
    path: '/lancer',
    name: 'launch',
    component: LaunchRunView,
    // Le project manager n'y lance que des essais (contrat 0.110, ADR 0009).
    meta: {
      title: 'Lancer un contrôle',
      titleFor: { projectManager: 'Lancer un essai' },
      access: PERMISSIONS['trial.launch'],
      section: 'launch',
    },
  },
  {
    // Les projets de l'appelant (contrat 0.70, ligne U) : l'écran d'arrivée du project
    // manager ; l'admin n'y voit que des identifiants.
    path: '/projets',
    name: 'projects',
    component: ProjectsView,
    meta: { title: 'Projets', access: PM_AND_ADMIN, section: 'projects' },
  },
  {
    // Un projet et ses campagnes. L'identifiant se vérifie dans l'écran, avant toute demande.
    path: '/projets/:projectId',
    name: 'project',
    component: ProjectView,
    meta: { title: 'Projet', access: PM_AND_ADMIN, section: 'projects' },
  },
  {
    path: '/campagnes',
    name: 'campaigns',
    component: CampaignsView,
    // Lecture seule, pour l'admin et le project manager, qui ne reçoit que les campagnes
    // de ses projets (contrat 0.65, ADR 0006).
    meta: { title: 'Réglages de contrôle', access: PM_AND_ADMIN, section: 'campaigns' },
  },
  {
    // Créer une campagne (contrat 0.80, ligne I) : ouvert à qui a le droit de créer.
    path: '/campagnes/nouvelle',
    name: 'campaign-new',
    component: CampaignCreateView,
    meta: {
      title: 'Nouveaux réglages de contrôle',
      access: PERMISSIONS['campaign.create'],
      section: 'campaigns',
    },
  },
  {
    path: '/campagnes/:campaignId(\\d+)',
    name: 'campaign',
    component: CampaignView,
    meta: { title: 'Réglages de contrôle', access: PM_AND_ADMIN, section: 'campaigns' },
  },
  {
    // Configurer une campagne en préparation (contrat 0.79, ligne I) : ce que la personne
    // règle se décide sur le droit que le serveur rend avec le détail.
    path: '/campagnes/:campaignId(\\d+)/configurer',
    name: 'campaign-settings',
    component: CampaignSettingsView,
    meta: {
      title: 'Modifier les réglages',
      access: PERMISSIONS['campaign.editSettings'],
      section: 'campaigns',
    },
  },
  {
    // Activer les réglages d'une campagne en préparation (POST /campaigns/{id}/start,
    // contrats 0.82 et 0.94) : la page est la confirmation d'un geste sans retour.
    path: '/campagnes/:campaignId(\\d+)/activer',
    name: 'campaign-start',
    component: CampaignStartView,
    meta: {
      title: 'Activer les réglages',
      access: PERMISSIONS['campaign.start'],
      section: 'campaigns',
    },
  },
  {
    // L'ancienne adresse de l'activation : un lien gardé continue de marcher (décision du
    // chef de projet, 2026-11-26). La garde de navigation s'applique à l'arrivée.
    path: '/campagnes/:campaignId(\\d+)/demarrer',
    redirect: (to) => ({ name: 'campaign-start', params: { campaignId: to.params.campaignId } }),
  },
  {
    // Les statistiques d'une campagne, pour l'admin et le project manager de ses projets
    // (contrat 0.67, ligne R, première branche) : le serveur lui rend ses chiffres filtrés.
    path: '/campagnes/:campaignId(\\d+)/statistiques',
    name: 'campaign-stats',
    component: CampaignStatsView,
    meta: { title: 'Statistiques de ces réglages', access: PM_AND_ADMIN, section: 'campaigns' },
  },
  {
    // Les statistiques de l'ensemble, pour l'admin et le project manager, qui ne reçoit
    // que les campagnes de ses projets (contrat 0.69, ligne R, seconde branche).
    path: '/statistiques',
    name: 'stats',
    component: GlobalStatsView,
    meta: { title: 'Statistiques', access: PM_AND_ADMIN, section: 'stats' },
  },
  {
    // L'onglet « Docs » (maquette e13, demande 7 de décembre) : les règles expliquées, d'après
    // GET /rules, pour les trois profils.
    path: '/docs',
    name: 'docs',
    component: DocsView,
    // Pas de rubrique : « Docs » n'est pas une entrée du menu.
    meta: { title: 'Docs', access: ['operator', 'projectManager', 'admin'] },
  },
  {
    // Le détail des alertes (contrat 0.128, maquette e14, demande 5 de décembre) : mêmes
    // droits et même périmètre que les statistiques ; les filtres dans l'adresse.
    path: '/statistiques/alertes',
    name: 'stats-alerts',
    component: StatsAlertsView,
    meta: { title: 'Détail des alertes', access: PM_AND_ADMIN, section: 'stats' },
  },
  {
    // Les personnes qui ont ouvert QC-auto, et le blocage (contrat 0.104, ADR 0008) : pour
    // l'admin seulement ; le serveur répond 403 à tout autre appelant.
    path: '/utilisateurs',
    name: 'users',
    component: UsersView,
    meta: { title: 'Utilisateurs', access: PERMISSIONS['users.manage'], section: 'users' },
  },
  {
    // Les comptes de l'équipe (contrat 0.122, ADR 0010) : un onglet de « Utilisateurs »,
    // pour l'admin seulement ; le titre de l'onglet ne porte ni nom ni e-mail.
    path: '/utilisateurs/comptes',
    name: 'team-accounts',
    component: TeamAccountsView,
    meta: {
      title: "Comptes de l'équipe",
      access: PERMISSIONS['users.manage'],
      section: 'users',
    },
  },
  {
    // Le titre de l'onglet ne porte ni nom ni e-mail (maquette e10, données personnelles).
    path: '/utilisateurs/:userId(\\d+)',
    name: 'user',
    component: UserView,
    meta: { title: 'Utilisateur', access: PERMISSIONS['users.manage'], section: 'users' },
  },
  {
    // Repli seulement : un écran refusé affiche « Accès refusé » à sa propre adresse.
    path: '/acces-refuse',
    name: 'access-denied',
    component: AccessDeniedView,
    meta: { title: 'Accès refusé', access: ACCESS_TYPES },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { title: 'Page introuvable', access: ACCESS_TYPES },
  },
]
