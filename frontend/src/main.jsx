import ReactDOM from 'react-dom/client'
import './index.css';
import App from './App.jsx'
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastProvider } from './contexts/ToastContext.jsx';
import { ConfirmProvider } from './contexts/ConfirmContext.jsx';
import { NegociosProvider } from './contexts/NegociosContext.jsx';
import { RestoreLockProvider } from './contexts/RestoreLockContext.jsx';

// Ya no hay tema oscuro: la app se usa en oficina, de día. Quien lo tuviera
// activado vuelve al claro.
try { localStorage.removeItem('theme'); } catch { /* sin localStorage */ }

ReactDOM.createRoot(document.getElementById('root')).render(
  <TooltipProvider delayDuration={300}>
    <ToastProvider>
      <ConfirmProvider>
        <NegociosProvider>
          <RestoreLockProvider>
            <App />
          </RestoreLockProvider>
        </NegociosProvider>
      </ConfirmProvider>
    </ToastProvider>
  </TooltipProvider>
)
