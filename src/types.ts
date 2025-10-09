import { AptosConfig } from "@aptos-labs/ts-sdk";

/**
 * Configuration for the resilient client
 */
export interface ResilientClientConfig {
  /**
   * Array of AptosConfig objects in priority order (highest priority first)
   *
   * Each endpoint is an AptosConfig object that defines:
   * - fullnode: The RPC endpoint URL
   * - network: The network type (optional)
   * - clientConfig: Custom client configuration like API keys (optional)
   *
   * Example: new AptosConfig({
   *   fullnode: "https://rpc.provider.com",
   *   network: Network.MAINNET,
   *   clientConfig: { API_KEY: "your-key" }
   * })
   */
  endpoints: AptosConfig[];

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
