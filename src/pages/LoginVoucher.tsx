import React, { useState } from 'react';
import { ArrowRight, KeyRound, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { notify } from '../components/@core/CustomToast';

const AUTHORIZED_EMAIL = 'paganaapp@gmail.com';
const ACCESS_CODE = '123456';

export function LoginVoucher() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);

  const handleLogin = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    const formData = new FormData(e.currentTarget);
    const keepConnected = formData.get('keepConnected');
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = accessCode.trim();

    if (!codeSent) {
      if (normalizedEmail !== AUTHORIZED_EMAIL) {
        notify.error('E-mail inválido!', 'Verifique o e-mail informado.');
        return;
      }

      setCodeSent(true);
      notify.success('Código enviado!', 'Digite o código enviado para seu e-mail.');
      return;
    }

    if (normalizedEmail === AUTHORIZED_EMAIL && normalizedCode === ACCESS_CODE) {

      notify.success('Acesso autorizado!', 'Bem-vindo ao portal Voucher.');

      if (keepConnected) {
        localStorage.setItem('is_auth', 'true');
      } else {
        sessionStorage.setItem('is_auth', 'true');
      }

      setTimeout(() => navigate('/dashboard'), 800);
    } else {
      notify.error('Código inválido!', 'Verifique o código enviado para seu e-mail.');
    }
  };

  const handleEmailChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    setAccessCode('');
    setCodeSent(false);
  };

  return (
    <div className="h-screen w-full flex overflow-hidden font-sans bg-page transition-colors">
      
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-[#820AD1] to-[#4c067a] p-24 flex-col justify-between text-white relative">
        <div className="absolute top-10 left-10 opacity-20 text-4xl font-light">+</div>
        <div className="absolute bottom-20 right-20 w-32 h-32 border border-white/10 rounded-full animate-pulse"></div>
        <div className="z-10">
          <img src="/icon-voucher-white.svg" className="w-20 h-20 mb-12 object-contain" alt="Logo GAV Resorts" />
          <h2 className="text-6xl font-bold tracking-tighter mb-6 leading-tight">Bem-vindo <br /> de volta!</h2>
          <p className="text-xl text-white/70 max-w-md font-medium leading-relaxed">Acesse o portal ADM para gerenciar parceiros e validar vouchers da GAV Resorts.</p>
        </div>
        <div className="z-10"><p className="text-sm font-bold tracking-[6px] uppercase opacity-50">Powered by PAGANA</p></div>
      </div>

      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-8 md:p-24 bg-page">
        <div className="w-full max-w-[400px] flex flex-col gap-12">
          
          <header className="lg:hidden flex flex-col gap-6 mb-4">
            <img src="/icon-voucher-purple.png" className="w-14 h-14 object-contain" alt="Logo Mobile" />
            <h1 className="text-4xl font-bold tracking-tighter text-text-base">Entrar no Portal</h1>
          </header>

          <header className="hidden lg:block">
            <h1 className="text-5xl font-bold tracking-tighter text-text-base mb-2">Login</h1>
            <p className="text-text-muted font-medium">Insira seu e-mail para receber o código de acesso.</p>
          </header>

          <form onSubmit={handleLogin} className="flex flex-col gap-10">
            <div className="flex flex-col gap-4 group">
              <label className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1">E-mail Address</label>
              <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                <Mail size={20} className="text-text-muted mr-4 group-focus-within:text-primary transition-colors" />
                <input 
                  required
                  value={email}
                  onChange={handleEmailChange}
                  name="email"
                  type="email"
                  placeholder="parceiro@gmail.com.br" 
                  className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20" 
                />
              </div>
            </div>

            {codeSent && (
              <div className="flex flex-col gap-4 group">
                <label className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1">Código de acesso</label>
                <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
                  <KeyRound size={20} className="text-text-muted mr-4 group-focus-within:text-primary transition-colors" />
                  <input
                    required
                    value={accessCode}
                    onChange={(event) => setAccessCode(event.target.value)}
                    name="accessCode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="Digite o código recebido"
                    className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-text-muted">
              <label className="flex items-center gap-2 cursor-pointer hover:text-primary transition-colors">
                <input 
                  type="checkbox" 
                  name="keepConnected" 
                  className="accent-primary w-4 h-4 cursor-pointer" 
                /> 
                Manter conectado
              </label>
              <button type="button" className="hover:text-primary transition-colors">Esqueceu a senha?</button>
            </div>

            <button 
              type="submit" 
              className="w-full bg-primary hover:bg-primary-hover text-white h-16 rounded-xl font-bold text-lg flex items-center justify-center gap-4 transition-all shadow-lg shadow-primary/20 active:scale-[0.98]"
            >
              {codeSent ? 'ENTRAR NO SISTEMA' : 'ENVIAR CÓDIGO'}
              <ArrowRight size={22} />
            </button>
          </form>

          <footer className="lg:hidden flex flex-col items-center mt-8">
            <p className="text-[10px] font-bold tracking-[5px] uppercase text-text-muted/50">Powered by PAGANA</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
