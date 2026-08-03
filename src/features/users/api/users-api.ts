import { apiRequest } from "../../../lib/api/api-client";
import type { CreateUserInput, UpdateUserInput, User } from "../types/user.types";

export function listUsers(): Promise<User[]> {
  return apiRequest<User[]>("/users");
}

export function getUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`);
}

export function createUser(input: CreateUserInput): Promise<User> {
  return apiRequest<User>("/users", {
    method: "POST",
    body: input,
  });
}

export function updateUser(id: string, input: UpdateUserInput): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function deactivateUser(id: string): Promise<User> {
  return apiRequest<User>(`/users/${id}`, {
    method: "DELETE",
  });
}
