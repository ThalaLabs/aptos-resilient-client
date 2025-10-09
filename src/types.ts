import { AptosConfig } from "@aptos-labs/ts-sdk";

/**
 * Configuration for the resilient client
 */
export interface ResilientClientConfig {
  /**
   * Array of RPC endpoints in priority order (highest priority first)
   *
   * Supports two formats:
   * 1. Simple URL string: Uses the base `aptosConfig` settings
   *    Example: "https://api.mainnet.aptoslabs.com/v1"
   *
   * 2. Full AptosConfig object: Complete control per endpoint
   *    Example: new AptosConfig({
   *      fullnode: "https://rpc.provider.com",
   *      network: Network.MAINNET,
   *      clientConfig: { API_KEY: "your-key" }
   *    })
   *
   * You can mix both formats in the same array.
   */
  endpoints: Array<string | AptosConfig>;

  /**
   * Number of consecutive failures before marking an endpoint as unhealthy
   *
   * Behavior:
   * - Within a single request, all healthy endpoints are tried sequentially
   * - After N consecutive failures, the endpoint is marked unhealthy
   * - Unhealthy endpoints are skipped in future requests (cost optimization)
   * - Health checks automatically recover unhealthy endpoints
   *
   * @default 3
   */
  unhealthyThreshold?: number;

  /**
   * Interval in milliseconds between health checks for unhealthy endpoints
   * @default 30000 (30 seconds)
   */
  healthCheckInterval?: number;

  /**
   * Timeout in milliseconds for each request
   * @default 10000 (10 seconds)
   */
  requestTimeout?: number;

  /**
   * Optional default AptosConfig settings for string endpoints
   *
   * These settings are merged when an endpoint is provided as a string.
   * Ignored for endpoints provided as AptosConfig objects.
   *
   * Note: Do not include `fullnode` - it will be set from the endpoint URL
   */
  aptosConfig?: Partial<Omit<AptosConfig, 'fullnode'>>;
}

/**
 * Internal state for tracking endpoint health
 */
export interface EndpointState {
  /** The RPC endpoint URL */
  url: string;

  /** Whether this endpoint is currently healthy */
  healthy: boolean;

  /** Number of consecutive failures */
  consecutiveFailures: number;

  /** Timestamp of last failure */
  lastFailureTime?: number;

  /** Timestamp of last successful request */
  lastSuccessTime?: number;
}

/**
 * Statistics about the resilient client
 */
export interface ClientStats {
  /** Currently active endpoint index */
  activeEndpointIndex: number;

  /** Currently active endpoint URL */
  activeEndpointUrl: string;

  /** State of all endpoints */
  endpoints: EndpointState[];

  /** Total number of failovers that have occurred */
  totalFailovers: number;

  /** Total number of recoveries (switches back to higher priority) */
  totalRecoveries: number;
}
