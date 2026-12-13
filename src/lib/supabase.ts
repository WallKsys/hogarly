import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { sessionStorageKey } from '@/lib/sessionKey';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error('Faltan EXPO_PUBLIC_SUPABASE_URL o EXPO_PUBLIC_SUPABASE_ANON_KEY (ver .env.example)');
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    storage: AsyncStorage, storageKey: sessionStorageKey(url),
    persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
  },
});
