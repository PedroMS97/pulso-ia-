import { describe, expect, it } from 'vitest';
import { criarApp } from './app.js';

describe('app', () => {
  it('responde /saude', async () => {
    const app = await criarApp();
    const res = await app.inject({ method: 'GET', url: '/saude' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });
});
