import { 
  LayoutDashboard, 
  Users, 
  Ticket, 
  Settings, 
  LogOut, 
  ChevronLeft, 
  ChevronRight, 
  X 
} from 'lucide-react';

// Tipagem para garantir o funcionamento entre os dispositivos
interface SidebarLeftProps {
  isOpen: boolean;        // Controle para Mobile/Tablet (Hambúrguer)
  isRetracted: boolean;   // Controle exclusivo para Web (Desktop)
  toggleMobile: () => void;
  toggleRetract: () => void;
}

export function SidebarLeft({ isOpen, isRetracted, toggleMobile, toggleRetract }: SidebarLeftProps) {
  const menuItems = [
    { icon: <LayoutDashboard size={20} />, label: 'Overview', active: true },
    { icon: <Users size={20} />, label: 'Parceiros', active: false },
    { icon: <Ticket size={20} />, label: 'Vouchers', active: false },
    { icon: <Settings size={20} />, label: 'Configurações', active: false },
  ];

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleMobile} />
      )}

      <aside className={`
        fixed lg:static inset-y-0 left-0 z-50 bg-card border-r border-border py-9 px-6 flex flex-col transition-all duration-300
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${isRetracted ? 'lg:w-24' : 'lg:w-72'} 
        w-72
      `}>
        
        <button 
          onClick={toggleRetract}
          className={`
            hidden lg:flex absolute -right-3 top-10 w-6 h-6 bg-primary text-white rounded-full items-center justify-center border-2 border-page z-50 
            hover:scale-110 transition-transform shadow-md
          `}
        >
          {isRetracted ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        <div className={`flex items-center gap-3 mb-12 ${isRetracted ? 'lg:justify-center' : 'justify-between'}`}>
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 flex-shrink-0 flex items-center justify-center overflow-hidden">
              <img 
                src="/logo-vouncher.svg" 
                className="w-full h-full object-contain dark:hidden" 
                alt="Logo Light" 
              />
              <img 
                src="/icon-voucher-white.svg" 
                className="w-full h-full object-contain hidden dark:block" 
                alt="Logo Dark" 
              />
            </div>
            <span className={`font-bold text-xl tracking-tight text-text-base whitespace-nowrap ${isRetracted ? 'lg:hidden' : 'block'}`}>
              Voucher
            </span>
          </div>

          {/* Botão de fechar visível APENAS no Mobile */}
          <button onClick={toggleMobile} className="lg:hidden p-1 text-text-muted hover:text-primary">
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 flex flex-col gap-2">
          {menuItems.map((item, index) => (
            <button
              key={index}
              title={isRetracted ? item.label : ''}
              className={`flex items-center rounded-xl font-medium transition-all px-4 py-3
                ${isRetracted ? 'lg:justify-center' : 'gap-4'}
                ${item.active 
                  ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                  : 'text-text-muted hover:bg-primary/10 hover:text-primary'}
              `}
            >
              <div className="flex-shrink-0">{item.icon}</div>
              <span className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
                {item.label}
              </span>
            </button>
          ))}
        </nav>

        <button className={`flex items-center text-text-muted hover:text-red-500 transition-colors mt-auto font-medium px-4 py-3
          ${isRetracted ? 'lg:justify-center' : 'gap-4'}
        `}>
          <div className="flex-shrink-0"><LogOut size={20} /></div>
          <span className={`whitespace-nowrap font-sans ${isRetracted ? 'lg:hidden' : 'block'}`}>
            Sair
          </span>
        </button>
      </aside>
    </>
  );
}