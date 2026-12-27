// MCP transport (official SDK). Business rules stay in server.js; this only types and exposes them.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');

const toZod = s => {
  if (s.anyOf) return toZod(s.anyOf[0]).nullable();
  if (s.type === 'array') return z.array(toZod(s.items));
  if (s.type === 'object') return z.object(Object.fromEntries(Object.entries(s.properties).map(([k, v]) =>
    [k, (s.required || []).includes(k) ? toZod(v) : toZod(v).optional()])));
  return z[s.type]();
};
const HINTS = {
  q: 'Dish or restaurant name', cuisine: 'e.g. Biryani, Chinese', city: 'Defaults to your profile city',
  max_price: 'Max price per dish, rupees', max_eta: 'Max delivery minutes', min_spice: '1 to 5',
  min_rating: '0 to 5', veg_only: 'Vegetarian dishes only', restaurant_id: 'e.g. R001', dish_id: 'e.g. D0001',
  quantity: '0 to 50', set: 'true replaces the quantity instead of adding', max_total: 'Budget for this order, rupees',
  confirmation_id: 'From preview_order', confirm_high_value: 'true only after the user agrees to a total above ₹2,000',
  order_id: 'Omit for the latest order',
};
const READ_ONLY = ['search_restaurants', 'get_menu', 'view_cart', 'track_order'];

module.exports = async function handleMcp(req, res, body, tools, run) {
  const server = new McpServer({ name: 'twiggy-genie', version: '0.3.0' });
  for (const t of tools) {
    const input = Object.fromEntries(Object.entries(t.inputSchema.properties).map(([k, v]) => {
      let f = toZod(v);
      if (k === 'quantity') f = f.int().min(0).max(50);
      return [k, (t.inputSchema.required.includes(k) ? f : f.optional()).describe(HINTS[k] || k)];
    }));
    server.registerTool(t.name, {
      description: t.description,
      inputSchema: z.object(input).strict(),
      outputSchema: toZod(t.outputSchema),
      annotations: { readOnlyHint: READ_ONLY.includes(t.name), destructiveHint: ['place_order', 'cancel_order'].includes(t.name) },
    }, async args => {
      try {
        const r = await run(t.name, args);
        return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r };
      } catch (e) {
        if (!e.safe) console.error(t.name, e.message);
        return { isError: true, content: [{ type: 'text', text: e.safe ? e.message : 'Tool failed' }] };
      }
    });
  }
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
};
