const express = require('express');
const NodeCache = require('node-cache');
const router = express.Router();
const cache = new NodeCache({ stdTTL: 300 });

router.get('/', async (req, res) => {
  const { tool_calling, x402, min_context, max_price, best_for } = req.query;

  const cacheKey = `providers:${tool_calling}:${x402}:${min_context}:${max_price}:${best_for}`;
  const cached = cache.get(cacheKey);
  if (cached) return res.json(cached);

  const { supabase } = req.app.locals;
  let query = supabase.from('intel_providers').select('*').eq('status', 'active').order('agent_score', { ascending: false });

  if (tool_calling === 'true') query = query.eq('tool_calling', true);
  if (x402 === 'true') query = query.eq('x402_native', true);
  if (min_context) query = query.gte('context_window', parseInt(min_context));
  if (max_price) query = query.lte('input_price', parseFloat(max_price));

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });

  let providers = data;
  if (best_for) {
    providers = providers.filter(p => p.best_for?.includes(best_for));
  }

  const result = {
    success: true,
    count: providers.length,
    providers: providers.map(p => ({
      slug: p.slug,
      name: p.name,
      company: p.company,
      model: p.model,
      agent_score: p.agent_score,
      context_window: p.context_window,
      pricing: { input_per_million: p.input_price, output_per_million: p.output_price },
      capabilities: { tool_calling: p.tool_calling, tool_calling_score: p.tool_calling_score, json_mode: p.json_mode, streaming: p.streaming, x402_native: p.x402_native },
      performance: { first_token_ms: p.first_token_ms },
      best_for: p.best_for,
      notes: p.notes,
      status: p.status
    })),
    data_updated: new Date().toISOString().split('T')[0],
    source: 'AgentIntel — LLM Intelligence for AI Agents'
  };

  cache.set(cacheKey, result);
  res.json(result);
});

module.exports = router;
