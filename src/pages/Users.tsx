import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Edit, Mail, UserPlus, Users as UsersIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { listEstablishments } from "../features/establishments/api/establishments-api";
import { listUsers } from "../features/users/api/users-api";
import { queryKeys } from "../lib/query/query-keys";

export function Users() {
  const navigate = useNavigate();

  const usersQuery = useQuery({
    queryKey: queryKeys.users.list(),
    queryFn: listUsers,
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

  const sortedUsers = useMemo(() => {
    if (!usersQuery.data) return [];
    return [...usersQuery.data].sort((firstUser, secondUser) => {
      const firstName = firstUser.name ?? firstUser.login;
      const secondName = secondUser.name ?? secondUser.login;
      return firstName.localeCompare(secondName, "pt-BR");
    });
  }, [usersQuery.data]);

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Usuários
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie usuários e permissões de acesso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/createuser")}
          className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-6 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          <UserPlus size={20} />
          <span>NOVO USUÁRIO</span>
        </button>
      </header>

      <div className="overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card shadow-sm">
        <div className="overflow-x-auto md:overflow-x-hidden md:hover:overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed border-collapse">
            <colgroup>
              <col className="w-[240px]" />
              <col className="w-[260px]" />
              <col className="w-[210px]" />
              <col className="w-[110px]" />
              <col className="w-[90px]" />
            </colgroup>

            <thead>
              <tr className="border-b border-border bg-input/40 text-left">
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Usuário
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  E-mail
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Parceiro
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Status
                </th>
                <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Ações
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {usersQuery.isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Carregando usuários...
                  </td>
                </tr>
              ) : usersQuery.isError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-red-500">
                    Erro ao carregar usuários.
                  </td>
                </tr>
              ) : sortedUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm font-semibold text-text-muted">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              ) : (
                sortedUsers.map((user) => (
                  <tr
                    key={user.id}
                    onClick={() => navigate(`/users/${user.id}/edit`)}
                    className="group cursor-pointer transition-colors hover:bg-primary/5"
                  >
                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/20 transition-transform group-hover:scale-105">
                          <UsersIcon size={21} />
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-text-base">
                            {user.name ?? user.login}
                          </p>
                          <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-widest text-text-muted">
                            {user.login}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-3 text-sm font-semibold text-text-muted">
                        <Mail size={15} className="shrink-0 text-primary" />
                        <span className="block max-w-[190px] truncate">
                          {user.email ?? "Não informado"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <div className="flex min-w-0 items-center gap-3 text-sm font-bold text-text-base">
                        <Building2 size={16} className="shrink-0 text-primary" />
                        <span className="block max-w-[150px] truncate">
                          {user.establishmentId
                            ? establishmentNameById[user.establishmentId] ?? "Não informado"
                            : "GAV Central"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-5 align-middle">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                          user.active
                            ? "bg-green-500/10 text-green-500"
                            : "bg-red-500/10 text-red-500"
                        }`}
                      >
                        {user.active ? "Ativo" : "Inativo"}
                      </span>
                    </td>

                    <td className="px-6 py-5 text-right align-middle">
                      <div className="inline-flex rounded-xl border border-border p-2 text-text-muted transition-colors group-hover:text-primary">
                        <Edit size={18} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

