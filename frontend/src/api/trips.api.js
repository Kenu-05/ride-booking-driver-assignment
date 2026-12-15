import apiClient from './client'

export async function listTrips(params = {}, signal) {
  return (await apiClient.get('/trips', { params, signal })).data.data.trips
}
export async function getTrip(tripId, signal) { return (await apiClient.get(`/trips/${tripId}`, { signal })).data.data.trip }
export async function createTrip(payload) { return (await apiClient.post('/trips', payload)).data.data.trip }
export async function assignTrip(tripId, payload) { return (await apiClient.post(`/trips/${tripId}/assign`, payload)).data.data.trip }
export async function transitionTrip(tripId, payload) { return (await apiClient.post(`/trips/${tripId}/transition`, payload)).data.data.trip }
export async function getTripActivity(tripId, signal) { return (await apiClient.get(`/trips/${tripId}/activity`, { signal })).data.data.activities }
