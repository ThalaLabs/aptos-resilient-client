# Aptos Resilient Client

A resilient Aptos client with automatic failover and recovery capabilities. This client maintains multiple RPC endpoint connections and automatically switches between them when failures occur, ensuring high availability for your Aptos blockchain interactions.

## Features

- **Automatic Failover**: Switches to backup endpoints when the primary fails
- **Auto Recovery**: Automatically switches back to higher-priority endpoints when they recover
- **Configurable Thresholds**: Customize failure tolerance and health check intervals
- **Request Timeout**: Configurable timeout for all requests
- **Health Monitoring**: Periodic health checks for failed endpoints
- **Full Aptos SDK Compatibility**: Works as a drop-in replacement for the standard Aptos client
- **TypeScript Support**: Full type definitions included

## Installation

```bash
npm install @thalalabs/aptos-resilient-client @aptos-labs/ts-sdk
```

## Quick Start

```typescript
import { AptosResilientClient } from "@thalalabs/aptos-resilient-client";

// Create a resilient client with multiple endpoints
const resilientClient = new AptosResilientClient({
  endpoints: [
    "https://fullnode.mainnet.aptoslabs.com/v1", // Primary
    "https://aptos-mainnet.nodereal.io/v1",       // Backup 1
    "https://mainnet.aptoslabs.com/v1",           // Backup 2
  ],
  unhealthyThreshold: 3,      // Mark endpoint unhealthy after 3 failures
  healthCheckInterval: 30000, // Check every 30 seconds
  requestTimeout: 10000,      // 10 second timeout per request
});

// Get the Aptos client instance
const client = resilientClient.getClient();

// Use it just like the standard Aptos client
const ledgerInfo = await client.getLedgerInfo();
const accountInfo = await client.getAccountInfo({ accountAddress: "0x1" });

// Get statistics
const stats = resilientClient.getStats();
console.log("Active endpoint:", stats.activeEndpointUrl);
console.log("Total failovers:", stats.totalFailovers);

// Clean up when done
resilientClient.destroy();
```

## Configuration

### ResilientClientConfig

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `endpoints` | `string[]` | **required** | Array of RPC endpoint URLs in priority order (first = highest priority) |
| `unhealthyThreshold` | `number` | `3` | Number of consecutive failures before marking endpoint as unhealthy. Unhealthy endpoints are skipped in future requests. |
| `healthCheckInterval` | `number` | `30000` | Interval in milliseconds between health checks for unhealthy endpoints |
| `requestTimeout` | `number` | `10000` | Timeout in milliseconds for each request |
| `aptosConfig` | `Partial<AptosConfig>` | `{}` | Optional custom AptosConfig settings (network URL will be overridden by endpoints) |

## How It Works

### Failover Logic

**Within a Single Request:**
1. The client tries all healthy endpoints sequentially, starting with the highest priority
2. If endpoint A fails, it immediately tries endpoint B (no retries)
3. Each failure increments that endpoint's consecutive failure counter
4. The request succeeds as soon as any endpoint responds successfully

**Across Multiple Requests:**
1. After `unhealthyThreshold` consecutive failures, an endpoint is marked unhealthy
2. Unhealthy endpoints are skipped entirely in future requests (cost optimization)
3. The active endpoint becomes the first healthy endpoint in priority order

**Example with 3 endpoints (threshold = 3):**
- Request 1: Primary fails (1/3) → Backup succeeds ✓
- Request 2: Primary fails (2/3) → Backup succeeds ✓
- Request 3: Primary fails (3/3, marked unhealthy) → Backup succeeds ✓
- Request 4+: Skip primary entirely → Backup succeeds ✓ (saves time & money)

### Recovery Logic

1. A background health check runs every `healthCheckInterval` milliseconds
2. Unhealthy endpoints are tested with a lightweight request (`getLedgerInfo()`)
3. If an endpoint becomes healthy again and has higher priority than the current active endpoint, the client switches back to it
4. This ensures you always use the highest-priority available endpoint

### Error Handling

The client distinguishes between:
- **Network errors** (timeout, connection refused, etc.) → Triggers failover
- **Application errors** (invalid parameters, etc.) → Thrown immediately without failover

Network errors that trigger failover include:
- Timeouts
- Connection refused (ECONNREFUSED)
- DNS errors (ENOTFOUND)
- Connection reset (ECONNRESET)
- HTTP 502, 503, 504 errors

## API Reference

### AptosResilientClient

#### Constructor

```typescript
new AptosResilientClient(config: ResilientClientConfig)
```

#### Methods

##### `getClient(): Aptos`

