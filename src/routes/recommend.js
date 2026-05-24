const express = require('express');
const NodeCache = require('node-cache');
const router = express.Router();
const cache = new NodeCache({ stdTTL: 180 });

// Task type scoring weights
const taskWeights = {
  tool_calling:    { tool_calling_score: 0.40, agent_score: 0.30, cost: 0.15, speed: 0.15 },
  reasoning:       { agent_score: 0.40, tool_calling_score: 0.20, cost: 0.20, speed: 0.20 },
  rag:             { agent_score: 0.25, cost: 0.25, context: 0.30, speed: 0.20 },
  summarization:   { agent_score: 0.20, cost: 0.30, context: 0.30, speed: 0.20 },
  high_volume:     { cost: 0.50, speed: 0.25, agent_score: 0.25 },
  low_latency:     { speed: 0.50, cost: 0.25, agent_score: 0.25 },
  general:         { agent_score: 0.40, cost: 0.30, speed: 0.30 }
};

router.get('/', async (req, res) => {
  const { task = 'general', priority = 'balanced', min_context, max_input_price, require_tool_calling, require_x402 } = req.query;

  const cacheKey = `recommend:${task}:${priority}:${min_context}:${max_input_price}:${require_tool_calling}:${require_x402}`;
  const cached = cache.get(cacheKey);
  if (cached) return res.json(cached);

  const { supabase } = req.app.locals;
  let query = supabase.from('intel_providers').select('*').eq('status', 'active');

  if (require_tool_calling === 'true') query = query.eq('tool_calling', true);
  if (require_x402 === 'true') query = query.eq('x402_native', true);
  if (min_context) query = query.gte('context_window', parseInt(min_context));
  if (max_input_price) query = query.lte('input_price', parseFloat(max_input_price));

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });

  // Score each provider for this task
  const weights = taskWeights[task] || taskWeights.general;
  const maxPrice = Math.max(...data.map(p => p.input_price || 0)) || 1;
  const maxLatency = Math.max(...data.map(p => p.first_token_ms || 0)) || 1;

  const scored = data.map(p => {
    let score = 0;
    const costScore = p.input_price === 0 ? 100 : Math.max(0, 100 - (p.input_price / maxPrice * 100));
    const speedScore = p.first_token_ms ? Math.max(0, 100 - (p.first_token_ms / maxLatency * 100)) : 50;
    const contextScore = p.context_window ? Math.min(100, (p.context_window / 200000) * 100) : 0;

    if (weights.tool_calling_score) score += (p.tool_calling_score || 0) * weights.tool_calling_score;
    if (weights.agent_score) score += (p.agent_score || 0) * weights.agent_score;
    if (weights.cost) score += costScore * weights.cost;
    if (weights.speed) score += speedScore * weights.speed;
    if (weights.context) score += contextScore * weights.context;

    // Priority override
    if (priority === 'cost') score = (score * 0.4) + (costScore * 0.6);
    if (priority === 'speed') score = (score * 0.4) + (speedScore * 0.6);
    if (priority === 'quality') score = (score * 0.4) + ((p.agent_score || 0) * 0.6);

    return { ...p, recommendation_score: Math.round(score) };
  }).sort((a, b) => b.recommendation_score - a.recommendation_score).slice(0, 3);

  const result = {
    success: true,
    task,
    priority,
    recommendations: scored.map((p, i) => ({
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      company: p.company,
      model: p.model,
      recommendation_score: p.recommendation_score,
      why: buildReason(p, task, priority),
      pricing: { input_per_million: p.input_price, output_per_million: p.output_price },
      capabilities: { tool_calling: p.tool_calling, json_mode: p.json_mode, x402_native: p.x402_native },
      performance: { first_token_ms: p.first_token_ms, context_window: p.context_window }
    })),
    source: 'AgentIntel — LLM Intelligence for AI Agents'
  };

  cache.set(cacheKey, result);
  res.json(result);
});

function buildReason(p, task, priority) {
  const reasons = [];
  if (p.agent_score >= 88) reasons.push(`top agent score (${p.agent_score}/100)`);
  if (p.tool_calling && p.tool_calling_score >= 90) reasons.push(`excellent tool calling (${p.tool_calling_score}/100)`);
  if (p.input_price <= 0.20) reasons.push(`low cost ($${p.input_price}/M tokens)`);
  if (p.first_token_ms <= 150) reasons.push(`ultra-fast (${p.first_token_ms}ms)`);
  if (p.context_window >= 200000) reasons.push(`large context (${(p.context_window/1000).toFixed(0)}K tokens)`);
  if (p.x402_native) reasons.push('x402 native — no API key needed');
  return reasons.slice(0, 2).join(', ') || p.notes || 'Strong general performance';
}

module.exports = router;
