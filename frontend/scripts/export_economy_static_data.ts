import * as costOfLiving from '../src/data/costOfLivingData';
import { TANGER_MED_AIS_VISITS, TANGER_MED_TEU_SERIES } from '../src/data/territorialEconomyData';

const costOfLivingData = Object.fromEntries(
  Object.entries(costOfLiving).filter(([, value]) => typeof value !== 'function'),
);

process.stdout.write(JSON.stringify({
  costOfLivingData,
  territorialEconomyData: { TANGER_MED_AIS_VISITS, TANGER_MED_TEU_SERIES },
  ipcShockInputs: {
    source: 'World Bank Pink Sheet, December 2026 and December 2025 releases',
    sourceUrl: 'https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf',
    priorSourceUrl: 'https://thedocs.worldbank.org/en/doc/18675f1d1639c7a34d463f59263ba0a2-0050012025/related/CMO-Pink-Sheet-December-2025.pdf',
    prices: [
      { name: 'Pétrole Brent', value: 95.3, unit: '$ US/baril', digits: 1, annual: 49.8 },
      { name: 'Blé dur rouge d’hiver (US HRW)', value: 281, unit: '$ US/t', digits: 0, annual: 14.3 },
      { name: 'Roche phosphatée', value: 130, unit: '$ US/t', digits: 0, annual: -14.8 },
      { name: 'Engrais DAP', value: 779.8, unit: '$ US/t', digits: 1, annual: 10.1 },
      { name: 'Gaz naturel, Europe', value: 28.37, unit: '$ US/MMBtu', digits: 2, annual: 172.3 },
      { name: 'Cuivre', value: 13109, unit: '$ US/t', digits: 0, annual: 21.2 },
    ],
    assumptions: [
      { id: 'brent', label: 'Pétrole Brent', shock: 35, coefficient: 0.01 },
      { id: 'wheat', label: 'Blé US HRW', shock: -17, coefficient: 0.01 },
      { id: 'gas', label: 'Gaz naturel européen', shock: 0, coefficient: 0.005 },
    ],
  },
}));
