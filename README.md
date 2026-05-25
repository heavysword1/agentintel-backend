# AgentIntel — LLM Intelligence for AI Agents

x402-powered MCP server. Pay per query in USDC on Base mainnet.

## MCP Endpoint

```
https://intel.memoryapi.org/mcp
```

## Tools

- `recommend_llm`
- `list_providers`
- `check_provider_status`

## Usage (Claude Desktop / Cursor / Windsurf)

Add to your MCP config:
```json
{
  "mcpServers": {
    "agentintel-backend": {
      "url": "https://intel.memoryapi.org/mcp",
      "transport": "http"
    }
  }
}
```

## x402 API

Also available as x402 pay-per-query API at `https://intel.memoryapi.org`

## Tags
LLM routing, provider intelligence, x402, Base, USDC, MCP

## License
MIT — Ocean Digital Group LLC
