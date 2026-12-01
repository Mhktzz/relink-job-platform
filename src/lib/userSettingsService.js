import { supabase } from './supabaseClient.js'

function isMissingRelationOrColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    error.status === 404 ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  )
}

function getLocalSettings(userId) {
  try {
    const saved = localStorage.getItem(`relink_user_settings_${userId}`)
    return saved ? JSON.parse(saved) : {}
  } catch {
    return {}
  }
}

function saveLocalSettings(userId, settings) {
  try {
    localStorage.setItem(`relink_user_settings_${userId}`, JSON.stringify(settings || {}))
  } catch {}
}

async function requireCurrentUser(userId) {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error

  const user = data.session?.user
  if (!user || user.id !== userId) {
    throw new Error('Sesi login tidak valid. Silakan masuk kembali.')
  }
  return user
}

export async function fetchUserSettings(userId) {
  const user = await requireCurrentUser(userId)

  const { data, error } = await supabase
    .from('user_settings')
    .select('settings')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    if (isMissingRelationOrColumnError(error)) {
      const metaSettings = user?.user_metadata?.relink_settings || {}
      const localSettings = getLocalSettings(userId)
      return { ...localSettings, ...metaSettings }
    }
    throw error
  }

  return data?.settings || user?.user_metadata?.relink_settings || getLocalSettings(userId)
}

export async function saveUserSettings(userId, settings) {
  await requireCurrentUser(userId)
  saveLocalSettings(userId, settings)

  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      settings,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  )

  if (error) {
    if (isMissingRelationOrColumnError(error)) {
      const { error: authErr } = await supabase.auth.updateUser({
        data: { relink_settings: settings },
      })
      if (authErr) throw authErr
      return
    }
    throw error
  }
}
