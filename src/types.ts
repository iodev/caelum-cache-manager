/**
 * Type definitions for Cache Manager
 */

export interface CacheConfig {
  qdrantUrl: string;
  qdrantCollection: string;
  similarityThreshold: number;
  maxCacheAge: number;  // seconds
  enabled: boolean;
}

export interface CacheStats {
  cacheHits: number;
  cacheMisses: number;
  cacheStores: number;
  totalQueries: number;
  costSaved: number;  // USD
  cacheHitRate: number;
}

export interface CachedResponse {
  id: string;
  query: string;
  queryClassification: {
    type: string;
    complexity: string;
    costSensitivity: string;
  };
  response: any;
  llmProvider: string;
  llmModel: string;
  timestamp: Date;
  confidence: number;
  successRate: number;
  useCount: number;
}

export interface CacheSearchResult {
  found: boolean;
  similarity?: number;
  cachedQuery?: string;
  cachedAt?: string;
  useCount?: number;
  response?: any;
}

export interface ClearCacheResult {
  success: boolean;
  cleared: number;
  message: string;
}

export interface ServerConfig {
  protocol: 'mcp' | 'acp' | 'web' | 'all';
  port?: number;
  host?: string;
  qdrantUrl?: string;
  qdrantCollection?: string;
}

export interface ToolError {
  code: string;
  message: string;
  details?: any;
}
