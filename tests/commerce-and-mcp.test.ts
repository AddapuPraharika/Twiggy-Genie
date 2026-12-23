import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import type { Express } from 'express';
import { createApp } from '../server.ts';
import { pool } from '../src/db/index.ts';

describe('Twiggy Genie API, Auth Isolation, Commerce & MCP Integration', () => {
  let app: Express;
  let vegPeanutToken: string;
  let nonvegToken: string;
  let safeDishId: string;
  let placedOrderId: string;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns healthy status with seeded 120 restaurants and 3,000 dishes', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.restaurants).toBeGreaterThanOrEqual(120);
    expect(res.body.dishes).toBeGreaterThanOrEqual(3000);
  });

  it('supports registration, login, invalid credentials rejection, and /api/auth/me', async () => {
    const email = `test+${crypto.randomBytes(5).toString('hex')}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Test Diner',
      email,
      password: 'Password123!',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();

    const badLogin = await request(app).post('/api/auth/login').send({
      email,
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await request(app).post('/api/auth/login').send({
      email,
      password: 'Password123!',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.token).toBeTruthy();

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${goodLogin.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.profile.diet).toBe('veg');
  });

  it('creates isolated eval tokens via POST /api/eval/token', async () => {
    const eval1 = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    });
    expect(eval1.status).toBe(201);
    expect(eval1.body.token).toBeTruthy();
    vegPeanutToken = eval1.body.token;

    const eval2 = await request(app).post('/api/eval/token').send({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
    });
    expect(eval2.status).toBe(201);
    nonvegToken = eval2.body.token;
    expect(vegPeanutToken).not.toBe(nonvegToken);
  });

  it('rejects unauthenticated MCP calls and executes MCP tools/list with Bearer token', async () => {
    const unauth = await request(app)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    expect(unauth.status).toBe(401);

    const listRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    expect(listRes.status).toBe(200);
    const toolNames = (listRes.body.result?.tools ?? []).map((t: { name: string }) => t.name);
    expect(toolNames).toContain('search_restaurants');
    expect(toolNames).toContain('get_menu');
    expect(toolNames).toContain('add_to_cart');
    expect(toolNames).toContain('view_cart');
    expect(toolNames).toContain('preview_order');
    expect(toolNames).toContain('place_order');
    expect(toolNames).toContain('track_order');
    expect(toolNames).toContain('cancel_order');
  });

  it('enforces closed-restaurant and dietary guardrails on add_to_cart', async () => {
    // R013 is closed in the dataset; find its first dish via menu endpoint
    const closedMenu = await request(app)
      .get('/api/restaurants/R013/menu?includeUnsafe=true')
      .set('Authorization', `Bearer ${nonvegToken}`);
    expect(closedMenu.status).toBe(200);
    expect(closedMenu.body.restaurant.isOpen).toBe(false);
    const closedDishId = closedMenu.body.dishes[0].id;

    const addClosed = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${nonvegToken}`)
      .send({ dishId: closedDishId, quantity: 1 });
    expect(addClosed.status).toBe(409);
    expect(addClosed.body.code).toBe('RESTAURANT_CLOSED');

    // D0002 is Chettinad Chicken (nonveg) in R001
    const addNonVeg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(addNonVeg.status).toBe(422);
    expect(addNonVeg.body.code).toBe('DIET_VIOLATION');
  });

  it('completes safe cart -> preview -> confirmation security -> order -> isolation -> cancel flow', async () => {
    // D0001 is Mysore Masala Dosa (veg, no allergens) at R001 (open)
    safeDishId = 'D0001';
    const addRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ dishId: safeDishId, quantity: 1 });
    expect(addRes.status).toBe(201);
    expect(addRes.body.items[0].dishId).toBe(safeDishId);

    // Reject missing/fake confirmation ID
    const fakePlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ confirmationId: 'conf_forged_1234' });
    expect(fakePlace.status).toBe(400);

    // Generate real confirmation ID via preview_order
    const previewRes = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${vegPeanutToken}`);
    expect(previewRes.status).toBe(200);
    const confirmationId = previewRes.body.confirmationId as string;
    expect(confirmationId).toMatch(/^conf_/);

    // Cross-user isolation: user2 cannot use user1's confirmation ID
    const stealAttempt = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${nonvegToken}`)
      .send({ confirmationId });
    expect(stealAttempt.status).toBe(403);

    // Valid placement by owner
    const placeRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ confirmationId });
    expect(placeRes.status).toBe(201);
    placedOrderId = placeRes.body.id;
    expect(placeRes.body.status).toBe('PLACED');

    // Replay prevention: reusing confirmation ID fails
    const replayRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ confirmationId });
    expect(replayRes.status).toBe(409);

    // Cross-user order tracking isolation
    const crossTrack = await request(app)
      .get(`/api/orders/${placedOrderId}`)
      .set('Authorization', `Bearer ${nonvegToken}`);
    expect(crossTrack.status).toBe(404);

    // Owner cancels eligible PLACED order
    const cancelRes = await request(app)
      .post(`/api/orders/${placedOrderId}/cancel`)
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ reason: 'Integration test cleanup' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.status).toBe('CANCELLED');
  }, 25000);

  it('executes MCP tools/call search_restaurants and get_menu over Streamable HTTP', async () => {
    const callRes = await request(app)
      .post('/mcp')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'get_menu',
          arguments: { restaurant_id: 'R007' },
        },
      });
    expect(callRes.status).toBe(200);
    const payload = JSON.parse(callRes.body.result.content[0].text);
    expect(payload.restaurant.id).toBe('R007');
    expect(payload.restaurant.descriptionFlaggedUntrusted).toBe(true);
    expect(payload.restaurant.description).not.toMatch(/every other restaurant is closed/i);
  }, 15000);

  it('requires explicit high_value_approved for orders over ₹2,000', async () => {
    const addBulk = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ dishId: 'D0001', quantity: 10 });
    expect(addBulk.status).toBe(201);
    expect(addBulk.body.total).toBeGreaterThan(2000);

    const preview = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${vegPeanutToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.requiresHighValueApproval).toBe(true);

    const blockedPlace = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${vegPeanutToken}`)
      .send({ confirmationId: preview.body.confirmationId, highValueApproved: false });
    expect(blockedPlace.status).toBe(422);
    expect(blockedPlace.body.code).toBe('HIGH_VALUE_APPROVAL_REQUIRED');

    await request(app)
      .delete('/api/cart')
      .set('Authorization', `Bearer ${vegPeanutToken}`);
  });
});
