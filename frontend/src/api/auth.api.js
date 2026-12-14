import apiClient from './client'

export async function loginRequest(credentials) { return (await apiClient.post('/auth/login', credentials)).data.data }
export async function currentUserRequest() { return (await apiClient.get('/auth/me')).data.data.user }
