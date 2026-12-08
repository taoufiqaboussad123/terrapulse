import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { EconomyPageDataProvider } from './data/EconomyPageDataContext';
import './index.css';

createRoot(document.getElementById('root')!).render(<EconomyPageDataProvider><App /></EconomyPageDataProvider>);
