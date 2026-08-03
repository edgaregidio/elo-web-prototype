import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Building2,
  Calendar,
  DollarSign,
  Edit,
  Gift,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { notify } from "../components/@core/CustomToast";
import {
  createBenefit,
  listBenefits,
  removeBenefit,
  updateBenefit,
} from "../features/benefits/api/benefits-api";
import type { Benefit } from "../features/benefits/types/benefit.types";
import { listEstablishments } from "../features/establishments/api/establishments-api";
import { queryKeys } from "../lib/query/query-keys";
import { ApiError } from "../lib/api/api-error";

interface BenefitFormData {
  name: string;
  valueTierCents: string;
  establishmentId: string;
  defaultValidityDays: string;
}

const emptyForm: BenefitFormData = {
  name: "",
  valueTierCents: "",
  establishmentId: "",
  defaultValidityDays: "",
};

export function Benefits() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBenefit, setEditingBenefit] = useState<Benefit | null>(null);
  const [deletingBenefit, setDeletingBenefit] = useState<Benefit | null>(null);
  const [form, setForm] = useState<BenefitFormData>(emptyForm);

  const benefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(),
    queryFn: listBenefits,
  });

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: listEstablishments,
  });

  const establishmentNameById = useMemo(() => {
    if (!establishmentsQuery.data) return {};
    return Object.fromEntries(
      establishmentsQuery.data.map((establishment) => [
        establishment.id,
        establishment.name,
      ])
    );
  }, [establishmentsQuery.data]);

  const createMutation = useMutation({
    mutationFn: createBenefit,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all });
      notify.success("Benefício cadastrado", "O benefício foi criado com sucesso.");
      setShowCreateModal(false);
      setForm(emptyForm);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 422) {
        notify.error("Valor inválido", "O valor do benefício em centavos deve ser estritamente positivo.");
      } else {
        notify.error("Erro ao cadastrar", "Não foi possível cadastrar o benefício.");
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<BenefitFormData> }) => {
      const cents = input.valueTierCents ? Math.round(parseFloat(input.valueTierCents.replace(",", ".")) * 100) : undefined;
      const validity = input.defaultValidityDays ? parseInt(input.defaultValidityDays, 10) : undefined;

      return updateBenefit(id, {
        name: input.name?.trim() || undefined,
        valueTierCents: cents && !isNaN(cents) ? cents : undefined,
        establishmentId: input.establishmentId === "" ? null : input.establishmentId,
        defaultValidityDays: validity && !isNaN(validity) ? validity : undefined,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all });
      notify.success("Benefício atualizado", "Os dados do benefício foram atualizados.");
      setEditingBenefit(null);
      setForm(emptyForm);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 422) {
        notify.error("Valor inválido", "O valor do benefício em centavos deve ser estritamente positivo.");
      } else {
        notify.error("Erro ao atualizar", "Não foi possível atualizar o benefício.");
      }
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeBenefit(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all });
      notify.success("Exclusão solicitada", "Solicitação processada.");
      setDeletingBenefit(null);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 405) {
        notify.error("Operação recusada", "O backend recusou a exclusão direta (405). Benefícios com vouchers emitidos não podem ser excluídos.");
      } else {
        notify.error("Erro ao remover", "Não foi possível remover o benefício.");
      }
      setDeletingBenefit(null);
    },
  });

  const filteredBenefits = useMemo(() => {
    if (!benefitsQuery.data) return [];
    return benefitsQuery.data.filter((item) => {
      const estName = item.establishmentId ? establishmentNameById[item.establishmentId] ?? "" : "GAV Central";
      const matchesSearch =
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        estName.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    });
  }, [benefitsQuery.data, searchTerm, establishmentNameById]);

  const handleOpenCreate = () => {
    setForm(emptyForm);
    setShowCreateModal(true);
  };

  const handleOpenEdit = (benefit: Benefit) => {
    setEditingBenefit(benefit);
    setForm({
      name: benefit.name,
      valueTierCents: (benefit.valueTierCents / 100).toString(),
      establishmentId: benefit.establishmentId ?? "",
      defaultValidityDays: benefit.defaultValidityDays?.toString() ?? "",
    });
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify.error("Nome obrigatório", "Informe o nome do benefício.");
      return;
    }

    const valueNumber = parseFloat(form.valueTierCents.replace(",", "."));
    if (isNaN(valueNumber) || valueNumber <= 0) {
      notify.error("Valor inválido", "Informe um valor maior que R$ 0,00.");
      return;
    }

    const valueTierCents = Math.round(valueNumber * 100);
    const defaultValidityDays = form.defaultValidityDays ? parseInt(form.defaultValidityDays, 10) : undefined;
    const establishmentId = form.establishmentId.trim() || undefined;

    if (editingBenefit) {
      updateMutation.mutate({
        id: editingBenefit.id,
        input: form,
      });
    } else {
      createMutation.mutate({
        name: form.name.trim(),
        valueTierCents,
        establishmentId,
        defaultValidityDays,
      });
    }
  };

  const formatCurrency = (cents: number) => {
    return (cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  };

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Benefícios
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie o catálogo de benefícios e brindes oferecidos pelos parceiros.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-6 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          <Plus size={20} />
          <span>NOVO BENEFÍCIO</span>
        </button>
      </header>

      {/* Barra de Pesquisa */}
      <div className="relative w-full max-w-md">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Pesquisar benefício ou parceiro..."
          className="w-full bg-card border border-border rounded-2xl py-3 pl-12 pr-4 text-sm text-text-base outline-none focus:border-primary transition-all shadow-sm"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm("")}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-base"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Tabela de Benefícios */}
      <div className="overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card shadow-sm">
        <div className="overflow-x-auto md:overflow-x-hidden md:hover:overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed border-collapse">
            <colgroup>
              <col className="w-[280px]" />
              <col className="w-[180px]" />
              <col className="w-[220px]" />
              <col className="w-[150px]" />
              <col className="w-[110px]" />
            </colgroup>

            <thead>
              <tr className="border-b border-border bg-input/40 text-left">
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Benefício
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Valor
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Estabelecimento
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Validade Padrão
                </th>
                <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Ações
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {benefitsQuery.isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Carregando benefícios...
                  </td>
                </tr>
              ) : benefitsQuery.isError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-red-500">
                    Erro ao carregar benefícios.
                  </td>
                </tr>
              ) : filteredBenefits.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Nenhum benefício encontrado.
                  </td>
                </tr>
              ) : (
                filteredBenefits.map((benefit) => (
                  <tr
                    key={benefit.id}
                    onClick={() => handleOpenEdit(benefit)}
                    className="group cursor-pointer transition-colors hover:bg-primary/5"
                  >
                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/20 transition-transform group-hover:scale-105">
                          <Gift size={21} />
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-text-base">
                            {benefit.name}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-2 text-sm font-bold text-text-base">
                        <DollarSign size={15} className="shrink-0 text-green-600" />
                        <span>{formatCurrency(benefit.valueTierCents)}</span>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-text-muted">
                        <Building2 size={15} className="shrink-0 text-primary" />
                        <span className="truncate">
                          {benefit.establishmentId
                            ? establishmentNameById[benefit.establishmentId] ?? benefit.establishmentId
                            : "Segmento (GAV Central)"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-text-muted">
                        <Calendar size={15} className="shrink-0 text-amber-500" />
                        <span>
                          {benefit.defaultValidityDays
                            ? `${benefit.defaultValidityDays} dias`
                            : "Padrão Sistema"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-5 text-right align-middle">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(benefit);
                          }}
                          title="Editar Benefício"
                          className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingBenefit(benefit);
                          }}
                          title="Excluir Benefício"
                          className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-red-500 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Criação / Edição */}
      {(showCreateModal || editingBenefit) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setShowCreateModal(false);
              setEditingBenefit(null);
            }}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-page p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-black tracking-tighter text-text-base">
                {editingBenefit ? "Editar Benefício" : "Novo Benefício"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingBenefit(null);
                }}
                className="text-text-muted hover:text-text-base p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Nome do Benefício / Brinde
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex: Jantar para Casal, Vale Refeição 50"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Valor de Face (R$)
                </label>
                <input
                  type="text"
                  value={form.valueTierCents}
                  onChange={(e) => setForm({ ...form, valueTierCents: e.target.value })}
                  placeholder="50,00"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Estabelecimento Parceiro
                </label>
                <select
                  value={form.establishmentId}
                  onChange={(e) => setForm({ ...form, establishmentId: e.target.value })}
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                >
                  <option value="">Nenhum (Segmento / GAV Central)</option>
                  {establishmentsQuery.data?.map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Validade Padrão (em dias)
                </label>
                <input
                  type="number"
                  min="1"
                  value={form.defaultValidityDays}
                  onChange={(e) => setForm({ ...form, defaultValidityDays: e.target.value })}
                  placeholder="Ex: 7 (deixe vazio para padrão do sistema)"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingBenefit(null);
                  }}
                  className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? "Salvando..."
                    : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Exclusão */}
      {deletingBenefit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDeletingBenefit(null)}
          />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-page p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center gap-5">
              <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center">
                <AlertCircle size={30} />
              </div>

              <div>
                <h3 className="text-xl font-bold text-text-base">
                  Remover Benefício?
                </h3>
                <p className="text-sm text-text-muted mt-2">
                  Deseja solicitar a remoção do benefício <strong>{deletingBenefit.name}</strong>?
                </p>
                <p className="text-xs text-text-muted/80 mt-1 italic">
                  Nota: Caso o benefício já possua vouchers emitidos vinculados, o backend responderá 405 (não permitido).
                </p>
              </div>

              <div className="flex w-full gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingBenefit(null)}
                  className="flex-1 py-3 rounded-2xl border border-border font-bold text-text-base hover:bg-border transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(deletingBenefit.id)}
                  disabled={removeMutation.isPending}
                  className="flex-1 py-3 rounded-2xl bg-red-500 hover:bg-red-600 text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {removeMutation.isPending ? "Removendo..." : "Confirmar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
