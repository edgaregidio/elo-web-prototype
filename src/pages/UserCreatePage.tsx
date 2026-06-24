import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { Partner, UserFormData, UserRole } from "../types/user";
import { getPartners } from "../services/partnerService";
import { PermissionSwitch } from "../components/common/users/PermissionSwitch";
import { RoleCard } from "../components/common/users/RoleCard";
import { USER_ROLES } from "../constants/userRoles";
import { MOCK_USER_PERMISSIONS } from "../mocks/userPermissionsMock";
import { MOCK_USERS } from "../mocks/usersMock";
import { notify } from "../components/@core/CustomToast";

type RequiredField = "partnerId" | "name" | "email" | "phone";
type PermissionValue = (typeof MOCK_USER_PERMISSIONS)[number]["value"];

const GAV_PERMISSION_VALUES: PermissionValue[] = [
  "canGenerateCorporateGifts",
  "canCreateOrEditUsers",
  "canActivateOrDeactivateUsers",
  "canViewPartnerStatementPage",
];

const PARTNER_PERMISSION_VALUES: PermissionValue[] = [
  "canReadQrCodeAndCode",
  "canViewMonthlyHistory",
  "canViewCurrentDayHistory",
  "canSearchGiftHistory",
  "canAttachFilesToGav",
  "canCreateOrEditUsers",
];

function getPermissionValuesByRole(role?: UserRole) {
  if (role === "USER_GAV_RESORTS") {
    return GAV_PERMISSION_VALUES;
  }

  if (role === "PARTNER_OPERATOR") {
    return PARTNER_PERMISSION_VALUES;
  }

  return [];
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
    roles: [],
    isActive: true,
    permissions: createDefaultPermissions(),
  };
}

export default function UserCreatePage() {
  const { userId } = useParams();
  const isEditing = Boolean(userId);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [form, setForm] = useState<UserFormData>(() => createEmptyUserForm());
  const [submitAttempted, setSubmitAttempted] = useState(false);

  useEffect(() => {
    loadPartners();
  }, []);

  useEffect(() => {
    if (!userId) {
      setForm(createEmptyUserForm());
      return;
    }

    const selectedUser = MOCK_USERS.find((user) => user.id === userId);

    if (!selectedUser) {
      setForm(createEmptyUserForm());
      return;
    }

    setForm({
      ...createEmptyUserForm(),
      ...selectedUser,
      permissions: {
        ...createDefaultPermissions(),
        ...selectedUser.permissions,
      },
    });
  }, [userId]);

  async function loadPartners() {
    const response = await getPartners();
    setPartners(response);
  }

  function hasFieldError(field: RequiredField) {
    if (!submitAttempted) {
      return false;
    }

    const validators: Record<RequiredField, boolean> = {
      partnerId: !form.partnerId,
      name: !form.name.trim(),
      email: !isValidEmail(form.email),
      phone: onlyNumbers(form.phone).length < 10,
    };

    return validators[field];
  }

  function inputClassName(field: RequiredField) {
    return `h-12 w-full rounded-xl border bg-input px-4 text-text-base outline-none transition-all placeholder:text-text-muted/50 focus:border-primary ${
      hasFieldError(field) ? "border-red-300 focus:border-red-400" : "border-border"
    }`;
  }

  function sectionClassName(hasError: boolean) {
    return `rounded-3xl border bg-card p-8 shadow-sm transition-all ${
      submitAttempted && hasError ? "border-red-200" : "border-border"
    }`;
  }

  const selectedRole = form.roles[0];
  const visiblePermissionValues = getPermissionValuesByRole(selectedRole);
  const visiblePermissions = MOCK_USER_PERMISSIONS.filter((permission) =>
    visiblePermissionValues.includes(permission.value)
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitAttempted(true);

    const hasVisiblePermissionSelected = visiblePermissions.some(
      (permission) => form.permissions[permission.value]
    );

    if (!form.partnerId) {
      notify.error("Parceiro obrigatório", "Selecione um parceiro.");
      return;
    }

    if (!form.name.trim()) {
      notify.error("Nome obrigatório", "Informe o nome do usuário.");
      return;
    }

    if (!isValidEmail(form.email)) {
      notify.error("E-mail inválido", "Informe um e-mail válido.");
      return;
    }

    if (onlyNumbers(form.phone).length < 10) {
      notify.error("WhatsApp obrigatório", "Informe um número de WhatsApp válido.");
      return;
    }

    if (form.roles.length === 0) {
      notify.error("Perfil obrigatório", "Selecione pelo menos um perfil de acesso.");
      return;
    }

    if (!hasVisiblePermissionSelected) {
      notify.error(
        "Permissão obrigatória",
        "Selecione pelo menos uma permissão extra deste perfil."
      );
      return;
    }

    const sanitizedPermissions = createDefaultPermissions();

    visiblePermissionValues.forEach((permissionValue) => {
      sanitizedPermissions[permissionValue] = form.permissions[permissionValue] ?? false;
    });

    const sanitizedForm = {
      ...form,
      permissions: sanitizedPermissions,
    };

    console.log(sanitizedForm);
    notify.success("Usuário salvo", "Os dados do usuário foram validados com sucesso.");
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
                Parceiro <span className="text-red-500">*</span>
              </label>

              <select
                required
                value={form.partnerId}
                onChange={(e) =>
                  setForm({
                    ...form,
                    partnerId: e.target.value,
                  })
                }
                className={inputClassName("partnerId")}
              >
                <option value="">
                  Selecione um parceiro
                </option>

                {partners.map((partner) => (
                  <option
                    key={partner.id}
                    value={partner.id}
                  >
                    {partner.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold text-text-base">
                Nome <span className="text-red-500">*</span>
              </label>

              <input
                required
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
                E-mail <span className="text-red-500">*</span>
              </label>

              <input
                required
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
                WhatsApp <span className="text-red-500">*</span>
              </label>

              <input
                required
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

        <div className={sectionClassName(form.roles.length === 0)}>
          <h2 className="mb-6 text-lg font-black uppercase tracking-tighter text-text-base">
            Perfil de Acesso <span className="text-red-500">*</span>
          </h2>

          <div
            role="radiogroup"
            className="grid gap-4 lg:grid-cols-4"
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
            Permissões Extras <span className="text-red-500">*</span>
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
                  checked={form.permissions[permission.value]}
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
            <div className="flex items-center justify-between gap-6">
              <div>
                <h2 className="font-black text-text-base">
                  Status do Usuário
                </h2>
                <p className="text-sm font-medium text-text-muted">
                  Ative ou desative o acesso deste usuário ao sistema.
                </p>
              </div>

              <PermissionSwitch
                label="Ativado"
                checked={form.isActive}
                onChange={(value) =>
                  setForm({
                    ...form,
                    isActive: value,
                  })
                }
              />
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
