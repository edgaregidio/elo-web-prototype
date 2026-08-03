import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Edit, Mail, Phone, Plus, Search, Trash2, UserCheck, UserPlus, X } from "lucide-react";
import { notify } from "../components/@core/CustomToast";
import {
  createBeneficiary,
  listBeneficiaries,
  removeBeneficiary,
  updateBeneficiary,
} from "../features/beneficiaries/api/beneficiaries-api";
import type {
  Beneficiary,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from "../features/beneficiaries/types/beneficiary.types";
import { queryKeys } from "../lib/query/query-keys";
import { ApiError } from "../lib/api/api-error";

const emptyForm: CreateBeneficiaryInput = {
  name: "",
  email: "",
  phone: "",
};

export function Beneficiaries() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null);
  const [deletingBeneficiary, setDeletingBeneficiary] = useState<Beneficiary | null>(null);
  const [form, setForm] = useState<CreateBeneficiaryInput>(emptyForm);

  const beneficiariesQuery = useQuery({
    queryKey: queryKeys.beneficiaries.list(),
    queryFn: listBeneficiaries,
  });

  const createMutation = useMutation({
    mutationFn: createBeneficiary,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all });
      notify.success("Beneficiário cadastrado", "O beneficiário foi adicionado com sucesso.");
      setShowCreateModal(false);
      setForm(emptyForm);
    },
    onError: () => {
      notify.error("Erro ao cadastrar", "Não foi possível cadastrar o beneficiário.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBeneficiaryInput }) =>
      updateBeneficiary(id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all });
      notify.success("Beneficiário atualizado", "Os dados do beneficiário foram atualizados.");
      setEditingBeneficiary(null);
      setForm(emptyForm);
    },
    onError: () => {
      notify.error("Erro ao atualizar", "Não foi possível atualizar o beneficiário.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeBeneficiary(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all });
      notify.success("Exclusão realizada", "Solicitação de remoção/pseudonimização processada.");
      setDeletingBeneficiary(null);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 405) {
        notify.error("Operação recusada", "O backend recusou a exclusão direta (405). Use a atualização com pseudonimização.");
      } else {
        notify.error("Erro ao remover", "Não foi possível remover o beneficiário.");
      }
      setDeletingBeneficiary(null);
    },
  });

  const filteredBeneficiaries = useMemo(() => {
    if (!beneficiariesQuery.data) return [];
    return beneficiariesQuery.data.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.email && item.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (item.phone && item.phone.includes(searchTerm));
      return matchesSearch;
    });
  }, [beneficiariesQuery.data, searchTerm]);

  const handleOpenCreate = () => {
    setForm(emptyForm);
    setShowCreateModal(true);
  };

  const handleOpenEdit = (beneficiary: Beneficiary) => {
    setEditingBeneficiary(beneficiary);
    setForm({
      name: beneficiary.name,
      email: beneficiary.email ?? "",
      phone: beneficiary.phone ?? "",
    });
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify.error("Nome obrigatório", "Informe o nome do beneficiário.");
      return;
    }

    if (editingBeneficiary) {
      updateMutation.mutate({
        id: editingBeneficiary.id,
        input: {
          name: form.name.trim(),
          email: form.email?.trim() || null,
          phone: form.phone?.trim() || null,
        },
      });
    } else {
      createMutation.mutate({
        name: form.name.trim(),
        email: form.email?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
      });
    }
  };

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Beneficiários
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie os clientes e portadores dos vouchers GAV.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-6 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          <UserPlus size={20} />
          <span>NOVO BENEFICIÁRIO</span>
        </button>
      </header>

      {/* Barra de Pesquisa */}
      <div className="relative w-full max-w-md">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Pesquisar por nome, e-mail ou telefone..."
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

      {/* Tabela de Beneficiários */}
      <div className="overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card shadow-sm">
        <div className="overflow-x-auto md:overflow-x-hidden md:hover:overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed border-collapse">
            <colgroup>
              <col className="w-[280px]" />
              <col className="w-[250px]" />
              <col className="w-[180px]" />
              <col className="w-[110px]" />
            </colgroup>

            <thead>
              <tr className="border-b border-border bg-input/40 text-left">
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Beneficiário
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  E-mail
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Telefone
                </th>
                <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Ações
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {beneficiariesQuery.isLoading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Carregando beneficiários...
                  </td>
                </tr>
              ) : beneficiariesQuery.isError ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm font-semibold text-red-500">
                    Erro ao carregar beneficiários.
                  </td>
                </tr>
              ) : filteredBeneficiaries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Nenhum beneficiário encontrado.
                  </td>
                </tr>
              ) : (
                filteredBeneficiaries.map((beneficiary) => (
                  <tr
                    key={beneficiary.id}
                    onClick={() => handleOpenEdit(beneficiary)}
                    className="group cursor-pointer transition-colors hover:bg-primary/5"
                  >
                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/20 transition-transform group-hover:scale-105">
                          <UserCheck size={21} />
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-text-base">
                            {beneficiary.name}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-3 text-sm font-semibold text-text-muted">
                        <Mail size={15} className="shrink-0 text-primary" />
                        <span className="block max-w-[200px] truncate">
                          {beneficiary.email ?? "Não informado"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-3 text-sm font-semibold text-text-muted">
                        <Phone size={15} className="shrink-0 text-primary" />
                        <span>{beneficiary.phone ?? "Não informado"}</span>
                      </div>
                    </td>

                    <td className="px-6 py-5 text-right align-middle">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(beneficiary);
                          }}
                          title="Editar Beneficiário"
                          className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingBeneficiary(beneficiary);
                          }}
                          title="Excluir/Pseudonimizar Beneficiário"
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
      {(showCreateModal || editingBeneficiary) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setShowCreateModal(false);
              setEditingBeneficiary(null);
            }}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-page p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-black tracking-tighter text-text-base">
                {editingBeneficiary ? "Editar Beneficiário" : "Novo Beneficiário"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingBeneficiary(null);
                }}
                className="text-text-muted hover:text-text-base p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Nome
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Nome do beneficiário"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  E-mail
                </label>
                <input
                  type="email"
                  value={form.email ?? ""}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="exemplo@email.com"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={form.phone ?? ""}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+55 62 99999-0000"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingBeneficiary(null);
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
      {deletingBeneficiary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDeletingBeneficiary(null)}
          />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-page p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center gap-5">
              <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center">
                <AlertCircle size={30} />
              </div>

              <div>
                <h3 className="text-xl font-bold text-text-base">
                  Remover Beneficiário?
                </h3>
                <p className="text-sm text-text-muted mt-2">
                  Deseja solicitar a remoção do beneficiário <strong>{deletingBeneficiary.name}</strong>?
                </p>
                <p className="text-xs text-text-muted/80 mt-1 italic">
                  Nota: Caso existam vouchers vinculados, o backend responderá 405 recomendando a edição pseudonimizada dos dados.
                </p>
              </div>

              <div className="flex w-full gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingBeneficiary(null)}
                  className="flex-1 py-3 rounded-2xl border border-border font-bold text-text-base hover:bg-border transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(deletingBeneficiary.id)}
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
