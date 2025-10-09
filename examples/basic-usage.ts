import { AptosResilientClient } from "../src/AptosResilientClient";
import { AptosConfig, Network } from "@aptos-labs/ts-sdk";

/**
 * Example: Using AptosConfig objects with API keys (e.g., Geomo provider)
 */
async function apiKeyExample() {
  console.log("=== API Key Example ===\n");

  // Example: Configure client with API keys for different providers
  const resilientClient = new AptosResilientClient({
    endpoints: [
      // Primary: Geomo RPC with API key
      new AptosConfig({
        fullnode: "https://aptos-mainnet.geomo.xyz/v1",
        network: Network.MAINNET,
        clientConfig: {
          API_KEY: process.env.GEOMO_API_KEY || "your-geomo-api-key",
        },
      }),
      // Backup: Another provider with different API key
      new AptosConfig({
        fullnode: "https://rpc.sentio.xyz/aptos/v1",
        network: Network.MAINNET,
        clientConfig: {
          API_KEY: process.env.SENTIO_API_KEY || "your-sentio-api-key",
        },
      }),
      // Fallback: Free public endpoint (no API key needed)
      "https://api.mainnet.aptoslabs.com/v1",
    ],
    unhealthyThreshold: 2,
    healthCheckInterval: 30000,
    requestTimeout: 10000,
  });

  const client = resilientClient.getClient();

  try {
    console.log("Fetching ledger info with API key authentication...");
    const ledgerInfo = await client.getLedgerInfo();
    console.log("Success! Ledger info:", {
      chainId: ledgerInfo.chain_id,
      epoch: ledgerInfo.epoch,
      blockHeight: ledgerInfo.block_height,
    });

    const stats = resilientClient.getStats();
    console.log("\nActive endpoint:", stats.activeEndpointUrl);
    console.log("Total failovers:", stats.totalFailovers);
  } catch (error) {
    console.error("Error:", error);
  } finally {
    resilientClient.destroy();
  }
}

/**
 * Example usage of AptosResilientClient
 */
async function main() {
  // Create a resilient client with multiple endpoints
  const resilientClient = new AptosResilientClient({
    endpoints: [
      "https://rpc.sentio.xyz/aptos/v1", // Primary
      "https://api.mainnet.aptoslabs.com/v1", // Backup 1
    ],
    unhealthyThreshold: 3, // Mark unhealthy after 3 consecutive failures
    healthCheckInterval: 30000, // Check every 30 seconds
    requestTimeout: 10000, // 10 second timeout per request
  });

  // Get the Aptos client instance
  const client = resilientClient.getClient();

  try {
    console.log("Fetching ledger info...");
    const ledgerInfo = await client.getLedgerInfo();
    console.log("Ledger info:", {
      chainId: ledgerInfo.chain_id,
      epoch: ledgerInfo.epoch,
      ledgerVersion: ledgerInfo.ledger_version,
      blockHeight: ledgerInfo.block_height,
    });

    // Get current stats
    const stats = resilientClient.getStats();
    console.log("\nClient stats:", {
      activeEndpoint: stats.activeEndpointUrl,
      totalFailovers: stats.totalFailovers,
      totalRecoveries: stats.totalRecoveries,
      endpointHealth: stats.endpoints.map(e => ({
        url: e.url,
        healthy: e.healthy,
        failures: e.consecutiveFailures,
      })),
    });

    // Example: Get account info
    // Uncomment and replace with a real address to test
    /*
    const accountAddress = "0x1";
    const accountInfo = await client.getAccountInfo({ accountAddress });
    console.log("\nAccount info:", accountInfo);
    */

    // Example: Get account resources
    /*
    const resources = await client.getAccountResources({ accountAddress });
    console.log("\nAccount resources count:", resources.length);
    */

  } catch (error) {
    console.error("Error:", error);
  } finally {
    // Clean up
    resilientClient.destroy();
  }
}

// Example: Simulating endpoint failures
async function failoverDemo() {
  console.log("=== Failover Demo ===\n");

  const resilientClient = new AptosResilientClient({
    endpoints: [
      "https://invalid-endpoint-1.example.com", // This will fail
      "https://invalid-endpoint-2.example.com", // This will also fail
      "https://fullnode.mainnet.aptoslabs.com/v1", // This should work
    ],
    unhealthyThreshold: 2, // Mark unhealthy after 2 consecutive failures
    healthCheckInterval: 10000, // Check every 10 seconds
    requestTimeout: 5000, // 5 second timeout
  });

  const client = resilientClient.getClient();

  try {
    console.log("Attempting to fetch ledger info (will failover to working endpoint)...");
    const ledgerInfo = await client.getLedgerInfo();
    console.log("Success! Got ledger info from:", resilientClient.getStats().activeEndpointUrl);
    console.log("Chain ID:", ledgerInfo.chain_id);

    const stats = resilientClient.getStats();
    console.log("\nFailover stats:", {
      activeEndpoint: stats.activeEndpointUrl,
      totalFailovers: stats.totalFailovers,
      endpoints: stats.endpoints.map(e => ({
        url: e.url,
        healthy: e.healthy,
        failures: e.consecutiveFailures,
      })),
    });

  } catch (error) {
    console.error("All endpoints failed:", error);
  } finally {
    resilientClient.destroy();
  }
}

// Run the examples
if (require.main === module) {
  console.log("Running API key example...\n");
  apiKeyExample()
    .then(() => {
      console.log("\n" + "=".repeat(50) + "\n");
      console.log("Running basic example...\n");
      return main();
    })
    .then(() => {
      console.log("\n" + "=".repeat(50) + "\n");
      return failoverDemo();
    })
    .then(() => {
      console.log("\nDone!");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Fatal error:", error);
      process.exit(1);
    });
}
