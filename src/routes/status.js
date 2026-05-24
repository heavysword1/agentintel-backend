const express = require('express');
const NodeCache = require('node-cache');
const router = express.Router();
const cache = new NodeCache({ stdTTL: 60 }); // 1 min cache for status

router.get('/', async (req, res) => {
  const { provider } = req.query;

  const cached = cache.get(`status:${provider || 'all'}`);
  if (cached) return res.json(cached);

  const { supabase } = req.app.locals;
  let query = supabase.from('intel_providers').select('slug, name, status, updated_at');
  if (provider) query = query.eq('slug', provider);

  const { data, error } = await query.order('agent_score', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });

  // Get recent probe data
  const { data: probes } = await supabase
    .from('intel_probes')
    .select('provider_slug, first_token_ms, success, recorded_at')
    .order('recorded_at', { ascending: false })
    .limit(50);

  const probeMap = {};
  (probes || []).forEach(p => {
    if (!probeMap[p.provider_slug]) probeMap[p.provider_slug] = [];
    probeMap[p.provider_slug].push(p);
  });

  const result = {
    success: true,
    checked_at: new Date().toISOString(),
    providers: data.map(p => {
      const recentProbes = probeMap[p.slug] || [];
      const recentSuccess = recentProbes.filter(x => x.success);
      const avgLatency = recentSuccess.length
        ? Math.round(recentSuccess.reduce((a, b) => a + b.first_token_ms, 0) / recentSuccess.length)
        : null;
      const uptime = recentProbes.length
        ? Math.round((recentSuccess.length / recentProbes.length) * 100)
        : null;

      return {
        slug: p.slug,
        name: p.name,
        status: p.status,
        recent_latency_ms: avgLatency,
        uptime_pct: uptime,
        last_updated: p.updated_at,
        note: uptime === null ? 'No recent probe data — historical data only' : null
      };
    }),
    source: 'AgentIntel — LLM Intelligence for AI Agents'
  };

  cache.set(`status:${provider || 'all'}`, result);
  res.json(result);
});

module.exports = router;
