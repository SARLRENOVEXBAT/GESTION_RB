import type { Category, CurrencyCode, WalletType } from '../types/finance';

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string; locale: string }[] = [
  { code: 'EUR', symbol: '€', label: 'Euro (€)', locale: 'fr-FR' },
  { code: 'USD', symbol: '$', label: 'Dollar américain ($)', locale: 'en-US' },
  { code: 'MAD', symbol: 'DH', label: 'Dirham marocain (DH)', locale: 'fr-MA' },
  { code: 'DZD', symbol: 'DA', label: 'Dinar algérien (DA)', locale: 'fr-DZ' },
  { code: 'TND', symbol: 'DT', label: 'Dinar tunisien (DT)', locale: 'fr-TN' },
  { code: 'XOF', symbol: 'CFA', label: 'Franc CFA (XOF)', locale: 'fr-FR' },
  { code: 'CHF', symbol: 'CHF', label: 'Franc suisse (CHF)', locale: 'fr-CH' },
  { code: 'CAD', symbol: '$CA', label: 'Dollar canadien ($CA)', locale: 'fr-CA' },
  { code: 'GBP', symbol: '£', label: 'Livre sterling (£)', locale: 'en-GB' },
];

export const CUSTOM_EXPENSE_PARENT_GROUP = 'CATÉGORIES PERSONNALISÉES';

