import { Search, Bell, Moon, Sun, Menu as MenuIcon } from 'lucide-react';

// Definindo o que o componente espera receber
interface NavbarProps {
  toggleMobile: () => void;
  theme: string;
  toggleTheme: () => void;
}

export function Navbar({ toggleMobile, theme, toggleTheme }: NavbarProps) {
  return (
    <nav className="h-20 bg-page/80 backdrop-blur-md border-b border-border px-6 md:px-10 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-4">
        <button onClick={toggleMobile} className="lg:hidden p-2 hover:bg-card rounded-lg">
          <MenuIcon size={24} />
        </button>
        <div className="hidden md:flex items-center gap-3 bg-input px-4 py-2 rounded-xl border border-border w-96 transition-all focus-within:border-primary">
          <Search size={18} className="text-text-muted" />
          <input type="text" placeholder="Buscar parceiros ou vouchers..." className="bg-transparent outline-none w-full text-sm" />
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-6">
        <button 
          onClick={toggleTheme}
          className="p-2.5 hover:bg-card rounded-xl border border-border text-text-muted transition-all"
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </button>
        
        <div className="relative p-2.5 hover:bg-card rounded-xl border border-border text-text-muted cursor-pointer">
          <Bell size={20} />
          <span className="absolute top-2 right-2 w-2 h-2 bg-primary rounded-full border-2 border-page"></span>
        </div>

        <div className="flex items-center gap-3 border-l border-border pl-6 ml-3">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-bold leading-tight">Edgar Egidio</p>
            <p className="text-[10px] text-text-muted uppercase font-bold tracking-tighter">Admin</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-primary/20 border-2 border-primary overflow-hidden">
             <img src="https://ui-avatars.com/api/?name=Edgar+Egidio&background=820AD1&color=fff" alt="Avatar" />
          </div>
        </div>
      </div>
    </nav>
  );
}