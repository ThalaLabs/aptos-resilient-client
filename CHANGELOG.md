# @thalalabs/aptos-resilient-client

## 0.1.4

### Patch Changes

- fix failover bug

## 0.1.3

### Patch Changes

- fix endpoints in example

## 0.1.2

### Patch Changes

- fix endpoint urls in docs

## 0.1.1

### Patch Changes

- e89de48: Update README documentation to correctly reflect that endpoints parameter only accepts AptosConfig[] objects. Fixed all examples to use AptosConfig instead of string URLs, and removed incorrect aptosConfig configuration option from documentation.

## 0.1.0

### Minor Changes

- Initial release of aptos-resilient-client
- Automatic failover between multiple RPC endpoints
- Priority-based endpoint selection for cost optimization
- Configurable unhealthy threshold for marking failed endpoints
- Automatic health checks and recovery to higher-priority endpoints
- Request timeout handling
- Full TypeScript support
