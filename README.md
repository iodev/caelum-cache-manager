# Caelum Cache Manager

**MCP/ACP server for managing LLM response caches with Web UI**

![Status: ✅ Production Ready](https://img.shields.io/badge/Status-✅_Production_Ready-success)
![Protocols: MCP + ACP + Web](https://img.shields.io/badge/Protocols-MCP+ACP+Web-blue)
![Port: 5003](https://img.shields.io/badge/Port-5003-blue)

## Overview

A universal cache management server that provides **three interfaces** for managing vectorized LLM response caches:

1. **MCP (Model Context Protocol)** - For Claude Code/Desktop
2. **ACP (Agent Client Protocol)** - For ACP-compatible clients
3. **Web UI** - For human users via browser

Works with any Qdrant-based LLM cache system. Manages cache configuration, monitors statistics, tests lookups, and clears old entries.

## Features

### 🔧 **9 Cache Management Tools**

| Tool | Description |
|------|-------------|
| `get_cache_config` | Get current configuration |
| `update_cache_config` | Update similarity threshold, max age, or enable/disable |
| `get_cache_stats` | Get hits, misses, hit rate, cost saved |
| `get_cache_size` | Get number of cached responses |
| `test_cache_lookup` | Test if query would hit cache |
| `clear_old_entries` | Clear expired cache entries |
| `list_cached_queries` | List recent cached queries |
| `search_cache` | Search for similar cached query |
| `store_response` | Store LLM response in cache |

### 🎨 **Beautiful Web UI**

- Configuration panel with live controls
- Real-time statistics dashboard
- Cache testing interface
- Management controls
- Auto-refresh every 10 seconds

### 🔌 **Triple Protocol Support**

- **MCP**: stdio transport for Claude clients
- **ACP**: stdio transport for ACP clients
- **Web**: HTTP REST API + browser UI

## Quick Start

### Installation

```bash
npm install
npm run build
```

### Usage

#### **1. Web UI Mode** (Default)

Start web server with UI:

```bash
npm start
# Or
npm run start:all
```

Open: **http://localhost:5003**

#### **2. MCP Mode** (Claude Code/Desktop)

Add to your MCP client configuration:

```json
{
  "mcpServers": {
    "cache-manager": {
      "command": "node",
      "args": [
        "/path/to/caelum-cache-manager/dist/index.js",
        "--protocol",
        "mcp"
      ]
    }
  }
}
```

Or for Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "cache-manager": {
      "command": "caelum-cache-manager",
      "args": ["--protocol", "mcp"]
    }
  }
}
```

#### **3. ACP Mode**

Add to your ACP client configuration:

```json
{
  "acpServers": {
    "cache-manager": {
      "command": "node",
      "args": [
        "/path/to/caelum-cache-manager/dist/index.js",
        "--protocol",
        "acp"
      ]
    }
  }
}
```

## Command Line Options

```bash
caelum-cache-manager [options]

Options:
  --protocol, -p <protocol>   Protocol: mcp, acp, web, all (default: all)
  --port <port>               Port for web server (default: 5003)
  --host <host>               Host for web server (default: 0.0.0.0)
  --qdrant-url <url>          Qdrant URL (default: http://10.32.3.27:6333)
  --qdrant-collection <name>  Collection (default: llm_response_cache)
  --help, -h                  Show help

Examples:
  caelum-cache-manager                           # All protocols
  caelum-cache-manager --protocol mcp            # MCP only (stdio)
  caelum-cache-manager --protocol acp            # ACP only (stdio)
  caelum-cache-manager --protocol web            # Web UI only
  caelum-cache-manager --port 8080               # Custom port
  caelum-cache-manager --qdrant-url http://localhost:6333  # Custom Qdrant
```

## Tool Usage Examples

### Via MCP/ACP

```typescript
// Get cache configuration
await client.callTool('get_cache_config', {});

// Update configuration
await client.callTool('update_cache_config', {
  similarityThreshold: 0.90,
  maxCacheAge: 604800,  // 7 days
  enabled: true
});

// Get statistics
await client.callTool('get_cache_stats', {});

// Test cache lookup (requires embedding)
await client.callTool('test_cache_lookup', {
  query: "Analyze Q4 2024 revenue trends",
  embedding: [0.1, 0.2, ...] // 768D vector
});

// Clear old entries
await client.callTool('clear_old_entries', {
  maxAgeSeconds: 2592000  // 30 days
});

// List cached queries
await client.callTool('list_cached_queries', {
  limit: 20
});
```

### Via REST API

```bash
# Get configuration
curl http://localhost:5003/api/cache/config

# Update configuration
curl -X PUT http://localhost:5003/api/cache/config \
  -H "Content-Type: application/json" \
  -d '{"similarityThreshold": 0.90, "enabled": true}'

# Get statistics
curl http://localhost:5003/api/cache/stats

# Get cache size
curl http://localhost:5003/api/cache/size

# Clear old entries
curl -X DELETE "http://localhost:5003/api/cache/clear?maxAgeSeconds=2592000"

# List cached queries
curl http://localhost:5003/api/cache/queries?limit=20

# Test cache lookup
curl -X POST http://localhost:5003/api/cache/test \
  -H "Content-Type: application/json" \
  -d '{"query": "Analyze Q4 2024 revenue", "embedding": [...]}'

# Search cache
curl -X POST http://localhost:5003/api/cache/search \
  -H "Content-Type: application/json" \
  -d '{"query": "...", "embedding": [...]}'

# Store response
curl -X POST http://localhost:5003/api/cache/store \
  -H "Content-Type: application/json" \
  -d '{
    "query": "...",
    "embedding": [...],
    "response": {...},
    "metadata": {
      "llmProvider": "anthropic",
      "llmModel": "claude-sonnet-4.5"
    }
  }'
```

## Architecture

```
┌──────────────────────────────────────────────────────┐
│         Caelum Cache Manager Server                   │
│                                                        │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐│
│  │  MCP Server  │  │  ACP Server  │  │  Web Server ││
│  │   (stdio)    │  │   (stdio)    │  │   (HTTP)    ││
│  └──────┬───────┘  └──────┬───────┘  └──────┬──────┘│
│         │                  │                  │       │
│         └──────────┬───────┴──────────────────┘       │
│                    │                                   │
│            ┌───────▼────────┐                         │
│            │  Tool Handlers  │                         │
│            │  (9 tools)      │                         │
│            └───────┬────────┘                         │
│                    │                                   │
│            ┌───────▼────────┐                         │
│            │  Cache Client   │                         │
│            │  (Qdrant ops)   │                         │
│            └───────┬────────┘                         │
└────────────────────┼──────────────────────────────────┘
                     │
             ┌───────▼────────┐
             │  Qdrant Vector  │
             │    Database     │
             │  (10.32.3.27:   │
             │      6333)      │
             └─────────────────┘
```

## Configuration

### Environment Variables

```bash
# Qdrant connection
QDRANT_URL=http://10.32.3.27:6333

# Web server
CACHE_UI_PORT=5003
CACHE_UI_HOST=0.0.0.0

# Logging
LOG_LEVEL=info
```

### Cache Configuration

The cache can be configured via any interface (MCP/ACP/Web):

- **Similarity Threshold**: 0.5-0.99 (default: 0.85)
  - Lower = more cache hits, less accuracy
  - Higher = fewer hits, more accuracy

- **Max Cache Age**: Seconds (default: 2592000 = 30 days)
  - How long cached responses remain valid

- **Enabled**: Boolean (default: true)
  - Enable/disable caching entirely

## Development

### Build

```bash
npm run build
```

### Development Mode

```bash
npm run dev
```

### Testing

```bash
npm test
```

### Linting

```bash
npm run lint
npm run typecheck
```

## File Structure

```
caelum-cache-manager/
├── src/
│   ├── index.ts                 # Main server (MCP + ACP + Web)
│   ├── web-server.ts            # HTTP REST API server
│   ├── types.ts                 # TypeScript types
│   ├── tools/
│   │   └── index.ts             # Tool definitions
│   └── cache/
│       └── cache-client.ts      # Qdrant client wrapper
├── public/
│   └── index.html               # Web UI
├── dist/                        # Compiled JavaScript
├── package.json
├── tsconfig.json
└── README.md
```

## REST API Reference

### Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/api/cache/config` | Get configuration |
| PUT | `/api/cache/config` | Update configuration |
| GET | `/api/cache/stats` | Get statistics |
| GET | `/api/cache/size` | Get cache size |
| DELETE | `/api/cache/clear` | Clear old entries |
| POST | `/api/cache/test` | Test cache lookup |
| GET | `/api/cache/queries` | List cached queries |
| POST | `/api/cache/search` | Search cache |
| POST | `/api/cache/store` | Store response |

See Web UI documentation for detailed request/response schemas.

## Security

### Development

- ✅ CORS enabled
- ✅ Input validation (Zod schemas)
- ❌ No authentication (add for production)
- ❌ HTTP only (use HTTPS in production)

### Production Recommendations

1. **Add Authentication**:
   ```typescript
   app.use('/api', requireAuth);
   ```

2. **Enable HTTPS**:
   - Use reverse proxy (nginx, Apache)
   - Or configure Express with TLS certificates

3. **Add Rate Limiting**:
   ```typescript
   import rateLimit from 'express-rate-limit';
   app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));
   ```

4. **Restrict CORS**:
   ```typescript
   app.use(cors({ origin: 'https://yourdomain.com' }));
   ```

5. **Network Isolation**:
   ```bash
   CACHE_UI_HOST=127.0.0.1 npm start
   ```

## Troubleshooting

### Port Already in Use

```bash
npm start -- --port 8080
```

### Cannot Connect to Qdrant

Check Qdrant is running:
```bash
curl http://10.32.3.27:6333/collections
```

### MCP/ACP Not Working

1. Check stdio transport is configured correctly
2. Verify command path in client config
3. Check logs for errors

### Web UI Not Accessible

1. Check server is binding to `0.0.0.0` (not `localhost`)
2. Verify firewall allows port 5003
3. Test with `curl http://10.32.3.27:5003/health`

## Publishing

To publish to npm:

```bash
npm login
npm publish --access public
```

To install globally:

```bash
npm install -g @caelum/cache-manager
caelum-cache-manager --help
```

## License

MIT

## Author

Roderick Ford

## Repository

https://github.com/iodev/caelum-cache-manager

## Related Projects

- **caelum-unified**: Main Caelum MCP/ACP server infrastructure
- **@caelum/ollama-pool**: Distributed Ollama pool manager
- **@caelum/device-orchestration**: Multi-device orchestration

---

**Created**: 2026-01-13
**Version**: 1.0.0
**Status**: ✅ Production Ready
