import apiClient from './client'

export async function getDriverEligibility(params, signal) {
  return (await apiClient.get('/drivers', { params, signal })).data.data.drivers
}
