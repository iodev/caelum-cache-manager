/**
 * Cache Client - Manages Qdrant operations
 */

import { QdrantClient } from '@qdrant/js-client-rest';
import pino from 'pino';
import type { CacheConfig, CacheStats, CachedResponse, CacheSearchResult } from '../types.js';

const logger = pino({
  name: 'cache-client',
  level: process.env.LOG_LEVEL || 'info',
});

export class CacheClient {
  private qdrant: QdrantClient;
  private config: CacheConfig;
  private stats: CacheStats = {
    cacheHits: 0,
    cacheMisses: 0,
    cacheStores: 0,
    totalQueries: 0,
    costSaved: 0,
    cacheHitRate: 0,
  };

  constructor(config: Partial<CacheConfig> = {}) {
    this.config = {
      qdrantUrl: config.qdrantUrl || process.env.QDRANT_URL || 'http://10.32.3.27:6333',
      qdrantCollection: config.qdrantCollection || 'llm_response_cache',
      similarityThreshold: config.similarityThreshold ?? 0.85,
      maxCacheAge: config.maxCacheAge ?? 30 * 24 * 60 * 60,
      enabled: config.enabled ?? true,
    };

    this.qdrant = new QdrantClient({ url: this.config.qdrantUrl });

    logger.info({
      qdrantUrl: this.config.qdrantUrl,
      collection: this.config.qdrantCollection,
      similarityThreshold: this.config.similarityThreshold,
    }, 'Cache client initialized');
  }

  /**
   * Get current configuration
   */
  getConfig(): CacheConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(updates: Partial<CacheConfig>): CacheConfig {
    this.config = { ...this.config, ...updates };
    logger.info({ config: this.config }, 'Configuration updated');
    return this.getConfig();
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    this.stats.cacheHitRate = this.stats.totalQueries > 0
      ? this.stats.cacheHits / this.stats.totalQueries
      : 0;
    return { ...this.stats };
  }

  /**
   * Get cache size (number of cached responses)
   */
  async getCacheSize(): Promise<number> {
    try {
      const info = await this.qdrant.getCollection(this.config.qdrantCollection);
      return info.points_count || 0;
    } catch (error) {
      logger.error({ error }, 'Error getting cache size');
      throw error;
    }
  }

  /**
   * Search cache for similar query
   */
  async searchCache(query: string, embedding: number[]): Promise<CacheSearchResult> {
    if (!this.config.enabled) {
      return { found: false };
    }

    this.stats.totalQueries++;

    try {
      const searchResults = await this.qdrant.search(this.config.qdrantCollection, {
        vector: embedding,
        limit: 1,
        score_threshold: this.config.similarityThreshold,
        with_payload: true,
      });

      if (searchResults.length === 0) {
        this.stats.cacheMisses++;
        return { found: false };
      }

      const topResult = searchResults[0];
      const payload = topResult.payload as any;

      // Check if cached response is not too old
      const age = Date.now() - new Date(payload.timestamp).getTime();
      if (age > this.config.maxCacheAge * 1000) {
        this.stats.cacheMisses++;
        logger.debug('Cache miss - response too old', {
          ageSeconds: age / 1000,
          maxAge: this.config.maxCacheAge,
        });
        return { found: false };
      }

      this.stats.cacheHits++;
      this.stats.costSaved += 0.05; // Estimate $0.05 saved per cache hit

      logger.info('Cache hit!', {
        query: query.substring(0, 100),
        similarity: topResult.score,
        cachedQuery: payload.query.substring(0, 100),
      });

      // Increment use count
      await this.incrementUseCount(topResult.id as string);

      return {
        found: true,
        similarity: topResult.score || 0,
        cachedQuery: payload.query,
        cachedAt: payload.timestamp,
        useCount: payload.useCount + 1,
        response: payload.response,
      };
    } catch (error) {
      logger.error({ error, query: query.substring(0, 100) }, 'Error searching cache');
      this.stats.cacheMisses++;
      throw error;
    }
  }

