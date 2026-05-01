import { LayoutDashboard, Users, Ticket, Settings, LogOut } from 'lucide-react';

// Definindo os tipos das propriedades
interface SidebarLeftProps {
  isOpen: boolean;
  toggleMobile: () => void;
}

export function SidebarLeft({ isOpen, toggleMobile }: SidebarLeftProps) {
  const menuItems = [
    { icon: <LayoutDashboard size={20} />, label: 'Overview', active: true },
    { icon: <Users size={20} />, label: 'Parceiros', active: false },
    { icon: <Ticket size={20} />, label: 'Vouchers', active: false },
    { icon: <Settings size={20} />, label: 'Configurações', active: false },
  ];

  return (
    <>
      {/* Overlay para mobile */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={toggleMobile} />
      )}

      <aside className={`
        fixed lg:static inset-y-0 left-0 z-50 w-72 bg-card border-r border-border p-8 flex flex-col transition-transform duration-300
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        <div className="flex items-center gap-3 mb-12">
          
          <div className="w-10 h-10 flex items-center justify-center overflow-hidden">
            <img 
              src="/logo-vouncher.svg" 
              className="w-full h-full object-contain dark:hidden" 
              alt="Logo Voucher Light" 
            />
            <img 
              src="/icon-voucher-white.svg" 
              className="w-full h-full object-contain hidden dark:block" 
              alt="Logo Voucher Dark" 
            />
          </div>
          <span className="font-bold text-xl tracking-tight text-text-base">Voucher</span>
        </div>

        <nav className="flex-1 flex flex-col gap-2">
          {menuItems.map((item, index) => (
            <button
              key={index}
              className={`flex items-center gap-4 px-4 py-3 rounded-xl font-medium transition-all
                ${item.active 
                  ? 'bg-primary text-white shadow-lg shadow-primary/20' 
                  : 'text-text-muted hover:bg-primary/10 hover:text-primary'}
              `}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <button className="flex items-center gap-4 px-4 py-3 text-text-muted hover:text-red-500 transition-colors mt-auto font-medium">
          <LogOut size={20} />
          Sair
        </button>
      </aside>
    </>
  );
}