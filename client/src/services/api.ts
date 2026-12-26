const baseUrl = import.meta.env.VITE_API_URL || '/api/v1'

export async function getHealth(): Promise<{ status: string }> {
  const response = await fetch(`${baseUrl}/health`)
  if (!response.ok) throw new Error(`API request failed: ${response.status}`)
  return response.json() as Promise<{ status: string }>
}

export async function getMe(token: string): Promise<{ id: string; fullName: string; role: string; permissions: string[] }> {
  const response = await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error(`Authentication failed: ${response.status}`)
  const body = await response.json()
  return body.data
}
