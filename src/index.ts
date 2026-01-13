#!/usr/bin/env node
/**
 * Caelum Cache Manager
 *
 * MCP/ACP server for managing LLM response caches with Web UI
 */

import { Server as MCPServer } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Server as ACPServer } from '@agentclientprotocol/sdk/server/index.js';
import { StdioServerTransport as ACPStdioTransport } from '@agentclientprotocol/sdk/server/stdio.js';
import { CacheClient } from './cache/cache-client.js';
import { tools, getTool } from './tools/index.js';
import { startWebServer } from './web-server.js';
import type { ServerConfig } from './types.js';
import pino from 'pino';

const logger = pino({
  name: 'cache-manager',
  level: process.env.LOG_LEVEL || 'info',
});

// Parse command line arguments
function parseArgs(): ServerConfig {
  const args = process.argv.slice(2);
  const config: ServerConfig = {
    protocol: 'all',
    port: 5003,
    host: '0.0.0.0',
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--protocol':
      case '-p':
        const protocol = args[++i];
        if (['mcp', 'acp', 'web', 'all'].includes(protocol)) {
          config.protocol = protocol as ServerConfig['protocol'];
        }
        break;
      case '--port':
        config.port = parseInt(args[++i]);
        break;
      case '--host':
        config.host = args[++i];
        break;
      case '--qdrant-url':
        config.qdrantUrl = args[++i];
        break;
      case '--qdrant-collection':
        config.qdrantCollection = args[++i];
        break;
      case '--help':
      case '-h':
        console.log(`
Caelum Cache Manager - MCP/ACP server for LLM cache management

Usage: caelum-cache-manager [options]

Options:
  --protocol, -p <protocol>   Protocol to use: mcp, acp, web, all (default: all)
  --port <port>               Port for web server (default: 5003)
  --host <host>               Host for web server (default: 0.0.0.0)
  --qdrant-url <url>          Qdrant server URL (default: http://10.32.3.27:6333)
  --qdrant-collection <name>  Qdrant collection name (default: llm_response_cache)
  --help, -h                  Show this help message

Examples:
  caelum-cache-manager                           # Start all protocols
  caelum-cache-manager --protocol mcp            # MCP only (stdio)
  caelum-cache-manager --protocol acp            # ACP only (stdio)
  caelum-cache-manager --protocol web            # Web UI only
  caelum-cache-manager --port 8080               # Web on custom port
        `);
        process.exit(0);
    }
  }

  return config;
}

/**
 * Start MCP Server
 */
async function startMCPServer(client: CacheClient) {
  const server = new MCPServer(
    {
      name: '@caelum/cache-manager',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Register tools
  server.setRequestHandler('tools/list', async () => {
    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: {
          type: 'object',
          properties: tool.inputSchema.shape || {},
        },
      })),
    };
  });

  server.setRequestHandler('tools/call', async (request: any) => {
    const { name, arguments: args } = request.params;
    const tool = getTool(name);

    if (!tool) {
      throw new Error(`Tool not found: ${name}`);
    }

    try {
      // Validate input
      const validatedInput = tool.inputSchema.parse(args);

      // Execute tool
      const result = await tool.handler(validatedInput, client);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error: any) {
      logger.error({ error, tool: name }, 'Tool execution error');
      throw new Error(`Tool execution failed: ${error.message}`);
    }
  });

  // Start stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  logger.info('MCP server started on stdio');
}

/**
 * Start ACP Server
 */
async function startACPServer(client: CacheClient) {
  const server = new ACPServer(
    {
      name: '@caelum/cache-manager',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Register tools (same as MCP)
  server.setRequestHandler('tools/list', async () => {
    return {
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: {
          type: 'object',
          properties: tool.inputSchema.shape || {},
        },
      })),
    };
  });

  server.setRequestHandler('tools/call', async (request: any) => {
    const { name, arguments: args } = request.params;
    const tool = getTool(name);

    if (!tool) {
      throw new Error(`Tool not found: ${name}`);
    }

    try {
      const validatedInput = tool.inputSchema.parse(args);
      const result = await tool.handler(validatedInput, client);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error: any) {
      logger.error({ error, tool: name }, 'Tool execution error');
      throw new Error(`Tool execution failed: ${error.message}`);
    }
  });

  // Start stdio transport
  const transport = new ACPStdioTransport();
  await server.connect(transport);

  logger.info('ACP server started on stdio');
}

/**
 * Main entry point
 */
async function main() {
  const config = parseArgs();

  logger.info({ config }, 'Starting Caelum Cache Manager');

  // Initialize cache client
  const client = new CacheClient({
    qdrantUrl: config.qdrantUrl,
    qdrantCollection: config.qdrantCollection,
  });

  // Start servers based on protocol
  switch (config.protocol) {
    case 'mcp':
      await startMCPServer(client);
      break;

    case 'acp':
      await startACPServer(client);
      break;

    case 'web':
      await startWebServer(client, config.port!, config.host!);
      break;

    case 'all':
      // Start web server
      await startWebServer(client, config.port!, config.host!);
      logger.info(`
✅ Caelum Cache Manager is running!

📊 Web UI: http://localhost:${config.port}
   Network: http://${config.host}:${config.port}

🔌 MCP/ACP: Add to your client configuration:
   {
     "command": "caelum-cache-manager",
     "args": ["--protocol", "mcp"]  // or "acp"
   }

🛑 Press Ctrl+C to stop
      `);
      break;
  }

  // Handle shutdown
  process.on('SIGINT', () => {
    logger.info('Shutting down...');
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    logger.info('Shutting down...');
    process.exit(0);
  });
}

// Run main
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    logger.error({ error }, 'Fatal error');
    process.exit(1);
  });
}

export { CacheClient, tools, getTool };
