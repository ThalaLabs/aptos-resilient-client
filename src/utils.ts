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

  // === Step 1: Check structured error properties (most reliable) ===

  // Check for Move VM errors (business logic errors, should NOT trigger failover)
  // These have vm_error_code or specific error_codes in the data property
  if (error.data?.vm_error_code !== undefined) {
    // This is a Move contract abort/error - do not failover
    return false;
  }

  if (error.data?.error_code === 'invalid_input' || error.data?.error_code === 'vm_error') {
    // This is a contract validation error - do not failover
    return false;
  }

  // Check HTTP status codes
  if (typeof error.status === 'number') {
    // 5xx errors (server errors) should trigger failover
    if (error.status >= 500 && error.status < 600) {
      return true;
    }

    // Special 4xx errors that SHOULD trigger failover
    // These indicate temporary issues that another endpoint might not have
    if (error.status === 429 || error.status === 408 || error.status === 499) {
      // 429 = Too Many Requests (rate limited)
      // 408 = Request Timeout
      // 499 = Client Closed Request
      return true;
    }

    // Other 4xx errors (client errors like 400, 404) should NOT trigger failover
    // These indicate invalid requests, not network issues
    if (error.status >= 400 && error.status < 500) {
      return false;
    }
  }

  // === Step 2: Fall back to string matching for network errors ===

  const errorMessage = error.message?.toLowerCase() || '';
  const errorString = String(error).toLowerCase();

  // Common network-related error keywords
  const networkErrorKeywords = [
    'timeout',
    'timed out',
    'econnrefused',
    'enotfound',
    'econnreset',
    'network',
    'fetch failed',
    'socket hang up',
    'connection refused',
    'connection reset',
    'getaddrinfo',
    // Rate limit related keywords
    'rate limit',
    'rate limited',
    'too many requests',
    'quota exceeded',
    'quota limit',
    'throttled',
    'throttling',
  ];

  return networkErrorKeywords.some(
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
