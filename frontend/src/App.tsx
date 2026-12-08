import { useState } from 'react';
import { showEconomicResearch } from './presentation';
import { TopNav, ScreenId } from './components/TopNav';
import { TerritorialSynthesisView } from './components/TerritorialSynthesisView';
import { TerritorialMapView, MapLayerId } from './components/TerritorialMapView';
import { PillarsView } from './components/PillarsView';
import { MethodologyView } from './components/MethodologyView';
import { CostOfLivingView } from './components/CostOfLivingView';
import { EconomyBriefing } from './components/EconomyBriefing';
import { CrossSectorEconomyView } from './components/CrossSectorEconomyView';
import { WaMvpExplorerView } from './components/WaMvpExplorerView';
import { PillarId } from './data/ttaData';

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('overview');
  const [selectedPillar, setSelectedPillar] = useState<PillarId>('agriculture');
  const [mapFocus, setMapFocus] = useState<{
    layer?: MapLayerId;
    communeId?: string;
    facilityId?: string;
  }>({});

  const isDarkMap = activeScreen === 'map' || activeScreen === 'economie' || activeScreen === 'cross-economy' || activeScreen === 'cost-living' || activeScreen === 'overview';

  const handleOpenPillar = (pillar: PillarId) => {
    setSelectedPillar(pillar);
    setActiveScreen('pillars');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (screen: ScreenId) => {
    if (screen === 'map' && activeScreen !== 'map') {
      setMapFocus({});
    }
    setActiveScreen(screen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isWaterScreen = activeScreen === 'wa-mvp' || (activeScreen === 'pillars' && !showEconomicResearch);
  const darkShell = isDarkMap || isWaterScreen;

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-200 ${
        darkShell ? 'bg-[#0A1016] text-[#F2F0EA]' : 'bg-[#FAF8F4] text-[#1A1917]'
      }`}
    >
      <TopNav
        activeScreen={activeScreen}
        onNavigate={handleNavigate}
        isDarkMap={darkShell}
      />

      <div className="flex-1">

        {activeScreen === 'economie' && (
          <EconomyBriefing onOpenMap={(layer) => {
            setMapFocus({ layer: layer === 'stations' ? 'employee-flows' : layer });
            setActiveScreen('map');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }} onOpenCostOfLiving={() => handleNavigate('cost-living')} onOpenOverview={() => handleNavigate('overview')} />
        )}

        {activeScreen === 'cross-economy' && (
          <CrossSectorEconomyView onOpenMap={() => {
            setMapFocus({ layer: 'employee-flows' });
            setActiveScreen('map');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }} />
        )}

        {activeScreen === 'overview' && (
          <TerritorialSynthesisView
            onOpenMap={(layer = 'population') => {
              setMapFocus({ layer });
              setActiveScreen('map');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenEconomy={() => handleNavigate('economie')}
            onOpenCostOfLiving={() => handleNavigate('cost-living')}
            onOpenWater={() => handleNavigate(showEconomicResearch ? 'pillars' : 'wa-mvp')}
          />
        )}

        {activeScreen === 'cost-living' && (
          <CostOfLivingView />
        )}

        {activeScreen === 'map' && (
          <TerritorialMapView
            key={`${mapFocus.layer ?? 'default'}-${mapFocus.communeId ?? ''}-${mapFocus.facilityId ?? ''}`}
            initialLayer={mapFocus.layer}
            initialCommuneId={mapFocus.communeId}
            initialFacilityId={mapFocus.facilityId}
          />
        )}

        {activeScreen === 'pillars' && (showEconomicResearch ? (
          <PillarsView
            activePillar={selectedPillar}
            onSelectPillar={setSelectedPillar}
          />
        ) : (
          <WaMvpExplorerView decisionOnly />
        ))}

        {activeScreen === 'wa-mvp' && <WaMvpExplorerView />}

        {showEconomicResearch && activeScreen === 'methodology' && <MethodologyView />}
      </div>

      {!isDarkMap && (
        <footer className={`border-t mt-12 ${darkShell ? 'border-white/10 text-[#AAB6C4]' : 'border-[#E2DDD2] text-[#5C5952]'}`}>
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
            <div>
              Terrapulse · {showEconomicResearch && <>Indice mensuel d&apos;activité réelle · </>}Tanger-Tétouan-Al Hoceïma
            </div>
            {showEconomicResearch && (
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => handleNavigate('methodology')}
                  className="hover:text-[#1A1917] underline underline-offset-4 cursor-pointer"
                >
                  Sources &amp; méthodologie
                </button>
                <span aria-hidden="true">·</span>
                <span>Base 100 = moyenne 2019</span>
              </div>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
