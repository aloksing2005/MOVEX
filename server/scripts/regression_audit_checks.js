/**
 * Phase 8.53 Safe Read-Only Regression Audit Script
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'https://movex-backend-staging.onrender.com';

async function runRegressionAudit() {
  console.log('--- 1. Testing Live CORS Headers ---');
  const corsOrigin = 'https://movex-frontend-nine.vercel.app';
  const corsRes = await fetch(`${BASE_URL}/api/health`, {
    headers: { Origin: corsOrigin }
  });
  console.log('Status:', corsRes.status);
  console.log('Access-Control-Allow-Origin:', corsRes.headers.get('access-control-allow-origin'));
  console.log('Access-Control-Allow-Credentials:', corsRes.headers.get('access-control-allow-credentials'));

  console.log('\n--- 2. Testing Unauthenticated Protected Endpoints ---');
  const protectedEndpoints = [
    { method: 'GET', path: '/api/auth/me' },
    { method: 'GET', path: '/api/driver/profile' },
    { method: 'GET', path: '/api/driver/rides/available' },
    { method: 'POST', path: '/api/driver/rides/6ad5059970da28e2ad0ebbd6/accept' },
    { method: 'PATCH', path: '/api/driver/rides/6ad5059970da28e2ad0ebbd6/status' },
    { method: 'POST', path: '/api/rides' },
  ];

  for (const ep of protectedEndpoints) {
    const res = await fetch(`${BASE_URL}${ep.path}`, {
      method: ep.method,
      headers: { 'Content-Type': 'application/json' },
      body: ep.method !== 'GET' ? JSON.stringify({}) : undefined
    });
    const data = await res.json().catch(() => ({}));
    console.log(`${ep.method} ${ep.path} -> HTTP ${res.status}: ${data.message || data.error || JSON.stringify(data)}`);
  }

  console.log('\n--- 3. Testing Invalid / Malformed / Expired Tokens ---');
  const invalidTokens = [
    { name: 'Malformed Token', token: 'invalid.token.structure' },
    { name: 'Random JWT', token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDcSemACt8x4iTMCda8Yhe3iZaWbvV5XKSTbuAn0M' }
  ];

  for (const item of invalidTokens) {
    const res = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${item.token}` }
    });
    const data = await res.json().catch(() => ({}));
    console.log(`${item.name} -> HTTP ${res.status}: ${data.message || data.error || JSON.stringify(data)}`);
  }
}

runRegressionAudit().catch(console.error);
