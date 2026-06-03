import type { Partner } from "../types/user";


export async function getPartners(): Promise<Partner[]> {
  return [
    {
      id: "1",
      name: "Restaurante Premium",
    },
    {
      id: "2",
      name: "Churrascaria Prime",
    },
    {
      id: "3",
      name: "Pizzaria Bella Itália",
    },
  ];
}