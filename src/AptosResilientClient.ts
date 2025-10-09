import { Aptos, AptosConfig } from "@aptos-labs/ts-sdk";
import { ResilientClientConfig, EndpointState, ClientStats } from "./types";
import { withTimeout, isFailoverError, log } from "./utils";

/**
 * A resilient Aptos client that automatically fails over between multiple RPC endpoints
 * and recovers when higher-priority endpoints become available again.
 */
export class AptosResilientClient {
  private clients: Aptos[] = [];
  private endpointStates: EndpointState[] = [];
  private activeClientIndex: number = 0;
  private config: Required<ResilientClientConfig>;
  private healthCheckTimer?: NodeJS.Timeout;
  private totalFailovers: number = 0;
  private totalRecoveries: number = 0;
  private proxy: Aptos;

  constructor(config: ResilientClientConfig) {
    if (!config.endpoints || config.endpoints.length === 0) {
      throw new Error("At least one endpoint must be provided");
    }

    // Set default values
    this.config = {
      endpoints: config.endpoints,
      unhealthyThreshold: config.unhealthyThreshold ?? 3,
      healthCheckInterval: config.healthCheckInterval ?? 30000,
      requestTimeout: config.requestTimeout ?? 10000,
      aptosConfig: config.aptosConfig ?? {},
    };

    // Initialize clients and state for each endpoint
    this.initializeClients();

    // Start health check interval
    this.startHealthCheck();

    // Create proxy to intercept all method calls
    this.proxy = this.createProxy();
  }

  /**
   * Extract the fullnode URL from an endpoint (string or AptosConfig)
   */
  private getEndpointUrl(endpoint: string | AptosConfig): string {
    if (typeof endpoint === 'string') {
      return endpoint;
    }
    // AptosConfig object - extract the fullnode URL
    return endpoint.fullnode || '';
  }

  /**
   * Initialize Aptos client instances for each endpoint
   */
  private initializeClients(): void {
    this.clients = this.config.endpoints.map((endpoint) => {
      if (typeof endpoint === 'string') {
        // String endpoint: merge with base aptosConfig
        const aptosConfig = new AptosConfig({
          ...this.config.aptosConfig,
          fullnode: endpoint,
        });
        return new Aptos(aptosConfig);
      } else {
        // AptosConfig object: use directly
        return new Aptos(endpoint);
      }
    });

    this.endpointStates = this.config.endpoints.map((endpoint) => ({
      url: this.getEndpointUrl(endpoint),
      healthy: true,
      consecutiveFailures: 0,
      lastSuccessTime: Date.now(),
    }));

    log('info', `Initialized ${this.clients.length} clients`, {
      endpoints: this.endpointStates.map(s => s.url),
    });
  }

  /**
   * Create a proxy that intercepts all method calls to the Aptos client
   */
  private createProxy(): Aptos {
    const handler: ProxyHandler<Aptos> = {
      get: (_target, prop, _receiver) => {
        const originalValue = this.clients[this.activeClientIndex][prop as keyof Aptos];

        // If it's a function, wrap it with resilience logic
        if (typeof originalValue === 'function') {
          return (...args: any[]) => {
            return this.executeWithFailover(prop as string, args);
          };
        }

        // For non-function properties, just return the value
        return originalValue;
      },
    };

    return new Proxy(this.clients[this.activeClientIndex], handler);
  }

