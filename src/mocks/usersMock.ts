import type { User } from "../types/user";

export const MOCK_USERS: User[] = [
  {
    id: "1",
    partnerId: "1",
    name: "Ana Carolina",
    email: "ana@gavresorts.com.br",
    phone: "(11) 99999-1001",
    roles: ["ADMIN", "PARTNER_MANAGER"],
    isActive: true,
    permissions: {
      canReadQrCodeAndCode: true,
      canViewMonthlyHistory: true,
      canViewCurrentDayHistory: true,
      canSearchGiftHistory: true,
      canAttachFilesToGav: false,
    },
  },
  {
    id: "2",
    partnerId: "2",
    name: "Bruno Almeida",
    email: "bruno@gavresorts.com.br",
    phone: "(21) 98888-2020",
    roles: ["PARTNER_OPERATOR"],
    isActive: true,
    permissions: {
      canReadQrCodeAndCode: true,
      canViewMonthlyHistory: false,
      canViewCurrentDayHistory: true,
      canSearchGiftHistory: false,
      canAttachFilesToGav: true,
    },
  },
  {
    id: "3",
    partnerId: "3",
    name: "Camila Santos",
    email: "camila@gavresorts.com.br",
    phone: "(31) 97777-3030",
    roles: ["PARTNER_VIEWER"],
    isActive: false,
    permissions: {
      canReadQrCodeAndCode: false,
      canViewMonthlyHistory: true,
      canViewCurrentDayHistory: true,
      canSearchGiftHistory: true,
      canAttachFilesToGav: false,
    },
  },
];
