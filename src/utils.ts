/**
 * Wraps a promise with a timeout
 * @param promise The promise to wrap
 * @param timeoutMs Timeout in milliseconds
 * @returns The promise result or throws TimeoutError
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timeoutHandle: NodeJS.Timeout;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error(`Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timeoutHandle!);
    return result;
  } catch (error) {
    clearTimeout(timeoutHandle!);
    throw error;
  }
}

/**
 * Checks if an error is a network-related error that should trigger failover
 * @param error The error to check
 * @returns true if the error should trigger failover
 */
export function isFailoverError(error: any): boolean {
  if (!error) return false;

  const errorMessage = error.message?.toLowerCase() || '';
  const errorString = String(error).toLowerCase();

  // Common network-related errors
  const networkErrors = [
    'timeout',
    'timed out',
    'econnrefused',
    'enotfound',
    'econnreset',
    'network',
    'fetch failed',
    'socket hang up',
    '503',
    '502',
    '504',
    'gateway',
  ];

  return networkErrors.some(
    (keyword) => errorMessage.includes(keyword) || errorString.includes(keyword)
  );
}

/**
 * Creates a delay promise
 * @param ms Milliseconds to delay
 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safely logs messages with timestamps
 * @param level Log level
 * @param message Message to log
 * @param data Optional data to include
 */
export function log(level: 'info' | 'warn' | 'error', message: string, data?: any): void {
  const timestamp = new Date().toISOString();
  const prefix = `[AptosResilientClient ${timestamp}] [${level.toUpperCase()}]`;

  if (data) {
    console[level](`${prefix} ${message}`, data);
  } else {
    console[level](`${prefix} ${message}`);
  }
}
