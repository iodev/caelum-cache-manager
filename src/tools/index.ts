/**
 * Cache Manager Tools
 *
 * Tools for managing LLM response caches via MCP/ACP
 */

import type { CacheClient } from '../cache/cache-client.js';
import { z } from 'zod';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodType<any>;
  handler: (input: any, client: CacheClient) => Promise<any>;
}

// Input schemas
export const GetCacheConfigSchema = z.object({});

export const UpdateCacheConfigSchema = z.object({
  similarityThreshold: z.number().min(0.5).max(0.99).optional(),
  maxCacheAge: z.number().min(0).optional(),
  enabled: z.boolean().optional(),
});

export const GetCacheStatsSchema = z.object({});

export const GetCacheSizeSchema = z.object({});

export const TestCacheLookupSchema = z.object({
  query: z.string().min(1),
  embedding: z.array(z.number()).optional(),
});

export const ClearOldEntriesSchema = z.object({
  maxAgeSeconds: z.number().min(0).optional(),
});

export const ListCachedQueriesSchema = z.object({
  limit: z.number().min(1).max(100).optional(),
});

export const SearchCacheSchema = z.object({
  query: z.string().min(1),
  embedding: z.array(z.number()),
});

export const StoreResponseSchema = z.object({
  query: z.string().min(1),
  embedding: z.array(z.number()),
  response: z.any(),
  metadata: z.object({
    llmProvider: z.string(),
    llmModel: z.string(),
    type: z.string().optional(),
    complexity: z.string().optional(),
    costSensitivity: z.string().optional(),
  }),
});

// Tool definitions
export const tools: ToolDefinition[] = [
  {
    name: 'get_cache_config',
    description: 'Get the current cache configuration including Qdrant URL, similarity threshold, max cache age, and enabled status',
    inputSchema: GetCacheConfigSchema,
    handler: async (input, client) => {
      return client.getConfig();
    },
  },
  {
    name: 'update_cache_config',
    description: 'Update cache configuration. Can modify similarity threshold (0.5-0.99), max cache age (seconds), or enable/disable the cache',
    inputSchema: UpdateCacheConfigSchema,
    handler: async (input, client) => {
      const config = client.updateConfig(input);
      return {
        success: true,
        message: 'Configuration updated successfully',
        config,
      };
    },
  },
  {
    name: 'get_cache_stats',
    description: 'Get cache statistics including hits, misses, hit rate, cost saved, and total queries processed',
    inputSchema: GetCacheStatsSchema,
    handler: async (input, client) => {
      return client.getStats();
    },
  },
  {
    name: 'get_cache_size',
    description: 'Get the total number of cached responses stored in Qdrant',
    inputSchema: GetCacheSizeSchema,
    handler: async (input, client) => {
      const size = await client.getCacheSize();
      return { size };
    },
  },
  {
    name: 'test_cache_lookup',
    description: 'Test if a query would hit the cache. If embedding is not provided, returns configuration info. If embedding is provided, performs actual cache search',
    inputSchema: TestCacheLookupSchema,
    handler: async (input, client) => {
      if (!input.embedding) {
        return {
          message: 'Provide an embedding array to test cache lookup',
          config: client.getConfig(),
        };
      }
      return await client.searchCache(input.query, input.embedding);
    },
  },
  {
    name: 'clear_old_entries',
    description: 'Clear cache entries older than the specified age (in seconds). If not specified, uses the configured max cache age',
    inputSchema: ClearOldEntriesSchema,
    handler: async (input, client) => {
      const cleared = await client.clearOldEntries(input.maxAgeSeconds);
      return {
        success: true,
        cleared,
        message: `Cleared ${cleared} old cache entries`,
      };
    },
  },
  {
    name: 'list_cached_queries',
    description: 'List recent cached queries with metadata. Returns up to the specified limit (default 10, max 100)',
    inputSchema: ListCachedQueriesSchema,
    handler: async (input, client) => {
      const queries = await client.listCachedQueries(input.limit || 10);
      return {
        count: queries.length,
        queries,
      };
    },
  },
  {
    name: 'search_cache',
    description: 'Search cache for a query with its embedding vector. Returns cached response if similarity exceeds threshold',
    inputSchema: SearchCacheSchema,
    handler: async (input, client) => {
      return await client.searchCache(input.query, input.embedding);
    },
  },
  {
    name: 'store_response',
    description: 'Store an LLM response in the cache with its query, embedding, and metadata',
    inputSchema: StoreResponseSchema,
    handler: async (input, client) => {
      await client.storeResponse(
        input.query,
        input.embedding,
        input.response,
        input.metadata
      );
      return {
        success: true,
        message: 'Response stored in cache successfully',
      };
    },
  },
];

// Helper to get tool by name
export function getTool(name: string): ToolDefinition | undefined {
  return tools.find((t) => t.name === name);
}

// Helper to list all tool names
export function listTools(): string[] {
  return tools.map((t) => t.name);
}
