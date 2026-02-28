export interface FatalContext {
  scope: string;
  error: unknown;
}

export type FatalHandler = (context: FatalContext) => void;

export function withFailSafe(scope: string, handler: FatalHandler, work: () => void): void {
  try {
    work();
  } catch (error) {
    handler({ scope, error });
  }
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown runtime error';
}
