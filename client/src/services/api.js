const baseUrl = import.meta.env.VITE_API_URL || '/api/v1'

export async function getHealth() {
  const response = await fetch(`${baseUrl}/health`)
  if (!response.ok) throw new Error(`API request failed: ${response.status}`)
  return response.json()
}

export async function getMe(token) {
  const response = await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error(`Authentication failed: ${response.status}`)
  const body = await response.json()
  return body.data
}
