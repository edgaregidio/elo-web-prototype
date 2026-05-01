import React from 'react';
import { ArrowRight, Mail, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

/**
 * LoginVoucher - Versão Final Premium
 * Design split-screen inspirado nos modelos modernos.
 */
export function LoginVoucher() {
  const navigate = useNavigate();

  const handleLogin = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    toast.success('Validando acesso...');
    setTimeout(() => navigate('/dashboard'), 800);
  };

  return (
    /* h-screen e overflow-hidden garantem uma tela sem scroll (estanque) */
    <div className="h-screen w-full flex overflow-hidden font-sans bg-page transition-colors">
      
      {/* LADO ESQUERDO: Painel Visual (Oculto em dispositivos mobile pequenos) */}
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-[#820AD1] to-[#4c067a] p-24 flex-col justify-between text-white relative">
        {/* Elementos decorativos de design */}
        <div className="absolute top-10 left-10 opacity-20 text-4xl font-light">+</div>
        <div className="absolute bottom-20 right-20 w-32 h-32 border border-white/10 rounded-full animate-pulse"></div>
        
        <div className="z-10">
          {/* SVG carregado da pasta public. Removido filtros para preservar a cor original */}
          <img 
            src="/icon-voucher-white.svg" 
            className="w-20 h-20 mb-12 object-contain" 
            alt="Logo GAV Resorts" 
          />
          <h2 className="text-6xl font-bold tracking-tighter mb-6 leading-tight">
            Bem-vindo <br /> de volta!
          </h2>
          <p className="text-xl text-white/70 max-w-md font-medium leading-relaxed">
            Acesse o portal ADM para gerenciar parceiros e validar vouchers da GAV Resorts.
          </p>
        </div>

        <div className="z-10">
          <p className="text-sm font-bold tracking-[6px] uppercase opacity-50">Powered by PAGANA</p>
        </div>
      </div>

      {/* LADO DIREITO: Formulário de Login Responsivo */}
      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-8 md:p-24 bg-page">
        <div className="w-full max-w-[400px] flex flex-col gap-12">
          
          {/* Header Mobile: Visível apenas em telas menores que LG */}
          <header className="lg:hidden flex flex-col gap-6 mb-4">
            <img src="/icon-voucher-purple.png" className="w-14 h-14 object-contain" alt="Logo Mobile" />
            <h1 className="text-4xl font-bold tracking-tighter text-text-base">Entrar no Portal</h1>
          </header>

          {/* Header Desktop: Título limpo */}
          <header className="hidden lg:block">
            <h1 className="text-5xl font-bold tracking-tighter text-text-base mb-2">Login</h1>
            <p className="text-text-muted font-medium">Insira suas credenciais de administrador.</p>
          </header>

          <form onSubmit={handleLogin} className="flex flex-col gap-10">
            {/* Campo de E-mail com foco dinâmico */}
            <div className="flex flex-col gap-4 group">
              <label className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1">E-mail Address</label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <Mail size={20} className="text-text-muted mr-4 group-focus-within:text-primary transition-colors" />
                <input 
                  required 
                  type="email" 
                  placeholder="adm@gavresorts.com.br" 
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20" 
                />
              </div>
            </div>

            {/* Campo de Senha */}
            <div className="flex flex-col gap-4 group">
              <label className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1">Password</label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <Lock size={20} className="text-text-muted mr-4 group-focus-within:text-primary transition-colors" />
                <input 
                  required 
                  type="password" 
                  placeholder="••••••••" 
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20" 
                />
              </div>
            </div>

            {/* Opções Adicionais */}
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-text-muted">
              <label className="flex items-center gap-2 cursor-pointer hover:text-primary transition-colors">
                <input type="checkbox" className="accent-primary w-4 h-4" /> Manter conectado
              </label>
              <button type="button" className="hover:text-primary transition-colors">Esqueceu a senha?</button>
            </div>

            {/* Botão Principal */}
            <button 
              type="submit" 
              className="w-full bg-primary hover:bg-primary-hover text-white h-16 rounded-xl font-bold text-lg flex items-center justify-center gap-4 transition-all shadow-lg shadow-primary/20 active:scale-[0.98]"
            >
              ENTRAR NO SISTEMA
              <ArrowRight size={22} />
            </button>
          </form>

          {/* Footer Mobile */}
          <footer className="lg:hidden flex flex-col items-center mt-8">
            <p className="text-[10px] font-bold tracking-[5px] uppercase text-text-muted/50">Powered by PAGANA</p>
          </footer>
        </div>
      </div>
    </div>
  );
}