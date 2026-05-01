import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { MainRoutes } from './routes';
// import './App.css'; 

function App() {
  return (
    <BrowserRouter>
      {/* O Toaster gerencia os popups na tela */}
      <Toaster position="top-right" richColors />
      <MainRoutes />
    </BrowserRouter>
  );
}

export default App;