import { useState } from 'react';
import { SidebarLeft } from './SidebarLeft';
import { Navbar } from './Navbar';
import { Outlet } from 'react-router-dom';

export function DefaultLayout() {
  // Estado para controlar a abertura do menu no Mobile (Hambúrguer)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  // NOVO: Estado para controlar a retração da Sidebar no Desktop (Web)
  const [isRetracted, setIsRetracted] = useState(false);
  
  const [theme, setTheme] = useState('light');

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    document.documentElement.classList.toggle('dark');
  };

  // Função para alternar o estado de retração
  const handleToggleRetract = () => {
    setIsRetracted(!isRetracted);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-page">
      {/* 
        Agora passamos todas as propriedades que a SidebarLeft exige:
        1. isOpen e toggleMobile para o funcionamento no Celular.
        2. isRetracted e toggleRetract para o funcionamento na Web.
      */}
      <SidebarLeft 
        isOpen={isSidebarOpen} 
        isRetracted={isRetracted}
        toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)} 
        toggleRetract={handleToggleRetract}
      />
      
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar 
          toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)} 
          theme={theme}
          toggleTheme={toggleTheme}
        />
        
        {/* 
          O conteúdo principal agora se ajusta automaticamente 
          conforme a Sidebar expande ou retrai 
        */}
        <main className="flex-1 overflow-y-auto p-6 md:p-10 transition-all duration-300">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}