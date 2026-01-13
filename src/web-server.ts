/**
 * Web Server - HTTP REST API and UI
 */

import express from 'express';
import cors from 'cors';
import pino from 'pino';
import type { CacheClient } from './cache/cache-client.js';
import { getTool } from './tools/index.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const logger = pino({
  name: 'web-server',
  level: process.env.LOG_LEVEL || 'info',
});

export async function startWebServer(
  client: CacheClient,
  port: number,
  host: string
): Promise<void> {
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());

  // Serve static files (UI)
  // When running from dist/, public is at ../public
  // When running with tsx, public is at ./public
  const publicDir = path.join(__dirname, '../public');
  logger.info({ publicDir }, 'Setting up static files');
  app.use(express.static(publicDir));

  // Health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Get configuration
  app.get('/api/cache/config', (req, res) => {
    try {
      const config = client.getConfig();
      res.json(config);
    } catch (error: any) {
      logger.error({ error }, 'Error getting config');
      res.status(500).json({ error: error.message });
    }
  });

  // Update configuration
  app.put('/api/cache/config', async (req, res) => {
    try {
      const tool = getTool('update_cache_config');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const result = await tool.handler(req.body, client);
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error updating config');
      res.status(400).json({ error: error.message });
    }
  });

  // Get statistics
  app.get('/api/cache/stats', (req, res) => {
    try {
      const stats = client.getStats();
      res.json(stats);
    } catch (error: any) {
      logger.error({ error }, 'Error getting stats');
      res.status(500).json({ error: error.message });
    }
  });

  // Get cache size
  app.get('/api/cache/size', async (req, res) => {
    try {
      const size = await client.getCacheSize();
      res.json({ size });
    } catch (error: any) {
      logger.error({ error }, 'Error getting cache size');
      res.status(500).json({ error: error.message });
    }
  });

  // Clear old entries
  app.delete('/api/cache/clear', async (req, res) => {
    try {
      const { maxAgeSeconds } = req.query;
      const tool = getTool('clear_old_entries');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const input = maxAgeSeconds
        ? { maxAgeSeconds: parseInt(maxAgeSeconds as string) }
        : {};

      const result = await tool.handler(input, client);
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error clearing cache');
      res.status(500).json({ error: error.message });
    }
  });

  // Test cache lookup
  app.post('/api/cache/test', async (req, res) => {
    try {
      const { query, embedding } = req.body;

      if (!query) {
        return res.status(400).json({ error: 'Query is required' });
      }

      const tool = getTool('test_cache_lookup');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const result = await tool.handler({ query, embedding }, client);
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error testing cache');
      res.status(500).json({ error: error.message });
    }
  });

  // List cached queries
  app.get('/api/cache/queries', async (req, res) => {
    try {
      const { limit } = req.query;
      const tool = getTool('list_cached_queries');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const input = limit ? { limit: parseInt(limit as string) } : {};
      const result = await tool.handler(input, client);
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error listing queries');
      res.status(500).json({ error: error.message });
    }
  });

  // Search cache
  app.post('/api/cache/search', async (req, res) => {
    try {
      const { query, embedding } = req.body;

      if (!query || !embedding) {
        return res.status(400).json({
          error: 'Query and embedding are required',
        });
      }

      const tool = getTool('search_cache');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const result = await tool.handler({ query, embedding }, client);
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error searching cache');
      res.status(500).json({ error: error.message });
    }
  });

  // Store response
  app.post('/api/cache/store', async (req, res) => {
    try {
      const { query, embedding, response, metadata } = req.body;

      if (!query || !embedding || !response || !metadata) {
        return res.status(400).json({
          error: 'Query, embedding, response, and metadata are required',
        });
      }

      const tool = getTool('store_response');
      if (!tool) {
        return res.status(500).json({ error: 'Tool not found' });
      }

      const result = await tool.handler(
        { query, embedding, response, metadata },
        client
      );
      res.json(result);
    } catch (error: any) {
      logger.error({ error }, 'Error storing response');
      res.status(500).json({ error: error.message });
    }
  });

  // Start server
  return new Promise((resolve) => {
    app.listen(port, host, () => {
      logger.info(
        {
          port,
          host,
          publicDir,
        },
        'Web server started'
      );
      resolve();
    });
  });
}