  /**
   * Execute a method with automatic failover
   */
  private async executeWithFailover(methodName: string, args: any[]): Promise<any> {
    const startIndex = this.activeClientIndex;
    let lastError: Error | undefined;

    // Try each client in order, starting with the active one
    for (let attempt = 0; attempt < this.clients.length; attempt++) {
      const clientIndex = (startIndex + attempt) % this.clients.length;
      const state = this.endpointStates[clientIndex];

      // Skip unhealthy clients (unless it's the last option)
      if (!state.healthy && attempt < this.clients.length - 1) {
        continue;
      }

      try {
        const client = this.clients[clientIndex];
        const method = client[methodName as keyof Aptos] as any;

        if (typeof method !== 'function') {
          throw new Error(`Method ${methodName} is not a function`);
        }

        // Execute with timeout
        const result = await withTimeout(
          method.apply(client, args),
          this.config.requestTimeout
        );

        // Success! Update active client if we're using a different one
        if (clientIndex !== this.activeClientIndex) {
          log('info', `Successfully switched to ${state.url}`);
          this.switchToClient(clientIndex);
          this.totalFailovers++;
        }

        this.handleSuccess(clientIndex);

        return result;
      } catch (error) {
        lastError = error as Error;

        // Only handle failover for network errors
        if (isFailoverError(error)) {
          this.handleFailure(clientIndex);

          // Log the failure and attempt to continue
          if (attempt < this.clients.length - 1) {
            log('warn', `${state.url} failed, trying next endpoint...`, {
              error: (error as Error).message,
            });
          } else {
            log('error', `${state.url} failed (last endpoint)`, {
              error: (error as Error).message,
            });
          }

          // Continue to next client
          continue;
        } else {
          // For non-network errors, just throw immediately
          throw error;
        }
      }
    }

    // All clients failed
    throw new Error(
      `All endpoints failed. Last error: ${lastError?.message || 'Unknown error'}`
    );
  }

  /**
   * Handle successful request
   */
  private handleSuccess(clientIndex: number): void {
    const state = this.endpointStates[clientIndex];
    const wasUnhealthy = !state.healthy;

    state.healthy = true;
    state.consecutiveFailures = 0;
    state.lastSuccessTime = Date.now();

    // If this client was unhealthy and is now healthy, and it has higher priority
    // than the current active client, switch back to it
    if (wasUnhealthy && clientIndex < this.activeClientIndex) {
      log('info', `Endpoint ${state.url} recovered, switching back from ${this.endpointStates[this.activeClientIndex].url}`);
      this.switchToClient(clientIndex);
      this.totalRecoveries++;
    }
  }

  /**
   * Handle failed request
   */
  private handleFailure(clientIndex: number): void {
    const state = this.endpointStates[clientIndex];
    state.consecutiveFailures++;
    state.lastFailureTime = Date.now();

    if (state.consecutiveFailures >= this.config.unhealthyThreshold) {
      if (state.healthy) {
        log('error', `Endpoint ${state.url} marked as unhealthy after ${state.consecutiveFailures} failures`);
      }
      state.healthy = false;
    }
  }

  /**
   * Switch to a different client
   */
  private switchToClient(clientIndex: number): void {
    this.activeClientIndex = clientIndex;
  }

  /**
   * Start periodic health checks for failed endpoints
   */
  private startHealthCheck(): void {
    this.healthCheckTimer = setInterval(async () => {
      await this.performHealthCheck();
    }, this.config.healthCheckInterval);

    // Don't prevent process from exiting
    if (this.healthCheckTimer.unref) {
      this.healthCheckTimer.unref();
    }
  }

  /**
   * Perform health check on all unhealthy endpoints
   */
  private async performHealthCheck(): Promise<void> {
    for (let i = 0; i < this.clients.length; i++) {
      const state = this.endpointStates[i];

      // Only check unhealthy endpoints
      if (!state.healthy) {
        try {
          // Use a lightweight request to check if the endpoint is back
          const client = this.clients[i];
          await withTimeout(
            client.getLedgerInfo(),
            this.config.requestTimeout
          );

          // Success! Mark as healthy
          log('info', `Health check passed for ${state.url}`);
          this.handleSuccess(i);
        } catch (error) {
          // Still unhealthy, ignore
          log('warn', `Health check failed for ${state.url}`, {
            error: (error as Error).message,
          });
        }
      }
    }
  }

  /**
   * Get the proxy instance that should be used for all Aptos operations
   */
  public getClient(): Aptos {
    return this.proxy;
  }

  /**
   * Get current statistics about the client
   */
  public getStats(): ClientStats {
    return {
      activeEndpointIndex: this.activeClientIndex,
      activeEndpointUrl: this.endpointStates[this.activeClientIndex].url,
      endpoints: this.endpointStates.map((state) => ({ ...state })),
      totalFailovers: this.totalFailovers,
      totalRecoveries: this.totalRecoveries,
    };
  }

  /**
   * Manually trigger a health check
   */
  public async checkHealth(): Promise<void> {
    await this.performHealthCheck();
  }

  /**
   * Stop the health check interval and cleanup
   */
  public destroy(): void {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = undefined;
    }
    log('info', 'Client destroyed');
  }
}
