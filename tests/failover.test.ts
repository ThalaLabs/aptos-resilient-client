import { AptosResilientClient } from "../src/AptosResilientClient";
import { delay } from "../src/utils";

/**
 * Integration tests for failover behavior
 */

/**
 * Test 1: Network error failover
 * Verifies that when the primary endpoint fails with a network error,
 * the client automatically fails over to the secondary endpoint
 */
async function testNetworkFailover() {
  console.log("=== Test 1: Network Error Failover ===\n");

  const resilientClient = new AptosResilientClient({
    endpoints: [
      "https://invalid-endpoint-that-will-fail.example.com", // Will fail with network error
      "https://api.mainnet.aptoslabs.com/v1", // Should work
    ],
    unhealthyThreshold: 2,
    healthCheckInterval: 30000,
    requestTimeout: 5000,
  });

  const client = resilientClient.getClient();

  try {
    console.log("Making request to view function...");
    console.log("Expected: Primary fails, automatic failover to secondary\n");

    const result = await client.view({
      payload: {
        function: "0x1::fungible_asset::supply",
        typeArguments: ["0x1::fungible_asset::Metadata"],
        functionArguments: ["0xa"],
      },
    });

    const stats = resilientClient.getStats();

    console.log("✓ Success!");
    console.log(`  Active endpoint: ${stats.activeEndpointUrl}`);
    console.log(`  Total failovers: ${stats.totalFailovers}`);
    console.log(`  Result: ${JSON.stringify(result).substring(0, 100)}...\n`);

    resilientClient.destroy();

    if (stats.totalFailovers === 0) {
      throw new Error("Expected at least 1 failover, but got 0");
    }

    return true;
  } catch (error: any) {
    resilientClient.destroy();
    throw new Error(`Test failed: ${error.message}`);
  }
}

/**
 * Test 2: Rate limit failover
 * Demonstrates failover when hitting rate limits (429)
 * Note: This test may not always trigger rate limits depending on current usage
 */
async function testRateLimitFailover() {
  console.log("=== Test 2: Rate Limit Failover (Optional) ===\n");

  const resilientClient = new AptosResilientClient({
    endpoints: [
      "https://api.mainnet.aptoslabs.com/v1",  // Free tier - may hit rate limit
      "https://rpc.sentio.xyz/aptos/v1",       // Fallback
    ],
    unhealthyThreshold: 2,
    healthCheckInterval: 30000,
    requestTimeout: 5000,
  });

  const client = resilientClient.getClient();

  console.log("Making 20 rapid requests to potentially trigger rate limit...");
  console.log("(May not always trigger depending on current load)\n");

  let successCount = 0;
  let errorCount = 0;

  for (let i = 1; i <= 20; i++) {
    try {
      await client.getLedgerInfo();
      successCount++;

      if (i % 10 === 0) {
        const stats = resilientClient.getStats();
        console.log(`[${i}/20] Active: ${stats.activeEndpointUrl.split('/')[2]}, Failovers: ${stats.totalFailovers}`);
      }

      await delay(50); // Small delay
    } catch (error: any) {
      errorCount++;
      console.log(`[${i}/20] Error: ${error.message?.substring(0, 50)}...`);
      await delay(100);
    }
  }

  const finalStats = resilientClient.getStats();

  console.log(`\n✓ Completed!`);
  console.log(`  Successful requests: ${successCount}/20`);
  console.log(`  Failed requests: ${errorCount}/20`);
  console.log(`  Total failovers: ${finalStats.totalFailovers}`);
  console.log(`  Final endpoint: ${finalStats.activeEndpointUrl}\n`);

  resilientClient.destroy();

  if (finalStats.totalFailovers > 0) {
    console.log("  ✓ Rate limit failover occurred!\n");
  } else {
    console.log("  ℹ No failover (rate limit not triggered - this is normal)\n");
  }

  return true;
}

/**
 * Test 3: Move contract error should NOT trigger failover
 * Verifies that business logic errors from smart contracts don't cause failover
 */
async function testMoveErrorNoFailover() {
  console.log("=== Test 3: Move Contract Error (No Failover) ===\n");

  const resilientClient = new AptosResilientClient({
    endpoints: [
      "https://api.mainnet.aptoslabs.com/v1",
      "https://fullnode.mainnet.aptoslabs.com/v1",
    ],
    unhealthyThreshold: 3,
    healthCheckInterval: 30000,
    requestTimeout: 10000,
  });

  const client = resilientClient.getClient();

  try {
    console.log("Calling view function that will throw Move contract error...");
    console.log("Expected: Error thrown immediately, NO failover\n");

    // This will throw a Move contract error
    await client.view({
      payload: {
        function: "0x092e95ed77b5ac815d3fbc2227e76db238339e9ca43ace45031ec2589bea5b8c::tiered_oracle::get_price",
        functionArguments: ["0x0a259be733b6a759909f92815927fa213904df6540519568692caf0b068fe8e62"],
      },
    });

    resilientClient.destroy();
    throw new Error("Expected Move contract error, but request succeeded");

  } catch (error: any) {
    const stats = resilientClient.getStats();

    console.log("✓ Error thrown as expected");
    console.log(`  Error: ${error.message?.substring(0, 100)}...`);
    console.log(`  Total failovers: ${stats.totalFailovers}`);
    console.log(`  Endpoint failures: ${stats.endpoints.map(e => e.consecutiveFailures).join(', ')}\n`);

    resilientClient.destroy();

    if (stats.totalFailovers !== 0) {
      throw new Error(`Expected 0 failovers for Move error, but got ${stats.totalFailovers}`);
    }

    if (stats.endpoints.some(e => e.consecutiveFailures > 0)) {
      throw new Error("Move contract error incorrectly marked endpoint as failed");
    }

    return true;
  }
}

// Run all tests
if (require.main === module) {
  (async () => {
    console.log("=".repeat(60));
    console.log("Running Failover Integration Tests");
    console.log("=".repeat(60) + "\n");

    const tests = [
      { name: "Network Failover", fn: testNetworkFailover },
      { name: "Rate Limit Failover", fn: testRateLimitFailover },
      { name: "Move Error No Failover", fn: testMoveErrorNoFailover },
    ];

    let passed = 0;
    let failed = 0;

    for (const test of tests) {
      try {
        await test.fn();
        passed++;
        console.log(`✅ ${test.name} PASSED\n`);
      } catch (error: any) {
        failed++;
        console.error(`❌ ${test.name} FAILED: ${error.message}\n`);
      }
    }

    console.log("=".repeat(60));
    console.log(`Results: ${passed}/${tests.length} tests passed`);
    console.log("=".repeat(60));

    if (failed > 0) {
      process.exit(1);
    }
  })();
}
