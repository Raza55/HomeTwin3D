import { CommandError } from './haWebSocket.ts';

/**
 * Sentence to show for a failed command. Connection errors carry technical English
 * messages and are translated by their reason; other errors come from the app itself
 * with a readable text and keep it.
 */
export function commandErrorText(error: unknown, t: (key: string, params?: Record<string, string | number>) => string): string {
  console.warn('[Command]', error);
  if (error instanceof CommandError) {
    if (error.reason === 'offline') return t('command.interrupted');
    if (error.reason === 'timeout') return t('command.timeout');
    if (error.reason === 'rejected') return t('command.rejected', { message: error.message });
    return t('command.failed');
  }
  return error instanceof Error && error.message ? error.message : t('command.failed');
}
