export interface AppEnv {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export function getAppEnv(): AppEnv {
  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}
