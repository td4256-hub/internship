import { createClient } from '@supabase/supabase-js'
import { env } from './env.js'

console.log('SUPABASE_URL:', env.SUPABASE_URL)
console.log(
  'AUTH USER ENDPOINT:',
  `${env.SUPABASE_URL}/auth/v1/user`
)

export const supabase =
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY
    ? createClient(
        env.SUPABASE_URL,
        env.SUPABASE_PUBLISHABLE_KEY
      )
    : null