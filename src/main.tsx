import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerBuiltinNodes } from './elements';
import { App } from './ui/App';
import './styles/global.css';

registerBuiltinNodes();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
