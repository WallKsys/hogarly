import { supabase } from '@/lib/supabase';

export type Profile = { displayName: string; visibility: 'open' | 'private'; notifications: boolean };

export const myProfileKey = (userId: string | null) => ['my-profile', userId] as const;

export async function fetchMyProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('household_members')
    .select('display_name, visibility, notifications_enabled').eq('user_id', userId).eq('status', 'active').single();
  if (error) throw error;
  return { displayName: data.display_name, visibility: data.visibility, notifications: data.notifications_enabled };
}

export async function setMyProfile(profile: Profile): Promise<void> {
  const { error } = await supabase.rpc('set_my_profile', {
    p_display_name: profile.displayName,
    p_visibility: profile.visibility,
    p_notifications: profile.notifications,
  });
  if (error) throw error;
}
