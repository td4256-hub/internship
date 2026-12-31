import { createClient } from '@supabase/supabase-js'
import { env } from './env.js'

export const supabase =
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY
    ? createClient(
        env.SUPABASE_URL,
        env.SUPABASE_PUBLISHABLE_KEY
      )
    : null
