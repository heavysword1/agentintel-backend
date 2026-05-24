-- AgentIntel tables

CREATE TABLE IF NOT EXISTS intel_providers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  model TEXT,
  context_window INTEGER,
  input_price FLOAT,   -- per million tokens USD
  output_price FLOAT,  -- per million tokens USD
  tool_calling BOOLEAN DEFAULT false,
  tool_calling_score INTEGER DEFAULT 0, -- 0-100
  json_mode BOOLEAN DEFAULT false,
  streaming BOOLEAN DEFAULT true,
  x402_native BOOLEAN DEFAULT false,
  first_token_ms INTEGER, -- estimated latency
  agent_score INTEGER DEFAULT 0, -- 0-100 composite
  best_for TEXT[],  -- ['tool_calling', 'reasoning', 'cost', 'speed', 'long_context']
  notes TEXT,
  status TEXT DEFAULT 'active', -- active, degraded, down
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS intel_probes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  provider_slug TEXT NOT NULL,
  probe_type TEXT NOT NULL, -- 'latency', 'availability'
  first_token_ms INTEGER,
  total_ms INTEGER,
  success BOOLEAN,
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE intel_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE intel_probes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all" ON intel_providers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON intel_probes FOR ALL USING (true) WITH CHECK (true);

-- Seed provider data
INSERT INTO intel_providers (slug, name, company, model, context_window, input_price, output_price, tool_calling, tool_calling_score, json_mode, streaming, x402_native, first_token_ms, agent_score, best_for, notes) VALUES
('openai-gpt4o', 'GPT-4o', 'OpenAI', 'gpt-4o', 128000, 2.50, 10.00, true, 95, true, true, false, 400, 88, ARRAY['tool_calling','reasoning','multimodal'], 'Best overall tool calling reliability'),
('openai-gpt4o-mini', 'GPT-4o mini', 'OpenAI', 'gpt-4o-mini', 128000, 0.15, 0.60, true, 88, true, true, false, 300, 82, ARRAY['cost','tool_calling','high_volume'], 'Best cost/quality for agent loops'),
('anthropic-claude35-sonnet', 'Claude 3.5 Sonnet', 'Anthropic', 'claude-3-5-sonnet-20241022', 200000, 3.00, 15.00, true, 92, true, true, false, 600, 91, ARRAY['reasoning','instruction_following','long_context'], 'Best instruction following, highest agent score'),
('anthropic-claude3-haiku', 'Claude 3 Haiku', 'Anthropic', 'claude-3-haiku-20240307', 200000, 0.25, 1.25, true, 80, true, true, false, 350, 78, ARRAY['cost','speed','long_context'], 'Fast and cheap with good tool support'),
('groq-llama3-70b', 'Llama 3 70B', 'Groq', 'llama3-70b-8192', 8192, 0.59, 0.79, true, 72, true, true, false, 80, 74, ARRAY['speed','cost'], 'Fastest first token, ideal for latency-sensitive loops'),
('groq-llama3-8b', 'Llama 3 8B', 'Groq', 'llama3-8b-8192', 8192, 0.05, 0.08, false, 45, true, true, false, 60, 58, ARRAY['speed','ultra_cost'], 'Cheapest option, limited tool support'),
('google-gemini15-pro', 'Gemini 1.5 Pro', 'Google', 'gemini-1.5-pro', 1000000, 1.25, 5.00, true, 83, true, true, false, 500, 80, ARRAY['long_context','reasoning','multimodal'], 'Largest context window, good for RAG'),
('google-gemini15-flash', 'Gemini 1.5 Flash', 'Google', 'gemini-1.5-flash', 1000000, 0.075, 0.30, true, 75, true, true, false, 200, 73, ARRAY['cost','speed','long_context'], 'Fast and cheap with massive context'),
('together-mixtral', 'Mixtral 8x7B', 'Together AI', 'mistralai/Mixtral-8x7B-Instruct-v0.1', 32768, 0.60, 0.60, true, 68, true, true, false, 300, 65, ARRAY['cost','open_source'], 'Open source, good for cost-sensitive deployments'),
('fireworks-llama3-70b', 'Llama 3 70B', 'Fireworks AI', 'accounts/fireworks/models/llama-v3-70b-instruct', 8192, 0.90, 0.90, true, 70, true, true, false, 250, 67, ARRAY['cost','speed','open_source'], 'Fast open source inference'),
('x402-memoryapi', 'MemoryAPI', 'Ocean Digital Group', 'memory-v1', 0, 0, 0.001, false, 0, true, false, true, 100, 95, ARRAY['agent_memory','x402_native','persistence'], 'Native x402 agent memory — no subscription needed')
ON CONFLICT (slug) DO NOTHING;
