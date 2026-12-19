import { createRoot } from 'react-dom/client';
import { httpApi } from './api';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App api={httpApi} />);
