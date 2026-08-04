import type { Router } from 'expo-router';

export function goBackOr(router: Router, fallbackHref: string): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallbackHref as Parameters<Router['replace']>[0]);
}

export function resolveReturnToParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
