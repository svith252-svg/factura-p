import { Redirect } from 'expo-router';
import React from 'react';

import { useAuthStore } from '@/store/useAuthStore';

export default function IndexRoute() {
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);

  if (!isHydrated) return null;
  if (!isAuthenticated) return <Redirect href="/(auth)/login" />;
  if (user?.platformRole === 'PlatformAdmin' && (user?.companies?.length ?? 0) === 0) {
    return <Redirect href={'/(console)/admin/empresas' as never} />;
  }
  if ((user?.companies?.length ?? 0) > 1) return <Redirect href={'/(auth)/empresas' as never} />;
  const slug = user?.companies?.[0]?.slug;
  return slug ? (
    <Redirect href={`/(console)/e/${encodeURIComponent(slug)}/inicio` as never} />
  ) : (
    <Redirect href="/(tabs)" />
  );
}
