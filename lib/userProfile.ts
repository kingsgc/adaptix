import type { User } from '@supabase/supabase-js';

const readString = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export const getUserFullName = (user: User | null | undefined) =>
  readString(user?.user_metadata?.full_name) ||
  readString(user?.user_metadata?.name) ||
  readString(user?.email) ||
  'Adaptix User';

export const getUserFirstName = (user: User | null | undefined) => {
  const fullName = getUserFullName(user);
  return fullName.split(' ')[0]?.trim() || 'there';
};

export const getUserEmail = (user: User | null | undefined) =>
  readString(user?.email) || 'No email';

export const getUserAvatarUrl = (user: User | null | undefined) =>
  readString(user?.user_metadata?.avatar_url) || '';

