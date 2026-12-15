export function getApiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error?.code === 'ERR_CANCELED') return ''
  if (!error?.response) return 'Unable to reach the backend. Check the server and try again.'
  return error.response.data?.message || fallback
}

export function getConflictMessage(error) {
  if (error?.response?.status !== 409) return getApiErrorMessage(error)
  if (error.response.data?.details?.currentVersion !== undefined) return 'This trip changed while you were reviewing it. The latest trip and driver availability have been refreshed; review and confirm again.'
  return error.response.data?.message || 'The driver or vehicle schedule changed. Refresh eligibility and review the assignment again.'
}
