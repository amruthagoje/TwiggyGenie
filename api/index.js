'use strict';

// Vercel Serverless Function entry point — delegates directly to the shared request handler in server.js.
const handler = require('../server.js');

module.exports = (req, res) => {
  // When Vercel rewrites /api/*, /mcp, or /health to /api/index, restore the original path
  // while preserving any original query parameters (e.g. ?token=..., ?q=..., ?city=...).
  if (req.url) {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const rewrittenPath = parsed.searchParams.get('__path');
      if (parsed.pathname === '/api/index' && rewrittenPath && rewrittenPath.startsWith('/')) {
        parsed.searchParams.delete('__path');
        const qs = parsed.searchParams.toString();
        req.url = rewrittenPath + (qs ? `?${qs}` : '');
      }
    } catch {
      // Leave req.url unchanged so server.js returns its standard 400 Invalid URL error.
    }
  }
  return handler(req, res);
};
