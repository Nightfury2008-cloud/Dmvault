import { describe, expect, it } from 'vitest';
import { getSupabaseClient, requireSupabaseClient } from '../../src/lib/supabase/client';

describe('Supabase client factory', () => {
  it('returns null when Supabase env is missing', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getSupabaseClient()).toBeNull();
  });

  it('throws a clear error when required but not configured', () => {
    expect(() => requireSupabaseClient()).toThrow(/Supabase is not configured/);
  });
});
