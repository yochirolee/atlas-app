import type { ImperativeRouter } from 'expo-router';

export function goBackOr(router: ImperativeRouter, fallbackHref: string): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallbackHref as Parameters<ImperativeRouter['replace']>[0]);
}

export function resolveReturnToParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
