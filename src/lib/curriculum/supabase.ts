// The one shared Supabase client for the whole site, the Leaders
// Workspace (src/lib/workspace/auth.ts re-exports this) and the public
// registration form on Join Us. Browser-only module, PUBLIC_ vars are inlined at build
// time by Vite, and the anon/publishable key is designed to be exposed
// client-side: access is actually governed by real Supabase Auth plus
// each table's Row Level Security policy, not by keeping this key
// secret.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!)
  : null;
