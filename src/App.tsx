import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MainRoutes } from './routes';

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors />
      <MainRoutes />
    </BrowserRouter>
  );
}

export default App;