  /**
   * Store response in cache
   */
  async storeResponse(
    query: string,
    embedding: number[],
    response: any,
    metadata: {
      llmProvider: string;
      llmModel: string;
      type?: string;
      complexity?: string;
      costSensitivity?: string;
    }
  ): Promise<void> {
    if (!this.config.enabled) {
      return;
    }

    try {
      const payload = {
        query,
        queryClassification: {
          type: metadata.type || 'unknown',
          complexity: metadata.complexity || 'medium',
          costSensitivity: metadata.costSensitivity || 'high',
        },
        response,
        llmProvider: metadata.llmProvider,
        llmModel: metadata.llmModel,
        timestamp: new Date().toISOString(),
        confidence: 0.8,
        successRate: 1.0,
        useCount: 0,
      };

      // Generate UUID
      const { randomUUID } = await import('crypto');
      const id = randomUUID();

      await this.qdrant.upsert(this.config.qdrantCollection, {
        points: [
          {
            id,
            vector: embedding,
            payload,
          },
        ],
      });

      this.stats.cacheStores++;

      logger.info('Stored response in cache', {
        query: query.substring(0, 100),
        llmProvider: metadata.llmProvider,
        llmModel: metadata.llmModel,
      });
    } catch (error) {
      logger.error({ error }, 'Error storing response in cache');
      throw error;
    }
  }

  /**
   * Clear old cache entries
   */
  async clearOldEntries(maxAgeSeconds?: number): Promise<number> {
    const ageThreshold = maxAgeSeconds || this.config.maxCacheAge;
    const cutoffDate = new Date(Date.now() - ageThreshold * 1000);

    try {
      const scrollResult = await this.qdrant.scroll(this.config.qdrantCollection, {
        filter: {
          must: [
            {
              key: 'timestamp',
              range: {
                lt: cutoffDate.toISOString(),
              },
            },
          ],
        },
        limit: 100,
        with_payload: false,
      });

      if (scrollResult.points.length === 0) {
        logger.info('No old cache entries to clear');
        return 0;
      }

      const ids = scrollResult.points.map((p) => p.id);
      await this.qdrant.delete(this.config.qdrantCollection, {
        points: ids,
      });

      logger.info(`Cleared ${ids.length} old cache entries`, {
        cutoffDate,
        count: ids.length,
      });

      return ids.length;
    } catch (error) {
      logger.error({ error }, 'Error clearing old entries');
      throw error;
    }
  }

  /**
   * List recent cached queries
   */
  async listCachedQueries(limit: number = 10): Promise<CachedResponse[]> {
    try {
      const scrollResult = await this.qdrant.scroll(this.config.qdrantCollection, {
        limit,
        with_payload: true,
        with_vector: false,
      });

      return scrollResult.points.map((point) => {
        const payload = point.payload as any;
        return {
          id: point.id as string,
          query: payload.query,
          queryClassification: payload.queryClassification,
          response: payload.response,
          llmProvider: payload.llmProvider,
          llmModel: payload.llmModel,
          timestamp: new Date(payload.timestamp),
          confidence: payload.confidence,
          successRate: payload.successRate,
          useCount: payload.useCount,
        };
      });
    } catch (error) {
      logger.error({ error }, 'Error listing cached queries');
      throw error;
    }
  }

  /**
   * Increment use count for a cached response
   */
  private async incrementUseCount(id: string): Promise<void> {
    try {
      const points = await this.qdrant.retrieve(this.config.qdrantCollection, {
        ids: [id],
        with_payload: true,
      });

      if (points.length === 0) {
        return;
      }

      const payload = points[0].payload as any;

      await this.qdrant.setPayload(this.config.qdrantCollection, {
        points: [id],
        payload: {
          useCount: payload.useCount + 1,
        },
      });
    } catch (error) {
      logger.error({ error, id }, 'Error incrementing use count');
    }
  }
}
