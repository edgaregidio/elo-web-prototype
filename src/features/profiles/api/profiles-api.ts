import { apiRequest } from '../../../lib/api/api-client'
import type {
  PermissionProfile,
  ProfileDraft,
  ProfileUpdate,
  ProfileUpdateResult,
} from '../types/profile.types'

export function listProfiles(): Promise<PermissionProfile[]> {
  return apiRequest('/profiles')
}
export function getProfile(id: string): Promise<PermissionProfile> {
  return apiRequest(`/profiles/${id}`)
}
export function createProfile(draft: ProfileDraft): Promise<PermissionProfile> {
  return apiRequest('/profiles', { method: 'POST', body: draft })
}
export function updateProfile(id: string, draft: ProfileUpdate): Promise<ProfileUpdateResult> {
  return apiRequest(`/profiles/${id}`, { method: 'PATCH', body: draft })
}
export function archiveProfile(id: string): Promise<void> {
  return apiRequest(`/profiles/${id}/archive`, { method: 'POST' })
}
