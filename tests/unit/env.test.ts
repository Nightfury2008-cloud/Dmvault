import { describe, expect, it } from 'vitest';
import { getAppEnv } from '../../src/lib/config/env';

describe('getAppEnv', () => {
  it('reads Supabase configuration from process.env', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic-anon-key';

    const env = getAppEnv();

    expect(env.supabaseUrl).toBe('https://example.supabase.co');
    expect(env.supabaseAnonKey).toBe('synthetic-anon-key');
  });

  it('returns undefined values when Supabase is not configured', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const env = getAppEnv();

    expect(env.supabaseUrl).toBeUndefined();
    expect(env.supabaseAnonKey).toBeUndefined();
  });
});
