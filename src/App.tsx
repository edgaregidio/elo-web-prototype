import { Toaster } from 'sonner';
import { MainRoutes } from './routes';
import { SystemUnavailable } from './features/health/components/SystemUnavailable';

function App() {
  return (
    <>
      <SystemUnavailable />
      <Toaster position="top-right" expand={false} visibleToasts={5} />
      <MainRoutes />
    </>
  );
}

export default App;
