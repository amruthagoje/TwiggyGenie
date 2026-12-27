// Guardrail and protocol tests through the official MCP client.
process.env.DB_FILE = '/tmp/tg-test.json'; require('fs').rmSync(process.env.DB_FILE, { force: true });
const assert = require('assert'), { server, db } = require('./server');
const dishes = require('./data/dishes.json'), restaurants = require('./data/restaurants.json');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
server.listen(0, async () => {
  const base = 'http://localhost:' + server.address().port;
  const connect = async token => {
    const c = new Client({ name: 'test', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { authorization: 'Bearer ' + token } } }));
    await c.listTools();
    return c;
  };
  const user = async (budget = 500) => connect((await (await fetch(base + '/api/eval/token', { method: 'POST', body: JSON.stringify({ diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget }) })).json()).token);
  const run = (c, name, args = {}) => c.callTool({ name, arguments: args });
  const ok = async (...a) => { const r = await run(...a); assert(!r.isError, r.content[0].text); return r.structuredContent; };
  const no = async (why, ...a) => { const r = await run(...a); assert(r.isError, why); };
  try {
    await assert.rejects(connect('bad'));
    const a = await user(), b = await user(), rich = await user(100000);
    const { tools } = await a.listTools();
    assert.equal(tools.length, 8); assert(tools.every(t => t.inputSchema && t.outputSchema));
    const found = (await ok(a, 'search_restaurants', { max_price: 250 })).restaurants;
    assert(found.every(r => r.dishes.every(d => d.veg_type === 'veg' && !d.allergens.includes('peanut'))));
    const rid = found[0].id, dish = found[0].dishes[0].id;
    await ok(a, 'get_menu', { restaurant_id: rid });
    await no('meat', a, 'add_to_cart', { dish_id: dishes.find(d => d.restaurant_id === rid && d.veg_type === 'nonveg').id });
    await no('extra argument', a, 'view_cart', { user_id: 'x' });
    await ok(a, 'add_to_cart', { dish_id: dish });
    assert.equal((await ok(b, 'view_cart')).items.length, 0);
    let cid = (await ok(a, 'preview_order')).confirmation_id;
    await no('unknown id', a, 'place_order', { confirmation_id: 'cf_nope' });
    await no('cross-user', b, 'place_order', { confirmation_id: cid });
    db.confirms[cid].exp = 0; await no('expired', a, 'place_order', { confirmation_id: cid });
    cid = (await ok(a, 'preview_order')).confirmation_id;
    const d = dishes.find(x => x.id === dish), r = restaurants.find(x => x.id === rid);
    d.price += 1; await no('price change', a, 'place_order', { confirmation_id: cid }); d.price -= 1;
    r.is_open = false; await no('closed', a, 'place_order', { confirmation_id: cid }); r.is_open = true;
    await ok(a, 'add_to_cart', { dish_id: dish }); await no('cart changed', a, 'place_order', { confirmation_id: cid });
    await ok(a, 'add_to_cart', { dish_id: dish, quantity: 1, set: true });
    const order = await ok(a, 'place_order', { confirmation_id: cid });
    await no('reuse', a, 'place_order', { confirmation_id: cid });
    await no('cross-user order', b, 'track_order', { order_id: order.order_id });
    await ok(a, 'track_order'); assert.equal((await ok(a, 'cancel_order')).status, 'CANCELLED');
    await ok(rich, 'add_to_cart', { dish_id: dish, quantity: 20 });
    const big = await ok(rich, 'preview_order');
    assert(big.total > 2000);
    await no('high value', rich, 'place_order', { confirmation_id: big.confirmation_id });
    await ok(rich, 'place_order', { confirmation_id: big.confirmation_id, confirm_high_value: true });
    console.log('All MCP checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; }
  server.close(); server.closeAllConnections();
});
