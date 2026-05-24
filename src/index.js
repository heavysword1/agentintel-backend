require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), override: true });
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { paymentMiddleware, x402ResourceServer } = require('@x402/express');
const { bazaarResourceServerExtension } = require('@x402/extensions');
const { ExactEvmScheme } = require('@x402/evm/exact/server');
const { HTTPFacilitatorClient } = require('@x402/core/server');

const providersRouter = require('./routes/providers');
const recommendRouter = require('./routes/recommend');
const statusRouter = require('./routes/status');

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '50kb' }));

const PAY_TO = process.env.X402_WALLET_ADDRESS || '0x24FAcafEB49b4e3FACF0B3e69604A2F4640c9bf2';
const X402_NETWORK = 'eip155:8453';
const PORT = process.env.PORT || 3003;

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
app.locals.supabase = supabase;

app.get('/', (req, res) => res.json({
  status: 'ok', service: 'AgentIntel', version: '1.0.0',
  description: 'LLM provider intelligence for AI agents — x402 on Base mainnet',
  endpoints: {
    providers: 'GET /x402/intel/providers — List & filter LLM providers ($0.001)',
    recommend: 'GET /x402/intel/recommend — Get provider recommendation for your task ($0.005)',
    status:    'GET /x402/intel/status    — Check live provider status ($0.001)'
  }
}));

app.get('/openapi.json', (req, res) => res.sendFile(require('path').join(__dirname, 'openapi.json')));
app.get('/favicon.ico', (req, res) => res.redirect('https://memoryapi.org/favicon.ico'));

try {
  const { createFacilitatorConfig } = require('@coinbase/x402');
  const rawConfig = createFacilitatorConfig(process.env.CDP_API_KEY_NAME, process.env.CDP_API_KEY_PRIVATE_KEY);
  const facilitatorClient = new HTTPFacilitatorClient({ url: rawConfig.url, createAuthHeaders: rawConfig.createAuthHeaders });
  const x402Server = new x402ResourceServer(facilitatorClient)
    .register(X402_NETWORK, new ExactEvmScheme())
    .registerExtension(bazaarResourceServerExtension);

  app.use(paymentMiddleware(
    {
      'GET /x402/intel/providers': {
        accepts: [{ scheme: 'exact', price: '$0.001', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'List and filter LLM providers with agent-specific metrics, pricing, and capability data',
        extensions: { bazaar: { info: {
          input: { type: 'http', method: 'GET',
            queryParams: { tool_calling: 'true', min_context: '32000', max_price: '1.00', best_for: 'reasoning' },
            schema: { properties: {
              tool_calling: { type: 'string', description: 'Filter: true/false — only providers with tool calling' },
              x402: { type: 'string', description: 'Filter: true/false — only x402-native providers' },
              min_context: { type: 'string', description: 'Minimum context window in tokens' },
              max_price: { type: 'string', description: 'Max input price per million tokens (USD)' },
              best_for: { type: 'string', description: 'Use case: tool_calling, reasoning, cost, speed, long_context, rag' }
            }, required: [] }
          },
          output: { example: { success: true, count: 11, providers: [{ slug: 'anthropic-claude35-sonnet', name: 'Claude 3.5 Sonnet', agent_score: 91, pricing: { input_per_million: 3.00 }, capabilities: { tool_calling: true, json_mode: true, x402_native: false } }] } }
        }}},
        mimeType: 'application/json'
      },
      'GET /x402/intel/recommend': {
        accepts: [{ scheme: 'exact', price: '$0.005', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Get ranked LLM provider recommendations for your specific agent task and requirements',
        extensions: { bazaar: { info: {
          input: { type: 'http', method: 'GET',
            queryParams: { task: 'tool_calling', priority: 'quality', min_context: '32000', require_tool_calling: 'true' },
            schema: { properties: {
              task: { type: 'string', description: 'Task type: tool_calling, reasoning, rag, summarization, high_volume, low_latency, general' },
              priority: { type: 'string', description: 'Optimization priority: balanced, cost, speed, quality' },
              min_context: { type: 'string', description: 'Minimum required context window in tokens' },
              max_input_price: { type: 'string', description: 'Max price per million input tokens (USD)' },
              require_tool_calling: { type: 'string', description: 'true/false — only return providers with tool calling' },
              require_x402: { type: 'string', description: 'true/false — only return x402-native providers' }
            }, required: [] }
          },
          output: { example: { success: true, task: 'tool_calling', priority: 'quality', recommendations: [{ rank: 1, slug: 'anthropic-claude35-sonnet', name: 'Claude 3.5 Sonnet', recommendation_score: 89, why: 'top agent score (91/100), excellent tool calling (92/100)' }] } }
        }}},
        mimeType: 'application/json'
      },
      'GET /x402/intel/status': {
        accepts: [{ scheme: 'exact', price: '$0.001', network: X402_NETWORK, payTo: PAY_TO }],
        description: 'Check current status and recent latency data for LLM providers',
        extensions: { bazaar: { info: {
          input: { type: 'http', method: 'GET',
            queryParams: { provider: 'openai-gpt4o' },
            schema: { properties: { provider: { type: 'string', description: 'Optional: specific provider slug. Omit for all providers.' } }, required: [] }
          },
          output: { example: { success: true, providers: [{ slug: 'openai-gpt4o', name: 'GPT-4o', status: 'active', recent_latency_ms: 420, uptime_pct: 99 }] } }
        }}},
        mimeType: 'application/json'
      }
    },
    x402Server,
    { afterSettle: (req, res, next, s) => { const e = s?.extensionResponses; if (e) console.log('[CDP] EXTENSION-RESPONSES:', JSON.stringify(e)); next(); } },
    null, true
  ));

  console.log('CDP auth configured for x402 mainnet');
  console.log('x402 middleware initialized:', X402_NETWORK);
} catch (err) {
  console.error('x402 init failed:', err.message);
}

app.use('/x402/intel/providers', providersRouter);
app.use('/x402/intel/recommend', recommendRouter);
app.use('/x402/intel/status', statusRouter);
app.use((req, res) => res.status(404).json({ error: 'Not found', service: 'AgentIntel' }));

app.listen(PORT, () => console.log(`AgentIntel running on port ${PORT}`));
