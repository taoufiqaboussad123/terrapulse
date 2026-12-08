"""KPI registry: one line per indicator. Existing IDs of KPI_CATALOG_GOLD.md are kept; the others are new."""
from __future__ import annotations

import pandas as pd

R30, R20 = "1991-2020", "2001-2020"
COLUMNS = ["domain", "label_fr", "unit", "priority", "observation_type", "aggregation", "baseline", "definition_fr"]
INDICATORS = {
    "CLI_RAINFALL_MM": ("climat", "Pluie", "mm", "P0", "satellite_estimate", "sum", None, "Moyenne spatiale pondérée par la surface, cumul des jours complets. Mois ou campagne (septembre à août). Séries CHIRPS et IMERG séparées."),
    "CLI_RAIN_ANOMALY_PCT": ("climat", "Écart de pluie à la normale", "%", "P0", "derived", "none", R30, "100 × (P − normale) / normale du même mois. Absent si la normale est inférieure à 5 mm."),
    "CLI_SEASON_RAIN_CUM_PCT": ("climat", "Pluie de campagne par rapport à la normale", "% de la normale", "P0", "derived", "none", R30, "100 × cumul depuis septembre / cumul normal à la même date. 100 = normale. Le catalogue précédent publiait ce ratio moins 100."),
    "CLI_SPI_1": ("climat", "SPI 1 mois", "indice", "P1", "derived", "none", R30, "Pluie cumulée, loi gamma ajustée par mois calendaire, probabilité des zéros traitée à part, transformée en loi normale, bornée à ±3,5."),
    "CLI_SPI_3": ("climat", "SPI 3 mois", "indice", "P1", "derived", "none", R30, "Comme CLI_SPI_1 sur 3 mois."),
    "CLI_SPI_6": ("climat", "SPI 6 mois", "indice", "P1", "derived", "none", R30, "Comme CLI_SPI_1 sur 6 mois."),
    "CLI_SPI_12": ("climat", "SPI 12 mois", "indice", "P1", "derived", "none", R30, "Comme CLI_SPI_1 sur 12 mois."),
    "CLI_DRY_SPELL_MAX_DAYS": ("climat", "Plus longue période sèche", "jours", "P0", "derived", "none", None, "Jours consécutifs sous 1 mm (moyenne du territoire). Un jour manquant interrompt la série. Année civile, ou saison octobre–avril."),
    "CLI_WET_SPELL_MAX_DAYS": ("climat", "Plus longue période humide", "jours", "P0", "derived", "none", None, "Jours consécutifs à 1 mm ou plus, mêmes règles."),
    "CLI_RX1DAY_MM": ("climat", "Pluie maximale en 1 jour", "mm", "P0", "derived", "none", None, "Maximum annuel de la pluie journalière moyenne du territoire, année complète."),
    "CLI_RX5DAY_MM": ("climat", "Pluie maximale en 5 jours", "mm", "P0", "derived", "none", None, "Maximum annuel du cumul glissant de 5 jours complets."),
    "CLI_RAIN_PEAK_30MIN_MMH": ("climat", "Intensité maximale en 30 min", "mm/h", "P0", "satellite_estimate", "none", None, "Maximum mensuel de l'intensité moyenne du territoire (IMERG). Ce n'est pas le maximum d'un pixel ni d'une station."),
    "CLI_RAIN_PEAK_1H_MM": ("climat", "Pluie maximale en 1 h", "mm", "P0", "satellite_estimate", "none", None, "Maximum mensuel du cumul glissant, fenêtres complètes seulement."),
    "CLI_RAIN_PEAK_3H_MM": ("climat", "Pluie maximale en 3 h", "mm", "P0", "satellite_estimate", "none", None, "Comme CLI_RAIN_PEAK_1H_MM sur 3 h."),
    "CLI_RAIN_PEAK_6H_MM": ("climat", "Pluie maximale en 6 h", "mm", "P0", "satellite_estimate", "none", None, "Comme CLI_RAIN_PEAK_1H_MM sur 6 h."),
    "CLI_TEMP_MEAN_C": ("climat", "Température moyenne", "°C", "P0", "reanalysis", "mean", None, "Moyenne mensuelle de la température de l'air à 2 m."),
    "CLI_TEMP_ANOMALY_C": ("climat", "Anomalie de température", "°C", "P0", "derived", "none", R20, "Température du mois moins moyenne du même mois."),
    "CLI_ROOTZONE_SOIL_M3M3": ("climat", "Humidité du sol 0–100 cm", "m³/m³", "P0", "reanalysis", "mean", None, "0,07 × couche 1 + 0,21 × couche 2 + 0,72 × couche 3. Profondeur fixe, pas celle des racines d'une culture."),
    "CLI_ROOTZONE_SOIL_PCTL": ("climat", "Rang de l'humidité du sol 0–100 cm", "percentile", "P0", "derived", "none", R20, "Rang du mois parmi les mêmes mois de la référence (20 valeurs, donc une résolution de l'ordre de 5 points)."),
    "CLI_SOIL_MOISTURE_Z": ("climat", "Anomalie d'humidité du sol 7–28 cm", "écart-type", "P0", "derived", "none", R20, "Écart à la moyenne du même mois, divisé par l'écart-type."),
    "HYD_DISCHARGE_MEAN_M3S": ("eau", "Débit moyen simulé", "m³/s", "P0", "simulation", "none", None, "Moyenne mensuelle du débit GloFAS au point, mois complets. Simulation, pas une mesure."),
    "HYD_ZERO_FLOW_DAYS": ("eau", "Jours sans débit simulé", "jours", "P0", "simulation", "sum", None, "Nombre de jours du mois à débit simulé nul."),
    "HYD_FLOW_DURATION_M3S": ("eau", "Débit classé simulé", "m³/s", "P0", "simulation", "none", "2018-2025", "Débit dépassé q % du temps sur toute la série (q10, q50, q90). Série courte."),
    "EAU_RESERVOIR_STOCK": ("eau", "Réserve des barrages du Loukkos", "Mm³", "P0", "official_candidate", "none", None, "Bulletin Maa Dialna lu par OCR, en attente de revue visuelle. Échelle du bassin."),
    "EAU_FILL_RATE": ("eau", "Taux de remplissage des barrages", "%", "P0", "derived", "none", None, "100 × réserve / capacité, même date et même périmètre."),
    "EAU_FILL_YOY_PP": ("eau", "Écart du remplissage à l'année précédente", "pp", "P0", "derived", "none", None, "Taux du jour moins taux publié pour la même date de l'année précédente."),
    "EAU_STOCK_DAILY_CHANGE": ("eau", "Variation journalière de la réserve", "Mm³/jour", "P0", "derived", "none", None, "Différence entre deux bulletins, divisée par les jours écoulés. Ce n'est pas un apport."),
    "EAU_HOUSEHOLD_PIPED_WATER_PCT": ("eau", "Ménages avec eau courante", "% des ménages", "P0", "official", "household_weighted", None, "RGPH 2014, ménages. Ensemble, urbain, rural. La commune de Tanger est la moyenne pondérée de ses quatre arrondissements."),
    "EAU_HOUSEHOLD_SEWER_PCT": ("eau", "Ménages raccordés à l'égout public", "% des ménages", "P0", "official", "household_weighted", None, "RGPH 2014, évacuation des eaux usées par le réseau public."),
    "EAU_HOUSEHOLD_SEPTIC_PCT": ("eau", "Ménages avec fosse septique", "% des ménages", "P0", "official", "household_weighted", None, "RGPH 2014."),
    "EAU_PIPED_WATER_GAP_PP": ("eau", "Écart urbain–rural d'accès à l'eau courante", "pp", "P0", "derived", "none", None, "Part urbaine moins part rurale, RGPH 2014."),
    "EAU_ONEE_PRODUCTION_M3": ("eau", "Production d'eau potable ONEE", "m³", "P0", "official", "sum", None, "Annuaire statistique des régions 2021, année 2020. Lieu de production, pas de consommation."),
    "EAU_ONEE_SALES_SUBSCRIBERS_M3": ("eau", "Ventes ONEE aux abonnés", "m³", "P0", "official", "sum", None, "Même source. Exclut les clients des régies et concessionnaires."),
    "EAU_ONEE_SALES_UTILITIES_M3": ("eau", "Ventes ONEE aux régies et concessionnaires", "m³", "P0", "official", "sum", None, "Même source."),
    "EAU_ONEE_SUBSCRIBERS": ("eau", "Abonnés ONEE", "abonnés", "P0", "official", "sum", None, "Abonnés directs de l'ONEE seulement : faible là où un distributeur local sert la ville."),
    "EAU_ONEE_SURFACE_PRODUCTION_M3": ("eau", "Production ONEE à partir des eaux de surface", "m³", "P0", "official", "sum", None, "Par barrage ou prise d'eau, 2018 à 2020 (catégorie = ouvrage). 2019 provisoire, 2018 révisé."),
    "AGR_CEREAL_AREA": ("agriculture", "Superficie céréalière", "1 000 ha", "P0", "official", "sum", None, "BDS HCP, par céréale ; total = somme des 4 céréales."),
    "AGR_CEREAL_PRODUCTION": ("agriculture", "Production céréalière", "1 000 qx", "P0", "official", "sum", None, "BDS HCP ; total = somme."),
    "AGR_CEREAL_YIELD": ("agriculture", "Rendement céréalier", "qx/ha", "P0", "derived", "ratio_of_sums", None, "Production / superficie, superficie > 0."),
    "AGR_CEREAL_YIELD_T_HA": ("agriculture", "Rendement céréalier (t/ha)", "t/ha", "P0", "derived", "ratio_of_sums", None, "AGR_CEREAL_YIELD × 0,1."),
    "AGR_YIELD_GAP_5Y": ("agriculture", "Écart de rendement aux 5 campagnes précédentes", "%", "P0", "derived", "none", "5 campagnes précédentes", "Au moins 3 campagnes antérieures disponibles ; la campagne évaluée n'entre pas dans la référence."),
    "AGR_PRODUCTION_GROWTH": ("agriculture", "Variation de la production", "%", "P0", "derived", "none", None, "Par rapport à la campagne précédente."),
    "AGR_SHARE_OF_REGION": ("agriculture", "Part dans la production régionale", "%", "P0", "derived", "none", None, "Production de la province / production de la région."),
    "AGR_SHARE_OF_NATION": ("agriculture", "Part dans la production nationale", "%", "P0", "derived", "none", None, "Production de la région / production nationale."),
    "AGR_CEREAL_MIX_HHI": ("agriculture", "Concentration de l'assolement", "indice 0–1", "P0", "derived", "none", None, "Somme des carrés des parts de superficie par céréale."),
    "AGR_YIELD_INSTABILITY": ("agriculture", "Instabilité du rendement", "%", "P1", "derived", "none", None, "Coefficient de variation et indice de Cuddy–Della Valle sur la période disponible (10 campagnes au plus)."),
    "AGR_NDVI": ("agriculture", "NDVI moyen", "indice", "P0", "satellite_estimate", "mean", None, "MODIS, mois avec au moins 50 % de pixels valides. Toutes terres, pas seulement les cultures."),
    "AGR_NDVI_ANOMALY_Z": ("agriculture", "Anomalie de NDVI", "écart-type", "P0", "derived", "none", R20, "Écart à la moyenne du même mois, divisé par l'écart-type."),
    "AGR_VCI": ("agriculture", "Indice de condition de la végétation", "0–100", "P0", "derived", "none", R20, "100 × (NDVI − min) / (max − min) du même mois, borné à 0–100."),
    "AGR_AETI_MM": ("agriculture", "Évapotranspiration réelle et interception", "mm", "P0", "satellite_estimate", "mean", None, "WaPOR v3, total du mois ou de l'année. Toutes terres et terres cultivées séparées."),
    "AGR_AETI_VOLUME_M3": ("agriculture", "Volume évapotranspiré", "m³", "P0", "derived", "sum", None, "mm × surface valide (m²) / 1000. Eau passée dans l'atmosphère, pluie comprise ; pas un prélèvement d'irrigation."),
    "AGR_TRANSPIRATION_SHARE_PCT": ("agriculture", "Part de la transpiration", "%", "P1", "derived", "none", None, "100 × T / AETI, totaux annuels, même masque. Pas une efficience d'irrigation."),
    "AGR_NPP_GC_M2": ("agriculture", "Production primaire nette", "gC/m²", "P0", "satellite_estimate", "mean", None, "WaPOR v3, total du mois. Carbone fixé par toute la végétation, pas un rendement récolté."),
    "AGR_NPP_ANOMALY_PCT": ("agriculture", "Écart de production primaire nette", "%", "P0", "derived", "none", "2018-2025", "Par rapport à la moyenne du même mois. Référence courte de 8 ans."),
    "AGR_TBP_KG_HA": ("agriculture", "Production totale de biomasse", "kg/ha", "P0", "satellite_estimate", "mean", None, "WaPOR v3, annuel. Biomasse totale, pas du grain."),
}


def table(method_version: str) -> pd.DataFrame:
    d = pd.DataFrame.from_dict(INDICATORS, orient="index", columns=COLUMNS).rename_axis("kpi_id").reset_index()
    return d.assign(method_version=method_version)
