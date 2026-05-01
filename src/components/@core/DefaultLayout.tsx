import { useState } from 'react';
import { SidebarLeft } from './SidebarLeft';
import { Navbar } from './Navbar';
import { Outlet } from 'react-router-dom';

export function DefaultLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [theme, setTheme] = useState('light');

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    document.documentElement.classList.toggle('dark');
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <SidebarLeft 
        isOpen={isSidebarOpen} 
        toggleMobile={() => setIsSidebarOpen(false)} 
      />
      
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar 
          toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)} 
          theme={theme}
          toggleTheme={toggleTheme}
        />
        
        <main className="flex-1 overflow-y-auto p-6 md:p-10">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}