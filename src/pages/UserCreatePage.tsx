import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, X } from "lucide-react";
import type { UserFormData, UserRole } from "../types/user";
import { PermissionSwitch } from "../components/common/users/PermissionSwitch";
import { RoleCard } from "../components/common/users/RoleCard";
import { USER_ROLES } from "../constants/userRoles";
import { MOCK_USER_PERMISSIONS } from "../mocks/userPermissionsMock";
import { listEstablishments } from "../features/establishments/api/establishments-api";
import { createUser, getUser, updateUser } from "../features/users/api/users-api";
import { queryKeys } from "../lib/query/query-keys";
import { notify } from "../components/@core/CustomToast";

type RequiredField = "partnerId" | "name" | "email" | "phone";

function getPermissionValuesByRole(role?: UserRole) {
  const roleDef = USER_ROLES.find((r) => r.value === role);
  return roleDef ? roleDef.permissions : [];
}

function createDefaultPermissions() {
  return Object.fromEntries(
    MOCK_USER_PERMISSIONS.map((permission) => [permission.value, false])
  );
}

function onlyNumbers(value: string) {
  return value.replace(/\D/g, "");
}

function maskPhone(value: string) {
  const numbers = onlyNumbers(value).slice(0, 11);

  if (numbers.length <= 2) {
    return numbers.replace(/(\d{0,2})/, "($1").replace("()", "");
  }

  if (numbers.length <= 6) {
    return numbers.replace(/(\d{2})(\d{0,4})/, "($1) $2");
  }

  if (numbers.length <= 10) {
    return numbers.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
  }

  return numbers.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3");
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createEmptyUserForm(): UserFormData {
  return {
    partnerId: "",
    name: "",
    email: "",
    phone: "",
    roles: ["PARTNER_OPERATOR"],
    isActive: true,
    permissions: createDefaultPermissions(),
  };
}

export default function UserCreatePage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEditing = Boolean(userId);
  const [form, setForm] = useState<UserFormData>(() => createEmptyUserForm());
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const userQuery = useQuery({
    queryKey: queryKeys.users.detail(userId ?? ""),
    queryFn: () => getUser(userId!),
    enabled: isEditing,
  });

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: listEstablishments,
  });

  const partners = establishmentsQuery.data ?? [];

  const updateMutation = useMutation({
    mutationFn: (input: Parameters<typeof updateUser>[1]) => updateUser(userId!, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.users.detail(userId!), updated);
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() });
      notify.success("Usuário atualizado", "Os dados do usuário foram atualizados com sucesso.");
      navigate("/users");
    },
    onError: () => {
      notify.error("Erro ao atualizar", "Não foi possível atualizar os dados do usuário.");
    },
  });

  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.list() });
      notify.success("Usuário criado", "O novo usuário foi cadastrado com sucesso.");
      navigate("/users");
    },
    onError: () => {
      notify.error("Erro ao criar", "Não foi possível criar o usuário.");
    },
  });

  useEffect(() => {
    if (!userId) {
      setForm(createEmptyUserForm());
      return;
    }

    if (userQuery.data) {
      const fetchedUser = userQuery.data;
      const matchedRoleDef = USER_ROLES.find(
        (r) => r.id === fetchedUser.roleId || r.value === fetchedUser.role
      );
      const userRoleValue = matchedRoleDef?.value ?? "PARTNER_OPERATOR";

      const initialPermissions = createDefaultPermissions();
      if (Array.isArray(fetchedUser.permissions)) {
        fetchedUser.permissions.forEach((permKey) => {
          initialPermissions[permKey] = true;
        });
      } else if (matchedRoleDef) {
        matchedRoleDef.permissions.forEach((permKey) => {
          initialPermissions[permKey] = true;
        });
      }

      setForm({
        partnerId: fetchedUser.establishmentId ?? "",
        name: fetchedUser.name ?? fetchedUser.login,
        email: fetchedUser.email ?? "",
        phone: "",
        roles: [userRoleValue],
        isActive: fetchedUser.active,
        permissions: initialPermissions,
      });
    }
  }, [userId, userQuery.data]);

  function hasFieldError(field: RequiredField) {
    if (!submitAttempted) {
      return false;
    }

    const validators: Record<RequiredField, boolean> = {
      partnerId: form.roles[0] !== "GAV_CENTRAL" && !form.partnerId,
      name: !form.name.trim(),
      email: !isValidEmail(form.email),
      phone: false,
    };

    return validators[field];
  }

  function inputClassName(field: RequiredField) {
    return `h-12 w-full rounded-xl border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary ${hasFieldError(field) ? "border-red-300 focus:border-red-400" : "border-border"
      }`;
  }

  function sectionClassName(hasError: boolean) {
    return `rounded-3xl border bg-card p-8 shadow-sm transition-all ${submitAttempted && hasError ? "border-red-200" : "border-border"
      }`;
  }

  const selectedRole = form.roles[0];
  const selectedRoleDef = USER_ROLES.find((r) => r.value === selectedRole);
  const visiblePermissionValues = getPermissionValuesByRole(selectedRole);
  const visiblePermissions = MOCK_USER_PERMISSIONS.filter((permission) =>
    visiblePermissionValues.includes(permission.value)
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitAttempted(true);

    const roleIdToUse = selectedRoleDef?.id ?? "3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4d03";

    if (isEditing && userId) {
      updateMutation.mutate({
        name: form.name.trim() || null,
        email: form.email.trim() || null,
        roleId: roleIdToUse,
        establishmentId: form.roles[0] === "GAV_CENTRAL" ? null : form.partnerId || null,
        active: form.isActive,
      });
      return;
    }

    createMutation.mutate({
      login: form.email.trim() || form.name.toLowerCase().replace(/\s+/g, "."),
      password: "DefaultPassword123!",
      roleId: roleIdToUse,
      name: form.name.trim() || null,
      email: form.email.trim() || null,
      establishmentId: form.roles[0] === "GAV_CENTRAL" ? null : form.partnerId || null,
    });
  }


  function toggleRole(role: UserRole) {
    if (form.roles[0] === role) {
      return;
    }

    setForm((currentForm) => ({
      ...currentForm,
      roles: [role],
      permissions: createDefaultPermissions(),
    }));
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <Link
          to="/users"
          className="inline-flex w-fit items-center gap-2 text-xs font-black uppercase tracking-widest text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={16} />
          Voltar para usuários
        </Link>
      </div>

      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            {isEditing ? "Editar Usuário" : "Novo Usuário"}
          </h1>

          <p className="mt-1 text-sm md:text-base font-medium text-text-muted">
            {isEditing
              ? "Atualize os dados, perfis, permissões e status do usuário."
              : "Cadastre um usuário para acesso ao parceiro."}
          </p>
        </div>
      </div>

      <form
        id="user-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Dados do Usuário
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                Parceiro {form.roles[0] === "GAV_CENTRAL" && <span className="text-xs font-normal text-text-muted">(GAV Central - Global)</span>}
              </label>

              <select
                disabled={form.roles[0] === "GAV_CENTRAL"}
                value={form.roles[0] === "GAV_CENTRAL" ? "" : form.partnerId}
                onChange={(e) =>
                  setForm({
                    ...form,
                    partnerId: e.target.value,
                  })
                }
                className={inputClassName("partnerId")}
              >
                <option value="">
                  {form.roles[0] === "GAV_CENTRAL" ? "GAV Central (Todas as empresas)" : "Selecione um parceiro"}
                </option>

                {partners.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                Nome
              </label>

              <input
                value={form.name}
                onChange={(e) =>
                  setForm({
                    ...form,
                    name: e.target.value,
                  })
                }
                className={inputClassName("name")}
                placeholder="Digite o nome"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                E-mail
              </label>

              <input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm({
                    ...form,
                    email: e.target.value,
                  })
                }
                className={inputClassName("email")}
                placeholder="Digite o e-mail"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                WhatsApp
              </label>

              <input
                inputMode="numeric"
                value={form.phone}
                onChange={(e) =>
                  setForm({
                    ...form,
                    phone: maskPhone(e.target.value),
                  })
                }
                className={inputClassName("phone")}
                placeholder="(00) 00000-0000"
              />
            </div>
          </div>
        </div>

        <div className={sectionClassName(false)}>
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Perfil de Acesso
          </h2>

          <div
            role="radiogroup"
            className="grid gap-4 md:grid-cols-3"
          >
            {USER_ROLES.map((role) => (
              <RoleCard
                key={role.value}
                title={role.label}
                description={role.description}
                selected={form.roles.includes(role.value)}
                onClick={() => toggleRole(role.value)}
              />
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-card p-8 shadow-sm transition-all">
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Permissões Extras
          </h2>

          <div className="space-y-4">
            {visiblePermissions.length === 0 ? (
              <p className="rounded-xl border border-border bg-card/40 p-4 text-sm font-medium text-text-muted">
                Selecione um perfil de acesso para visualizar as permissões disponíveis.
              </p>
            ) : (
              visiblePermissions.map((permission) => (
                <PermissionSwitch
                  key={permission.value}
                  label={permission.label}
                  checked={true}
                  readOnly={true}
                  onChange={(value) =>
                    setForm({
                      ...form,
                      permissions: {
                        ...form.permissions,
                        [permission.value]: value,
                      },
                    })
                  }
                />
              ))
            )}
          </div>
        </div>

        {isEditing && (
          <div className="rounded-3xl border border-border bg-card p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
                    Status do Usuário
                  </h2>
                  <span
                    className={`rounded-lg px-3 py-1 text-[10px] font-black uppercase ${
                      form.isActive
                        ? "bg-green-500/10 text-green-500"
                        : "bg-red-500/10 text-red-500"
                    }`}
                  >
                    {form.isActive ? "Ativo" : "Inativo"}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-text-muted">
                  Ative ou desative o acesso deste usuário ao sistema.
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({ ...prev, isActive: !prev.isActive }))
                }
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors duration-300 cursor-pointer focus:outline-none ${
                  form.isActive ? "bg-primary" : "bg-border"
                }`}
              >
                <span
                  className={`flex h-6 w-6 transform items-center justify-center rounded-full bg-white text-slate-800 shadow-md transition-transform duration-300 ${
                    form.isActive ? "translate-x-7" : "translate-x-1"
                  }`}
                >
                  {form.isActive ? (
                    <Check size={14} className="text-primary stroke-[3]" />
                  ) : (
                    <X size={12} className="text-text-muted stroke-[2.5]" />
                  )}
                </span>
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="flex cursor-pointer items-center justify-center gap-3 bg-primary hover:bg-primary-hover text-white px-8 py-4 rounded-2xl font-bold transition-all shadow-xl shadow-primary/20 active:scale-95 text-sm md:text-base"
          >
            Salvar
          </button>
        </div>
      </form>
    </div>
  );
}
