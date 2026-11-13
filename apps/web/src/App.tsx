import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import { UpdatePrompt } from '@/features/pwa/UpdatePrompt';
import { UpdateRequiredGate } from '@/features/pwa/UpdateRequiredGate';

/** Rendered inside a Router (main.tsx supplies BrowserRouter). */
export default function App() {
  return (
    <AppProviders>
      <UpdateRequiredGate>
        <AppRoutes />
        <UpdatePrompt />
      </UpdateRequiredGate>
    </AppProviders>
  );
}
