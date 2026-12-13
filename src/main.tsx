import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(<App />);
