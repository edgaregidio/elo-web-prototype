import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MainRoutes } from './routes';

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-right" expand={false} visibleToasts={5} />
      <MainRoutes />
    </BrowserRouter>
  );
}

export default App;