export const DEFAULT_CATEGORIES: Category[] = [
  // Dépenses (catégorie + sous-catégorie importées exactement depuis categories_money_lover_depenses_MAJUSCULES)
  { id: 'dep_restaurant', parentCategory: 'ALIMENTATION', name: 'RESTAURANT', type: 'expense', icon: 'utensils', color: '#496779' },
  { id: 'dep_assurances', parentCategory: 'ASSURANCES', name: 'ASSURANCES', type: 'expense', icon: 'shield', color: '#496779' },
  { id: 'dep_achat_ba_13', parentCategory: 'BA 13', name: 'ACHAT BA 13', type: 'expense', icon: 'hard-hat', color: '#36B7AE' },
  { id: 'dep_mo_ba13', parentCategory: 'BA 13', name: "MAIN-D'OEUVRE BA13", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_achat_agregat', parentCategory: 'BETON ARMÉ', name: 'ACHAT AGRÉGAT', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_achat_ciments', parentCategory: 'BETON ARMÉ', name: 'ACHAT CIMENTS', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_achat_coffrage', parentCategory: 'BETON ARMÉ', name: 'ACHAT COFFRAGE', type: 'expense', icon: 'home', color: '#F2D34F' },
  { id: 'dep_achat_ferraillage', parentCategory: 'BETON ARMÉ', name: 'ACHAT FERRAILLAGE', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_achats_beton', parentCategory: 'BETON ARMÉ', name: 'ACHATS BETON', type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_achats_hourdis', parentCategory: 'BETON ARMÉ', name: 'ACHATS HOURDIS', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_mo_coffreur', parentCategory: 'BETON ARMÉ', name: "MAIN-D'OEUVRE COFFREUR", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_mo_ferrailleur', parentCategory: 'BETON ARMÉ', name: "MAIN-D'OEUVRE FERRAILLEUR", type: 'expense', icon: 'hard-hat', color: '#496779' },
  { id: 'dep_polystyrene', parentCategory: 'BETON ARMÉ', name: 'POLYSTYRÈNE', type: 'expense', icon: 'hard-hat', color: '#36B7AE' },
  { id: 'dep_bureau_paperasse', parentCategory: 'BUREAU ET PAPERASSE', name: 'BUREAU ET PAPERASSE', type: 'expense', icon: 'home', color: '#36B7AE' },
  { id: 'gifts', parentCategory: 'CADEAUX & DONS', name: 'CADEAUX & DONS', type: 'expense', icon: 'gift', color: '#36B7AE' },
  { id: 'dep_achats_electricite', parentCategory: 'ÉLECTRICITÉ', name: 'ACHATS ÉLECTRICITÉ', type: 'expense', icon: 'heart', color: '#496779' },
  { id: 'dep_mo_electricite', parentCategory: 'ÉLECTRICITÉ', name: "MAIN-D'OEUVRE ÉLECTRICITÉ", type: 'expense', icon: 'sprout', color: '#36B7AE' },
  { id: 'dep_achats_platre', parentCategory: 'ENDUIT PLÂTRE', name: 'ACHATS PLÂTRE', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_mo_platre', parentCategory: 'ENDUIT PLÂTRE', name: "MAIN-D'OEUVRE PLATRE", type: 'expense', icon: 'heart', color: '#496779' },
  { id: 'dep_achat_etancheite_polys', parentCategory: 'ETANCHIETÉ', name: 'ACHAT ÉTANCHÉITÉ + POLYS', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_mo_etancheite', parentCategory: 'ETANCHIETÉ', name: "MAIN D'OEUVRE ÉTANCHÉITÉ", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_achats_peinture_facade', parentCategory: 'FAÇADE', name: 'ACHATS PEINTURE FAÇADE', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_agregat_facades', parentCategory: 'FAÇADE', name: 'AGRÉGAT FAÇADES', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_echafaudage_facades', parentCategory: 'FAÇADE', name: 'ÉCHAFAUDAGE FAÇADES', type: 'expense', icon: 'hard-hat', color: '#36B7AE' },
  { id: 'dep_mo_facades', parentCategory: 'FAÇADE', name: "MAIN-D'OEUVRE FAÇADES", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_mo_peintres', parentCategory: 'FAÇADE', name: "MAIN-D'OEUVRE PEINTRES", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_autres_factures_sp', parentCategory: 'FACTURES', name: 'AUTRES FACTURES DE SERVICES PUBLICS', type: 'expense', icon: 'banknote', color: '#F2D34F' },
  { id: 'dep_facture_eau', parentCategory: 'FACTURES', name: "FACTURE D'EAU", type: 'expense', icon: 'droplets', color: '#27AFC0' },
  { id: 'dep_facture_electricite', parentCategory: 'FACTURES', name: "FACTURE D'ÉLECTRICITÉ", type: 'expense', icon: 'zap', color: '#F2D34F' },
  { id: 'dep_facture_internet', parentCategory: 'FACTURES', name: "FACTURE D'INTERNET", type: 'expense', icon: 'receipt', color: '#36B7AE' },
  { id: 'housing', parentCategory: 'FACTURES', name: 'LOCATIONS', type: 'expense', icon: 'building', color: '#496779' },
  { id: 'dep_achats_factures', parentCategory: 'IMPOTS', name: 'ACHATS FACTURES', type: 'expense', icon: 'shopping-cart', color: '#496779' },
  { id: 'dep_paiement_cdi', parentCategory: 'IMPOTS', name: 'PAIEMENT C.D.I', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_paiements_cacobat', parentCategory: 'IMPOTS', name: 'PAIEMENTS CACOBAT', type: 'expense', icon: 'calculator', color: '#F2D34F' },
  { id: 'dep_paiements_cnas', parentCategory: 'IMPOTS', name: 'PAIEMENTS CNAS', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_paiements_comptable', parentCategory: 'IMPOTS', name: 'PAIEMENTS COMPTABLE', type: 'expense', icon: 'briefcase', color: '#36B7AE' },
  { id: 'dep_location_engins', parentCategory: 'LOCATION ENGINS ET CITERNES', name: 'LOCATION ENGINS ET CITERNES', type: 'expense', icon: 'truck', color: '#27AFC0' },
  { id: 'dep_achat_peinture_enduit', parentCategory: 'PEINTURE', name: 'ACHAT PEINTURE ET ENDUIT', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_mo_peintre', parentCategory: 'PEINTURE', name: "MAIN-D'OEUVRE PEINTRE", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_achat_brique', parentCategory: 'MAÇONNERIE ET ENDUIT CIMENT', name: 'ACHAT BRIQUE', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_achat_ciment', parentCategory: 'MAÇONNERIE ET ENDUIT CIMENT', name: 'ACHAT CIMENT', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_achats_agregat_macon', parentCategory: 'MAÇONNERIE ET ENDUIT CIMENT', name: 'ACHATS AGRÉGAT', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_mo_macon', parentCategory: 'MAÇONNERIE ET ENDUIT CIMENT', name: "MAIN-D'OEUVRE MAÇON", type: 'expense', icon: 'briefcase', color: '#36B7AE' },
  { id: 'dep_achat_cuisine_dressing', parentCategory: 'MENUISERIE BOIS', name: 'ACHAT CUISINE ET DRESSING', type: 'expense', icon: 'trees', color: '#F2D34F' },
  { id: 'dep_achat_porte', parentCategory: 'MENUISERIE BOIS', name: 'ACHAT PORTE', type: 'expense', icon: 'building', color: '#496779' },
  { id: 'dep_mo_porte', parentCategory: 'MENUISERIE BOIS', name: "MAIN-D'OEUVRE PORTE", type: 'expense', icon: 'trees', color: '#F2D34F' },
  { id: 'dep_quincaillerie_porte', parentCategory: 'MENUISERIE BOIS', name: 'QUINCAILLERIE PORTE', type: 'expense', icon: 'wrench', color: '#496779' },
  { id: 'dep_achats_ferronnerie', parentCategory: 'MENUISERIE MÉTALLIQUE', name: 'ACHATS FERRONNERIE', type: 'expense', icon: 'heart', color: '#496779' },
  { id: 'dep_mo_soudeur', parentCategory: 'MENUISERIE MÉTALLIQUE', name: "MAIN-D'OEUVRE SOUDEUR", type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_achats_fenetre_porte', parentCategory: 'MENUISERIE PVC FENÊTRE ET PF', name: 'ACHATS FENÊTRE ET PORTE', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_mo_fenetre_porte', parentCategory: 'MENUISERIE PVC FENÊTRE ET PF', name: "MAIN-D'OEUVRE FENÊTRE ET PORTE", type: 'expense', icon: 'image', color: '#F2D34F' },
  { id: 'dep_quincaillerie', parentCategory: 'MENUISERIE PVC FENÊTRE ET PF', name: 'QUINCAILLERIE', type: 'expense', icon: 'wrench', color: '#496779' },
  { id: 'dep_achat_plomberie', parentCategory: 'PLOMBERIE', name: 'ACHAT PLOMBERIE', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_mo_plomberie', parentCategory: 'PLOMBERIE', name: "MAIN-D'OEUVRE PLOMBERIE", type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_quincaillerie_divers', parentCategory: 'QUINCAILLERIE ET DIVERS', name: 'QUINCAILLERIE ET DIVERS', type: 'expense', icon: 'wrench', color: '#496779' },
  { id: 'dep_achats_agregats_sol', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: 'ACHATS AGRÉGATS', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  { id: 'dep_achats_dalle_sol', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: 'ACHATS DALLE DE SOL', type: 'expense', icon: 'heart', color: '#496779' },
  { id: 'dep_achats_faience', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: 'ACHATS FAÏENCE', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_mo_dalle_sol', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: "MAIN-D'OEUVRE DALLE DE SOL", type: 'expense', icon: 'users', color: '#E77B42' },
  { id: 'dep_mo_faience', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: "MAIN-D'OEUVRE FAÏENCE", type: 'expense', icon: 'heart', color: '#496779' },
  { id: 'dep_agents_securite', parentCategory: 'SALAIRE', name: 'AGENTS DE SÉCURITÉ', type: 'expense', icon: 'users', color: '#E77B42' },
  { id: 'dep_grutier', parentCategory: 'SALAIRE', name: 'GRUTIER', type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_ingenieur', parentCategory: 'SALAIRE', name: 'INGÉNIEUR', type: 'expense', icon: 'coins', color: '#496779' },
  { id: 'dep_ouvrier', parentCategory: 'SALAIRE', name: 'OUVRIER', type: 'expense', icon: 'users', color: '#E77B42' },
  { id: 'dep_secretaire', parentCategory: 'SALAIRE', name: 'SECRÉTAIRE', type: 'expense', icon: 'printer', color: '#36B7AE' },
  { id: 'health', parentCategory: 'SANTÉ ET FORME', name: 'SANTÉ ET FORME', type: 'expense', icon: 'heart-pulse', color: '#27AFC0' },
  { id: 'dep_deblais', parentCategory: 'TERRASSEMENT', name: 'DÉBLAIS', type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_decapage', parentCategory: 'TERRASSEMENT', name: 'DÉCAPAGE', type: 'expense', icon: 'users', color: '#D94B3D' },
  { id: 'dep_remblai', parentCategory: 'TERRASSEMENT', name: 'REMBLAI', type: 'expense', icon: 'truck', color: '#F2D34F' },
  { id: 'dep_transfert_sortant', parentCategory: 'TRANSFERT SORTANT', name: 'TRANSFERT SORTANT', type: 'expense', icon: 'wallet', color: '#6D8792' },
  { id: 'dep_transport_camion', parentCategory: 'TRANSPORTS', name: 'TRANSPORT CAMION', type: 'expense', icon: 'truck', color: '#F2D34F' },
  { id: 'dep_vehicle_maintenance', parentCategory: 'TRANSPORTS', name: 'VEHICLE MAINTENANCE', type: 'expense', icon: 'wrench', color: '#496779' },
  { id: 'dep_travaux_divers', parentCategory: 'TRAVAUX DIVERS', name: 'TRAVAUX DIVERS', type: 'expense', icon: 'newspaper', color: '#E77B42' },
  { id: 'dep_carburant', parentCategory: 'VOITURES', name: 'CARBURANT', type: 'expense', icon: 'car', color: '#F2D34F' },
  { id: 'dep_nettoyage', parentCategory: 'VOITURES', name: 'NETTOYAGE', type: 'expense', icon: 'truck', color: '#F2D34F' },

  // Revenus
  { id: 'inc_situation', name: 'Situation', type: 'income', icon: 'receipt', color: '#16A34A' },
  { id: 'inc_versement', name: 'Versement', type: 'income', icon: 'banknote', color: '#059669' },
  { id: 'inc_transfert_entrant', name: 'Transfert entrant', type: 'income', icon: 'wallet', color: '#0D9488' },
  { id: 'inc_virement', name: 'Virement', type: 'income', icon: 'landmark', color: '#2563EB' },
  { id: 'other_income', name: 'Autre revenu', type: 'income', icon: 'coins', color: '#64748B' },

  // Dettes
  { id: 'transfer', name: 'Dettes', type: 'transfer', icon: 'arrow-left-right', color: '#475569' },
];

/** Anciennes catégories conservées en fallback de lecture pour préserver l'historique existant */
export const LEGACY_CATEGORY_FALLBACK: Record<string, Category> = {
  food: { id: 'food', parentCategory: 'ALIMENTATION', name: 'ALIMENTATION', type: 'expense', icon: 'utensils', color: '#496779' },
  dep_ba_13: { id: 'dep_ba_13', parentCategory: 'BA 13', name: 'BA 13', type: 'expense', icon: 'hard-hat', color: '#496779' },
  dep_beton_arme: { id: 'dep_beton_arme', parentCategory: 'BETON ARMÉ', name: 'BETON ARMÉ', type: 'expense', icon: 'rocket', color: '#496779' },
  dep_electricite: { id: 'dep_electricite', parentCategory: 'ÉLECTRICITÉ', name: 'ÉLECTRICITÉ', type: 'expense', icon: 'zap', color: '#496779' },
  dep_enduit_platre: { id: 'dep_enduit_platre', parentCategory: 'ENDUIT PLÂTRE', name: 'ENDUIT PLÂTRE', type: 'expense', icon: 'home', color: '#36B7AE' },
  dep_etancheite: { id: 'dep_etancheite', parentCategory: 'ETANCHIETÉ', name: 'ETANCHIETÉ', type: 'expense', icon: 'truck', color: '#F2D34F' },
  dep_facade: { id: 'dep_facade', parentCategory: 'FAÇADE', name: 'FAÇADE', type: 'expense', icon: 'image', color: '#36B7AE' },
  bills: { id: 'bills', parentCategory: 'FACTURES', name: 'FACTURES', type: 'expense', icon: 'receipt', color: '#777777' },
  dep_impots: { id: 'dep_impots', parentCategory: 'IMPOTS', name: 'IMPOTS', type: 'expense', icon: 'book-open', color: '#27AFC0' },
  dep_lots_peinture: { id: 'dep_lots_peinture', parentCategory: 'PEINTURE', name: 'PEINTURE', type: 'expense', icon: 'shopping-cart', color: '#F2D34F' },
  dep_maconnerie_ciment: { id: 'dep_maconnerie_ciment', parentCategory: 'MAÇONNERIE ET ENDUIT CIMENT', name: 'MAÇONNERIE ET ENDUIT CIMENT', type: 'expense', icon: 'hard-hat', color: '#496779' },
  dep_menuiserie_bois: { id: 'dep_menuiserie_bois', parentCategory: 'MENUISERIE BOIS', name: 'MENUISERIE BOIS', type: 'expense', icon: 'trees', color: '#F2D34F' },
  dep_menuiserie_metallique: { id: 'dep_menuiserie_metallique', parentCategory: 'MENUISERIE MÉTALLIQUE', name: 'MENUISERIE MÉTALLIQUE', type: 'expense', icon: 'factory', color: '#F2D34F' },
  dep_menuiserie_pvc: { id: 'dep_menuiserie_pvc', parentCategory: 'MENUISERIE PVC FENÊTRE ET PF', name: 'MENUISERIE PVC FENÊTRE ET PF', type: 'expense', icon: 'image', color: '#F2D34F' },
  dep_plomberie: { id: 'dep_plomberie', parentCategory: 'PLOMBERIE', name: 'PLOMBERIE', type: 'expense', icon: 'wrench', color: '#6D8792' },
  dep_revetements_sol_mur: { id: 'dep_revetements_sol_mur', parentCategory: 'REVÊTEMENTS SOL ET MUR', name: 'REVÊTEMENTS SOL ET MUR', type: 'expense', icon: 'heart', color: '#496779' },
  dep_salaire: { id: 'dep_salaire', parentCategory: 'SALAIRE', name: 'SALAIRE', type: 'expense', icon: 'banknote', color: '#36B7AE' },
  dep_terrassement: { id: 'dep_terrassement', parentCategory: 'TERRASSEMENT', name: 'TERRASSEMENT', type: 'expense', icon: 'trees', color: '#F2D34F' },
  transport: { id: 'transport', parentCategory: 'TRANSPORTS', name: 'TRANSPORTS', type: 'expense', icon: 'truck', color: '#F2D34F' },
  dep_voitures: { id: 'dep_voitures', parentCategory: 'VOITURES', name: 'VOITURES', type: 'expense', icon: 'truck', color: '#F2D34F' },
  groceries: { id: 'groceries', name: 'Courses', type: 'expense', icon: 'shopping-cart', color: '#16A34A' },
  shopping: { id: 'shopping', name: 'Shopping', type: 'expense', icon: 'shopping-bag', color: '#DB2777' },
  entertainment: { id: 'entertainment', name: 'Loisirs', type: 'expense', icon: 'gamepad-2', color: '#0891B2' },
  coffee: { id: 'coffee', name: 'Café & Sorties', type: 'expense', icon: 'coffee', color: '#92400E' },
  education: { id: 'education', name: 'Éducation', type: 'expense', icon: 'graduation-cap', color: '#4F46E5' },
  travel: { id: 'travel', name: 'Voyages', type: 'expense', icon: 'plane', color: '#0284C7' },
  family: { id: 'family', name: 'Famille', type: 'expense', icon: 'users', color: '#E11D48' },
  other_expense: { id: 'other_expense', name: 'Autre dépense', type: 'expense', icon: 'tag', color: '#64748B' },
  salary: { id: 'salary', name: 'Salaire', type: 'income', icon: 'briefcase', color: '#16A34A' },
  freelance: { id: 'freelance', name: 'Freelance', type: 'income', icon: 'laptop', color: '#059669' },
  investment: { id: 'investment', name: 'Investissements', type: 'income', icon: 'trending-up', color: '#0D9488' },
  refund: { id: 'refund', name: 'Remboursement', type: 'income', icon: 'rotate-ccw', color: '#2563EB' },
  gift_income: { id: 'gift_income', name: 'Cadeau reçu', type: 'income', icon: 'gift', color: '#7C3AED' },
};

export const WALLET_TYPES: { type: WalletType; label: string; defaultIcon: string; defaultColor: string }[] = [
  { type: 'cash', label: 'Espèces', defaultIcon: 'banknote', defaultColor: '#16A34A' },
  { type: 'bank', label: 'Compte bancaire', defaultIcon: 'landmark', defaultColor: '#2563EB' },
  { type: 'savings', label: 'Épargne', defaultIcon: 'piggy-bank', defaultColor: '#0D9488' },
  { type: 'credit', label: 'Carte de crédit', defaultIcon: 'credit-card', defaultColor: '#7C3AED' },
];

export const COLOR_PALETTE = [
  '#16A34A',
  '#0D9488',
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#E11D48',
  '#EA580C',
  '#D97706',
  '#475569',
];

export const CUSTOM_CATEGORY_ICONS = [
  'utensils',
  'shopping-cart',
  'car',
  'truck',
  'fuel',
  'home',
  'building',
  'hard-hat',
  'wrench',
  'factory',
  'zap',
  'droplets',
  'receipt',
  'calculator',
  'shield',
  'shopping-bag',
  'heart-pulse',
  'heart',
  'gift',
  'briefcase',
  'users',
  'coins',
  'banknote',
  'trees',
  'printer',
  'book-open',
  'tag',
];

const PARENT_CATEGORY_ABBREVIATIONS: Record<string, string> = {
  'ALIMENTATION': 'ALIM',
  'ASSURANCES': 'ASSUR',
  'BA 13': 'BA13',
  'BETON ARMÉ': 'B.A',
  'BÉTON ARMÉ': 'B.A',
  'BUREAU ET PAPERASSE': 'BUREAU',
  'CADEAUX & DONS': 'CAD',
  'ÉLECTRICITÉ': 'ÉLEC',
  'ELECTRICITE': 'ÉLEC',
  'ENDUIT PLÂTRE': 'PLÂTRE',
  'ETANCHIETÉ': 'ÉTANCH',
  'ÉTANCHÉITÉ': 'ÉTANCH',
  'FAÇADE': 'FAÇ',
  'FACADE': 'FAÇ',
  'FACTURES': 'FACT',
  'IMPOTS': 'IMPÔT',
  'IMPÔTS': 'IMPÔT',
  'LOCATION ENGINS ET CITERNES': 'ENGINS',
  'PEINTURE': 'PEINT',
  'MAÇONNERIE ET ENDUIT CIMENT': 'MAÇON',
  'MENUISERIE BOIS': 'M.BOIS',
  'MENUISERIE MÉTALLIQUE': 'M.MÉT',
  'MENUISERIE PVC FENÊTRE ET PF': 'M.PVC',
  'PLOMBERIE': 'PLOMB',
  'QUINCAILLERIE ET DIVERS': 'QUINC',
  'REVÊTEMENTS SOL ET MUR': 'REVÊT',
  'SALAIRE': 'SAL',
  'SANTÉ ET FORME': 'SANTÉ',
  'TERRASSEMENT': 'TERRAS',
  'TRANSFERT SORTANT': 'TRANSF',
  'TRANSPORTS': 'TRANSP',
  'TRAVAUX DIVERS': 'TRV.DIV',
  'VOITURES': 'VOIT',
  'CATÉGORIES PERSONNALISÉES': 'PERSO',
};

const IGNORED_ABBR_WORDS = new Set([
  'DE',
  'DU',
  'DES',
  'ET',
  'LA',
  'LE',
  'LES',
  'EN',
  'AU',
  'AUX',
]);

export function getCategoryAbbreviation(parentCategory?: string): string {
  const raw = (parentCategory || '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase();
  if (PARENT_CATEGORY_ABBREVIATIONS[upper]) {
    return PARENT_CATEGORY_ABBREVIATIONS[upper];
  }
  const words = upper
    .replace(/[&/+]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !IGNORED_ABBR_WORDS.has(w));
  if (words.length === 0) return upper.slice(0, 5);
  if (words.length === 1) return words[0].slice(0, 5);
  return words
    .slice(0, 2)
    .map((w) => w.slice(0, 3))
    .join('.');
}

export function buildSubCategoryNameWithAbbr(
  subName: string,
  parentCategory?: string,
  maxLength?: number
): string {
  const name = subName.trim();
  const parent = parentCategory?.trim();
  if (!name) return '';
  if (!parent || parent.toLowerCase() === name.toLowerCase()) {
    return maxLength ? name.slice(0, maxLength).trim() : name;
  }
  const abbr = getCategoryAbbreviation(parent);
  if (!abbr) {
    return maxLength ? name.slice(0, maxLength).trim() : name;
  }
  const suffix = `(${abbr})`;
  if (name.toUpperCase().endsWith(suffix.toUpperCase())) {
    return maxLength ? name.slice(0, maxLength).trim() : name;
  }
  const joined = `${name} ${suffix}`;
  if (maxLength && joined.length > maxLength) {
    const allowedBaseLen = Math.max(1, maxLength - suffix.length - 1);
    return `${name.slice(0, allowedBaseLen).trimEnd()} ${suffix}`;
  }
  return joined;
}

export function formatSubCategoryLabel(
  cat: Pick<Category, 'name' | 'parentCategory'>
): string {
  return buildSubCategoryNameWithAbbr(cat.name, cat.parentCategory);
}

export function formatNumberWithThousands(
  value: number,
  options?: { minDecimals?: number; maxDecimals?: number }
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const maxDecimals = options?.maxDecimals ?? 2;
  const minDecimals =
    options?.minDecimals !== undefined
      ? options.minDecimals
      : Math.abs(safe) % 1 === 0
        ? 0
        : Math.min(2, maxDecimals);

  const fixed = Math.abs(safe).toFixed(maxDecimals);
  const [intPart, rawDec = ''] = fixed.split('.');
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');

  let decPart = rawDec.replace(/0+$/, '');
  if (decPart.length < minDecimals) {
    decPart = decPart.padEnd(minDecimals, '0');
  }

  const sign = safe < 0 ? '-' : '';
  return decPart.length > 0 ? `${sign}${groupedInt},${decPart}` : `${sign}${groupedInt}`;
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'EUR',
  options?: { hidden?: boolean; showSign?: boolean }
): string {
  if (options?.hidden) {
    return '••••••';
  }
  const absVal = Math.abs(amount);
  const formattedNumber = formatNumberWithThousands(absVal, {
    minDecimals: absVal % 1 === 0 ? 0 : 2,
    maxDecimals: 2,
  });

  const info = CURRENCIES.find((c) => c.code === currency) ?? CURRENCIES[0];
  const sign = amount < 0 ? '-' : options?.showSign && amount > 0 ? '+' : '';

  if (currency === 'USD' || currency === 'GBP') {
    return `${sign}${info.symbol}${formattedNumber}`;
  }
  return `${sign}${formattedNumber} ${info.symbol}`;
}

export function getAmountColorClass(
  amount: number,
  options?: { onDark?: boolean }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe > 0) {
    return options?.onDark ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400';
  }
  if (safe < 0) {
    return options?.onDark ? 'text-rose-400' : 'text-rose-600 dark:text-rose-400';
  }
  return options?.onDark ? 'text-white' : 'text-slate-600 dark:text-slate-400';
}

export function getMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  const date = new Date(y, m - 1, 1);
  const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const date = new Date(y, m - 1 + deltaMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
