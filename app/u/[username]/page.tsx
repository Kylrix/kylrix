import type { Metadata } from 'next';
import { Profile } from '@/components/profile/ProfileRedesign';
import { UsersService } from '@/lib/services/users';
import { buildShareOgMetadata } from '@/lib/og/resolve-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const cleanUsername = username ? username.replace(/^@/, '') : '';
  return buildShareOgMetadata('profile', cleanUsername);
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const cleanUsername = username ? username.replace(/^@/, '') : '';
  const profile = await UsersService.getProfile(cleanUsername);

  return (
    <div className="w-full min-h-screen bg-[#161412] text-white pointer-events-auto">
      <Profile
        username={cleanUsername}
        initialProfile={profile ? JSON.parse(JSON.stringify(profile)) : null}
        isPage
      />
    </div>
  );
}
