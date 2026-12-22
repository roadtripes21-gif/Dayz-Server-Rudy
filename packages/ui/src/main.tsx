import { createRoot } from 'react-dom/client';
import { httpApi, httpSetupApi } from './api';
import { Root } from './setup/Root';
import './styles.css';

createRoot(document.getElementById('root')!).render(<Root api={httpApi} setup={httpSetupApi} />);
