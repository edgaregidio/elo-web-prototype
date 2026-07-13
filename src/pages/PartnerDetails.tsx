import { useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Gift,
  Globe,
  Mail,
  MapPin,
  Phone,
  UserRound,
  X,
} from 'lucide-react';
import { MOCK_PARTNERS } from '../mocks/partnersMock';

const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

type MonthlyStatement = {
  month: string;
  consumedGifts: number;
  invoiceAmount: number;
  invoiceCode: string;
};

export function PartnerDetails() {
  const { partnerId } = useParams<{ partnerId: string }>();
  const partner = MOCK_PARTNERS.find((item) => item.id === Number(partnerId));
  const [paidInvoices, setPaidInvoices] = useState<string[]>([]);
  const [invoiceToConfirm, setInvoiceToConfirm] = useState<MonthlyStatement | null>(null);
  const [invoiceOpenDays, setInvoiceOpenDays] = useState('');

  const monthlyStatements = useMemo<MonthlyStatement[]>(() => {
    if (!partner) return [];

    return months.map((month, index) => {
      const baseConsumed = Math.max(2, Math.floor(partner.giftsCount / 14));
      const consumedGifts = Math.max(0, baseConsumed + ((partner.id * (index + 5)) % 16) - 4);
      const averageRepayment = 95 + ((partner.id + index) % 8) * 15;
      const invoiceAmount = consumedGifts * averageRepayment;
      const monthNumber = String(index + 1).padStart(2, '0');

      return {
        month,
        consumedGifts,
        invoiceAmount,
        invoiceCode: `FAT-${partner.id}-${monthNumber}-2026`,
      };
    }).reverse();
  }, [partner]);

  if (!partner) {
    return <Navigate to="/partners" replace />;
  }

  const totalUsed = monthlyStatements.reduce((acc, item) => acc + item.consumedGifts, 0);
  const totalRevenue = monthlyStatements.reduce((acc, item) => acc + item.invoiceAmount, 0);
  const selectedInvoiceIsPaid = invoiceToConfirm ? paidInvoices.includes(invoiceToConfirm.invoiceCode) : false;

  const handleConfirmPayment = () => {
    if (!invoiceToConfirm) return;

    setPaidInvoices((current) => {
      if (current.includes(invoiceToConfirm.invoiceCode)) return current;
      return [...current, invoiceToConfirm.invoiceCode];
    });
    setInvoiceToConfirm(null);
  };

  const stats = [
    {
      label: 'Brindes utilizados',
      value: totalUsed.toLocaleString('pt-BR'),
      icon: <CheckCircle2 size={20} />,
      color: partner.color,
    },
    {
      label: 'Valor total',
      value: totalRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
      icon: <Gift size={20} />,
      color: 'bg-primary',
    },
  ];

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col gap-6">
        <Link
          to="/partners"
          className="inline-flex w-fit items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para parceiros
        </Link>

        <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[36px] p-5 md:p-8 shadow-sm overflow-hidden relative">
          <div className="absolute -right-20 -top-24 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 md:gap-5 min-w-0">
              <div className={`w-16 h-16 md:w-20 md:h-20 aspect-square shrink-0 ${partner.color} rounded-[24px] flex items-center justify-center text-white shadow-xl`}>
                <Building2 className="w-8 h-8 md:w-10 md:h-10" />
              </div>

              <div className="min-w-0 text-left">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="rounded-full bg-page/60 border border-border px-3 py-1 text-[10px] font-black uppercase tracking-widest text-text-muted">
                    ID #{String(partner.id).padStart(3, '0')}
                  </span>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                    partner.status === 'Ativo' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'
                  }`}>
                    {partner.status}
                  </span>
                </div>

                <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base leading-none">
                  {partner.name}
                </h1>
                <p className="text-sm md:text-base text-text-muted font-medium mt-3 max-w-3xl leading-relaxed">
                  {partner.description} Este painel consolida os brindes consumidos no estabelecimento e as faturas mensais que a GAV Resorts precisa repassar ao parceiro.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:min-w-[280px]">
              <div className="rounded-2xl bg-page/50 border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">Cidade</p>
                <p className="mt-2 text-sm font-black text-text-base truncate">{partner.city}</p>
              </div>
              <div className="rounded-2xl bg-page/50 border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">Brindes</p>
                <p className="mt-2 text-sm font-black text-primary truncate">{partner.giftsCount}</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-card/40 backdrop-blur-xl p-5 md:p-6 rounded-[28px] border border-border shadow-sm hover:border-primary/40 transition-all">
            <div className={`w-11 h-11 ${stat.color} rounded-2xl flex items-center justify-center text-white shadow-lg mb-5`}>
              {stat.icon}
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{stat.label}</p>
            <h3 className="text-2xl md:text-3xl font-black tracking-tighter text-text-base mt-2">{stat.value}</h3>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-1 flex flex-col gap-6">
          <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
            <h2 className="text-lg font-black tracking-tighter text-text-base">Detalhes do empreendimento</h2>
            <p className="text-xs text-text-muted font-medium mt-1">Informações cadastrais e operação comercial.</p>

            <div className="mt-6 space-y-3">
              <InfoRow icon={<UserRound size={16} />} label="Responsável" value={partner.managerName} />
              <InfoRow icon={<Building2 size={16} />} label="Sala emissora" value={partner.issuingRoom} />
              <InfoRow icon={<MapPin size={16} />} label="Localização" value={`${partner.city}, Brasil`} />
              <InfoRow icon={<Mail size={16} />} label="E-mail" value={partner.email} />
              <InfoRow icon={<Phone size={16} />} label="Telefone" value={partner.phone} />
              <InfoRow icon={<Globe size={16} />} label="Website" value={partner.website} />
            </div>
          </div>

          <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
            <h2 className="text-lg font-black tracking-tighter text-text-base">Prazo da fatura</h2>
            <p className="text-xs text-text-muted font-medium mt-1">Informe quantos dias a fatura irá abrir.</p>

            <div className="mt-6 rounded-2xl bg-page/50 border border-border/50 p-4">
              <label htmlFor="invoice-open-days" className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-text-muted">
                <CalendarDays size={15} />
                Dias em aberto
              </label>
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white border border-border px-4 focus-within:border-primary/50 transition-all">
                <input
                  id="invoice-open-days"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={invoiceOpenDays}
                  onChange={(event) => setInvoiceOpenDays(event.target.value)}
                  placeholder="Ex.: 15 ou 30"
                  className="w-full py-3 bg-transparent text-base font-black text-text-base placeholder:text-text-muted/60 outline-none"
                  required
                />
                <span className="shrink-0 text-xs font-black uppercase tracking-widest text-primary">dias</span>
              </div>
            </div>
          </div>
        </div>

        <div className="xl:col-span-2 overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card/40 backdrop-blur-xl shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-5 md:p-6 border-b border-border">
            <div>
              <h2 className="text-lg font-black tracking-tighter text-text-base">Extrato mensal</h2>
              <p className="text-xs text-text-muted font-medium mt-1">Faturas fechadas para repasse aos parceiros, conforme brindes consumidos no estabelecimento.</p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl bg-page/60 border border-border/50 px-4 py-2 text-xs font-black text-primary uppercase tracking-widest w-fit">
              <CalendarDays size={15} />
              2026
            </div>
          </div>

          <div className="md:hidden divide-y divide-border/60">
            {monthlyStatements.map((statement) => {
              const isPaid = paidInvoices.includes(statement.invoiceCode);

              return (
                <div key={statement.invoiceCode} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-black text-text-base">{statement.month}</h3>
                      <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-1">{statement.invoiceCode}</p>
                    </div>
                    <InvoiceStatus isPaid={isPaid} />
                  </div>

                  <div className="mt-4">
                    <MiniMetric label="Brindes consumidos no m?s" value={statement.consumedGifts.toLocaleString('pt-BR')} />
                  </div>

                  <div className="rounded-2xl bg-page/50 border border-border/50 p-4 mt-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">Valor da fatura</p>
                    <p className="text-xl font-black text-primary mt-1">
                      {statement.invoiceAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                    <button className="inline-flex items-center justify-center gap-2 rounded-2xl bg-page/60 border border-border px-4 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all">
                      <Download size={15} />
                      Baixar PDF
                    </button>
                    <button
                      disabled={isPaid}
                      onClick={() => setInvoiceToConfirm(statement)}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all cursor-pointer disabled:bg-green-500 disabled:cursor-not-allowed"
                    >
                      <Check size={15} />
                      {isPaid ? 'Fatura paga' : 'Fatura paga'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block w-full overflow-hidden">
            <table className="w-full table-fixed text-left">
              <thead className="bg-page/60 border-b border-border">
                <tr>
                  <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted">Mês</th>
                  <th className="w-[15%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">Consumidos</th>
                  <th className="w-[18%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">Valor</th>
                  <th className="w-[12%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">PDF</th>
                  <th className="w-[15%] px-3 lg:px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-center">Status</th>
                  <th className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {monthlyStatements.map((statement) => {
                  const isPaid = paidInvoices.includes(statement.invoiceCode);

                  return (
                    <tr key={statement.invoiceCode} className="hover:bg-primary/5 transition-colors">
                      <td className="px-3 lg:px-6 py-5">
                        <p className="font-black text-text-base">{statement.month}</p>
                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mt-1">
                          {statement.invoiceCode}
                        </p>
                      </td>
                      <td className="px-3 lg:px-6 py-5 text-center font-black text-text-base">{statement.consumedGifts}</td>
                      <td className="px-3 lg:px-6 py-5 text-right font-black text-primary">
                        {statement.invoiceAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </td>
                      <td className="px-3 lg:px-6 py-5 text-center">
                        <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-page/60 border border-border px-3 py-2 text-[10px] font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all cursor-pointer">
                          <Download size={14} />
                          PDF
                        </button>
                      </td>
                      <td className="px-3 lg:px-6 py-5 text-center">
                        <InvoiceStatus isPaid={isPaid} />
                      </td>
                      <td className="px-3 lg:px-6 py-5 text-right">
                        <button
                          disabled={isPaid}
                          onClick={() => setInvoiceToConfirm(statement)}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 lg:px-4 py-2 text-[10px] font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all cursor-pointer disabled:bg-green-500 disabled:cursor-not-allowed"
                        >
                          <Check size={14} />
                          {isPaid ? 'Pago' : 'Fatura paga'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {invoiceToConfirm && !selectedInvoiceIsPaid && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <FileText size={22} />
              </div>
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="text-text-muted hover:text-primary transition-colors p-2"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-text-base mt-5">Confirmar pagamento?</h3>
            <p className="text-sm text-text-muted font-medium mt-2 leading-relaxed">
              Confirme que a GAV Resorts realizou o repasse da fatura de <strong className="text-text-base">{invoiceToConfirm.month}</strong> para o estabelecimento <strong className="text-text-base">{partner.name}</strong>.
            </p>

            <div className="rounded-3xl bg-page/50 border border-border/50 p-4 mt-5 space-y-3">
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Fatura</span>
                <span className="font-black text-text-base">{invoiceToConfirm.invoiceCode}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Brindes consumidos</span>
                <span className="font-black text-text-base">{invoiceToConfirm.consumedGifts}</span>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-bold text-text-muted">Valor</span>
                <span className="font-black text-primary">
                  {invoiceToConfirm.invoiceAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
              <button
                onClick={() => setInvoiceToConfirm(null)}
                className="cursor-pointer rounded-2xl border border-border bg-page/60 px-5 py-3 text-xs font-black uppercase tracking-widest text-text-base hover:border-primary/50 transition-all"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmPayment}
                className="cursor-pointer rounded-2xl bg-primary px-5 py-3 text-xs font-black uppercase tracking-widest text-white hover:bg-primary-hover transition-all"
              >
                Confirmar pagamento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-page/50 border border-border/50 p-4 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
        <p className="text-sm font-bold text-text-base truncate mt-1">{value}</p>
      </div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-page/50 border border-border/50 p-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
      <p className="text-sm font-black text-text-base mt-1">{value}</p>
    </div>
  );
}

function InvoiceStatus({ isPaid }: { isPaid: boolean }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
      isPaid ? 'bg-green-500/10 text-green-500' : 'bg-orange-500/10 text-orange-500'
    }`}>
      {isPaid ? 'Repassado' : 'Fatura fechada'}
    </span>
  );
}