Returns the proxy Aptos client instance that should be used for all operations.

```typescript
const client = resilientClient.getClient();
const ledgerInfo = await client.getLedgerInfo();
```

##### `getStats(): ClientStats`

Returns current statistics about the client.

```typescript
const stats = resilientClient.getStats();
console.log(stats.activeEndpointUrl); // Currently active endpoint
console.log(stats.totalFailovers);    // Total number of failovers
console.log(stats.totalRecoveries);   // Total number of recoveries
console.log(stats.endpoints);         // Health status of all endpoints
```

##### `checkHealth(): Promise<void>`

Manually trigger a health check for all unhealthy endpoints.

```typescript
await resilientClient.checkHealth();
```

##### `destroy(): void`

Stop the health check interval and clean up resources.

```typescript
resilientClient.destroy();
```

### ClientStats

```typescript
interface ClientStats {
  activeEndpointIndex: number;      // Index of currently active endpoint
  activeEndpointUrl: string;        // URL of currently active endpoint
  endpoints: EndpointState[];       // State of all endpoints
  totalFailovers: number;           // Total failovers that have occurred
  totalRecoveries: number;          // Total recoveries (switches back to higher priority)
}
```

### EndpointState

```typescript
interface EndpointState {
  url: string;                      // The RPC endpoint URL
  healthy: boolean;                 // Whether this endpoint is currently healthy
  consecutiveFailures: number;      // Number of consecutive failures
  lastFailureTime?: number;         // Timestamp of last failure
  lastSuccessTime?: number;         // Timestamp of last successful request
}
```

## Examples

### Basic Usage

```typescript
import { AptosResilientClient } from "@thalalabs/aptos-resilient-client";

const resilientClient = new AptosResilientClient({
  endpoints: [
    "https://fullnode.mainnet.aptoslabs.com/v1",
    "https://mainnet.aptoslabs.com/v1",
  ],
});

const client = resilientClient.getClient();

// Fetch ledger info
const ledgerInfo = await client.getLedgerInfo();
console.log("Chain ID:", ledgerInfo.chain_id);

// Get account info
const accountInfo = await client.getAccountInfo({
  accountAddress: "0x1"
});

resilientClient.destroy();
```

### Monitoring Health

```typescript
const resilientClient = new AptosResilientClient({
  endpoints: ["https://endpoint1.com", "https://endpoint2.com"],
  healthCheckInterval: 10000, // Check every 10 seconds
});

const client = resilientClient.getClient();

// Monitor stats periodically
setInterval(() => {
  const stats = resilientClient.getStats();
  console.log("Active:", stats.activeEndpointUrl);
  console.log("Failovers:", stats.totalFailovers);

  stats.endpoints.forEach(ep => {
    console.log(`${ep.url}: ${ep.healthy ? 'healthy' : 'unhealthy'} (${ep.consecutiveFailures} failures)`);
  });
}, 5000);
```

### Cost Optimization Use Case

```typescript
// Optimize for cost: use cheap primary, only use expensive backups when necessary
const resilientClient = new AptosResilientClient({
  endpoints: [
    "https://cheap-primary.example.com",    // Cheapest, use whenever possible
    "https://expensive-backup.example.com", // More expensive, use when primary fails
  ],
  unhealthyThreshold: 3,      // Allow 3 failures before giving up on primary
  healthCheckInterval: 30000, // Check primary every 30s to switch back ASAP
  requestTimeout: 10000,      // Don't wait too long on failed endpoints
});
```

### Custom Configuration

```typescript
const resilientClient = new AptosResilientClient({
  endpoints: [
    "https://primary.example.com",
    "https://backup1.example.com",
    "https://backup2.example.com",
  ],
  unhealthyThreshold: 2,       // More aggressive - mark unhealthy after 2 failures
  healthCheckInterval: 60000,  // Check every minute
  requestTimeout: 15000,       // 15 second timeout
  aptosConfig: {
    // Additional Aptos config options
    clientConfig: {
      headers: {
        "X-Custom-Header": "value"
      }
    }
  }
});
```

## Development

### Build

```bash
npm run build
```

### Run Example

```bash
npm run example
```

## Best Practices

1. **Endpoint Priority**: List endpoints in order of preference (fastest/most reliable first)
2. **Timeout Configuration**: Set `requestTimeout` based on your network conditions and requirements
3. **Health Check Interval**: Balance between quick recovery and avoiding unnecessary requests
4. **Cleanup**: Always call `destroy()` when you're done to clean up the health check interval
5. **Error Handling**: Wrap operations in try-catch blocks as you would with the standard Aptos client

## License

MIT
