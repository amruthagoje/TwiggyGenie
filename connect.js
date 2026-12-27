// Creates a test user on the running server and prints ready-to-paste client settings.
const base = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
(async () => {
  const [city = 'Pune', diet = 'veg'] = process.argv.slice(2);
  const res = await fetch(base + '/api/eval/token', { method: 'POST', body: JSON.stringify({ diet, allergens: ['peanuts'], city, budget: 500 }) });
  const { token, error } = await res.json();
  if (!token) throw new Error(error);
  const url = base + '/mcp', auth = `Authorization: Bearer ${token}`;
  console.log(`Token: ${token}\n\nCursor (~/.cursor/mcp.json):\n${JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: 'Bearer ' + token } } } }, null, 2)}`);
  console.log(`\nClaude Desktop (claude_desktop_config.json):\n${JSON.stringify({ mcpServers: { twiggy: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${AUTH_HEADER}'], env: { AUTH_HEADER: 'Bearer ' + token } } } }, null, 2)}`);
  console.log(`\nInspector: npx @modelcontextprotocol/inspector\n  Transport: Streamable HTTP, URL: ${url}, header ${auth}`);
})().catch(e => { console.error('Is the server running? ' + e.message); process.exit(1); });
