import { isFailoverError } from "../src/utils";

/**
 * Unit tests for isFailoverError function
 * Run with: pnpm tsx tests/utils.test.ts
 */

// Helper to create error with properties
const createError = (message: string, props?: any) => {
  const error = new Error(message);
  return Object.assign(error, props);
};

// Run tests if executed directly
if (require.main === module) {
  console.log("=== Running isFailoverError Unit Tests ===\n");

  let passed = 0;
  let failed = 0;

  const testCases = [
    {
      name: "Move abort - Structured error with vm_error_code",
      error: createError(
        'Request to [Fullnode]: POST https://api.mainnet.aptoslabs.com/v1/view failed',
        {
          name: 'AptosApiError',
          status: 400,
          statusText: 'Bad Request',
          data: {
            message: 'Move abort in 0x92e95ed77b5ac815d3fbc2227e76db238339e9ca43ace45031ec2589bea5b8c::tiered_oracle: ERR_ORACLE_COIN_UNINITIALIZED(0x68):',
            error_code: 'invalid_input',
            vm_error_code: 4016
          }
        }
      ),
      shouldFailover: false,
    },
    {
      name: "Move abort - Structured error with invalid_input",
      error: createError(
        'Request failed',
        {
          status: 400,
          data: {
            error_code: 'invalid_input',
            message: 'Invalid input'
          }
        }
      ),
      shouldFailover: false,
    },
    {
      name: "HTTP 503 - Structured error",
      error: createError(
        'Service unavailable',
        {
          status: 503,
          statusText: 'Service Unavailable'
        }
      ),
      shouldFailover: true,
    },
    {
      name: "HTTP 502 - Structured error",
      error: createError(
        'Bad gateway',
        {
          status: 502,
          statusText: 'Bad Gateway'
        }
      ),
      shouldFailover: true,
    },
    {
      name: "HTTP 404 - Should NOT failover (client error)",
      error: createError(
        'Not found',
        {
          status: 404,
          statusText: 'Not Found'
        }
      ),
      shouldFailover: false,
    },
    {
      name: "HTTP 429 - Rate limited (structured)",
      error: createError(
        'Too many requests',
        {
          status: 429,
          statusText: 'Too Many Requests'
        }
      ),
      shouldFailover: true,
    },
    {
      name: "HTTP 408 - Request timeout (structured)",
      error: createError(
        'Request timeout',
        {
          status: 408,
          statusText: 'Request Timeout'
        }
      ),
      shouldFailover: true,
    },
    {
      name: "Rate limit string message",
      error: new Error("API rate limit exceeded. Please try again later."),
      shouldFailover: true,
    },
    {
      name: "Quota exceeded string message",
      error: new Error("Quota exceeded for this API key"),
      shouldFailover: true,
    },
    {
      name: "Throttling message",
      error: new Error("Request throttled due to high traffic"),
      shouldFailover: true,
    },
    {
      name: "Timeout error (no status)",
      error: new Error("Request timed out after 10000ms"),
      shouldFailover: true,
    },
    {
      name: "Connection refused",
      error: new Error("fetch failed: ECONNREFUSED"),
      shouldFailover: true,
    },
    {
      name: "Network error",
      error: new Error("Network request failed"),
      shouldFailover: true,
    },
    {
      name: "Socket hang up",
      error: new Error("socket hang up"),
      shouldFailover: true,
    },
    {
      name: "Validation error (not network)",
      error: new Error("Invalid argument: address must be valid"),
      shouldFailover: false,
    },
  ];

  for (const testCase of testCases) {
    const result = isFailoverError(testCase.error);
    const isCorrect = result === testCase.shouldFailover;

    if (isCorrect) {
      console.log(`✓ PASS: ${testCase.name}`);
      passed++;
    } else {
      console.log(`✗ FAIL: ${testCase.name}`);
      console.log(`  Expected: ${testCase.shouldFailover}, Got: ${result}`);
      console.log(`  Error: ${testCase.error.message}\n`);
      failed++;
    }
  }

  console.log("\n" + "=".repeat(60));
  console.log(`Results: ${passed} passed, ${failed} failed out of ${testCases.length} tests`);

  if (failed > 0) {
    console.log("\n❌ Some tests failed!");
    process.exit(1);
  } else {
    console.log("\n✅ All tests passed!");
  }
}
