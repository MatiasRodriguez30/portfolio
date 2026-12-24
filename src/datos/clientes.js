// Cómo conectar cada programa. `probado` = se conectó de verdad durante las pruebas; el resto sigue la documentación de cada uno.
const env = `"env": {
        "TAKANA_URL": "https://pos.ejemplo.com",
        "TAKANA_USUARIO": "asistente",
        "TAKANA_CLAVE_ARCHIVO": "/home/yo/.takana-clave"
      }`;
const local = `{
  "mcpServers": {
    "takana": {
      "command": "takana-mcp",
      ${env}
    }
  }
}`;
export const clientes = [
  { n: 'Claude Code', probado: 'por stdio y por HTTP', donde: 'En la terminal. Alcanza con uno de los dos.', codigo: `# En esta máquina
claude mcp add takana \\
  --env TAKANA_URL=https://pos.ejemplo.com \\
  --env TAKANA_USUARIO=asistente \\
  --env TAKANA_CLAVE_ARCHIVO=/home/yo/.takana-clave \\
  -- takana-mcp

# En un servidor
claude mcp add --transport http takana https://mcp.ejemplo.com/mcp \\
  --header "Authorization: Bearer EL_TOKEN"` },
  { n: 'Claude Desktop', donde: 'claude_desktop_config.json', codigo: local },
  { n: 'Antigravity', probado: 'por stdio', donde: '~/.gemini/config/mcp_config.json, o .agents/mcp_config.json en el proyecto. Por HTTP, la dirección va en serverUrl.', codigo: local },
  { n: 'OpenCode', probado: 'por HTTP', donde: 'opencode.json', codigo: `{
  "mcp": {
    "takana": {
      "type": "remote",
      "url": "https://mcp.ejemplo.com/mcp",
      "headers": { "Authorization": "Bearer {env:TAKANA_MCP_TOKEN}" },
      "enabled": true
    }
  }
}` },
  { n: 'Cursor', donde: '~/.cursor/mcp.json', codigo: `{
  "mcpServers": {
    "takana": {
      "url": "https://mcp.ejemplo.com/mcp",
      "headers": { "Authorization": "Bearer \${env:TAKANA_MCP_TOKEN}" }
    }
  }
}` },
  { n: 'VS Code', donde: '.vscode/mcp.json. Pide el token la primera vez y no queda escrito.', codigo: `{
  "inputs": [
    { "id": "takana", "type": "promptString", "description": "Token del MCP", "password": true }
  ],
  "servers": {
    "takana": {
      "type": "http",
      "url": "https://mcp.ejemplo.com/mcp",
      "headers": { "Authorization": "Bearer \${input:takana}" }
    }
  }
}` },
  { n: 'Codex', donde: '~/.codex/config.toml', codigo: `[mcp_servers.takana]
url = "https://mcp.ejemplo.com/mcp"
bearer_token_env_var = "TAKANA_MCP_TOKEN"` },
  { n: 'Python', probado: 'por HTTP', donde: 'Con el paquete mcp, desde tu propio código.', codigo: `import asyncio, httpx
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

async def main():
    acceso = {"Authorization": "Bearer EL_TOKEN"}
    async with httpx.AsyncClient(headers=acceso) as http:
        pos = streamable_http_client("https://mcp.ejemplo.com/mcp", http_client=http)
        async with Client(pos) as c:
            r = await c.call_tool("estado_del_negocio", {})
            print(r.content[0].text)

asyncio.run(main())` },
];
