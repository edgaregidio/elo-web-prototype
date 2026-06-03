import { useEffect, useMemo, useState } from "react";
import { Building2, Edit, Mail, ShieldCheck, UserPlus, Users as UsersIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { USER_ROLES } from "../constants/userRoles";
import { MOCK_USERS } from "../mocks/usersMock";
import { getPartners } from "../services/partnerService";
import type { Partner } from "../types/user";

const roleLabelByValue = Object.fromEntries(
  USER_ROLES.map((role) => [role.value, role.label])
);

export function Users() {
  const navigate = useNavigate();
  const [partners, setPartners] = useState<Partner[]>([]);

  useEffect(() => {
    async function loadPartners() {
      const response = await getPartners();
      setPartners(response);
    }

    loadPartners();
  }, []);

  const partnerNameById = useMemo(() => {
    return Object.fromEntries(
      partners.map((partner) => [partner.id, partner.name])
    );
  }, [partners]);

  const sortedUsers = useMemo(() => {
    return [...MOCK_USERS].sort((firstUser, secondUser) =>
      firstUser.name.localeCompare(secondUser.name, "pt-BR")
    );
  }, []);

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Usu?rios
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie usu?rios, perfis e permiss?es de acesso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/createvc")}
          className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-6 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
        >
          <UserPlus size={20} />
          <span>NOVO USU?RIO</span>
        </button>
      </header>

      <div className="overflow-hidden rounded-[28px] md:rounded-[32px] border border-border bg-card shadow-sm">
        <div className="overflow-x-auto md:overflow-x-hidden md:hover:overflow-x-auto">
          <table className="w-full min-w-[1060px] table-fixed border-collapse">
            <colgroup>
              <col className="w-[240px]" />
              <col className="w-[260px]" />
              <col className="w-[210px]" />
              <col className="w-[250px]" />
              <col className="w-[110px]" />
              <col className="w-[90px]" />
            </colgroup>

            <thead>
              <tr className="border-b border-border bg-input/40 text-left">
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Usu?rio
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  E-mail
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Parceiro
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Fun??o
                </th>
                <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Status
                </th>
                <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-text-muted">
                  A??es
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {sortedUsers.map((user) => (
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
                          {user.name}
                        </p>
                        <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-widest text-text-muted">
                          {user.phone}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <div className="flex min-w-0 items-center gap-3 text-sm font-semibold text-text-muted">
                      <Mail size={15} className="shrink-0 text-primary" />
                      <span className="block max-w-[190px] truncate">
                        {user.email}
                      </span>
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <div className="flex min-w-0 items-center gap-3 text-sm font-bold text-text-base">
                      <Building2 size={16} className="shrink-0 text-primary" />
                      <span className="block max-w-[150px] truncate">
                        {partnerNameById[user.partnerId] ?? "N?o informado"}
                      </span>
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <div className="flex max-w-[210px] flex-wrap gap-2">
                      {user.roles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary"
                        >
                          <ShieldCheck size={12} className="shrink-0" />
                          <span className="truncate">{roleLabelByValue[role]}</span>
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="px-6 py-5 align-middle">
                    <span
                      className={`inline-flex rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                        user.isActive
                          ? "bg-green-500/10 text-green-500"
                          : "bg-red-500/10 text-red-500"
                      }`}
                    >
                      {user.isActive ? "Ativo" : "Inativo"}
                    </span>
                  </td>

                  <td className="px-6 py-5 text-right align-middle">
                    <div className="inline-flex rounded-xl border border-border p-2 text-text-muted transition-colors group-hover:text-primary">
                      <Edit size={18} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
