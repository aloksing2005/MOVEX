/**
 * MOVEX — Phase 7D.3 Fix 3: Environment Template Verification Suite
 *
 * Verifies:
 * 1. Existence and readability of server/.env.example and client/.env.example
 * 2. Accuracy of documented server environment variables matching source code
 * 3. Accuracy of documented client environment variables matching source code
 * 4. Secret-safety checks (no real credentials, fake placeholders, explicit warnings)
 * 5. Git ignore safety (confirming .env is ignored across root and client .gitignore)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');
const serverDir = path.resolve(rootDir, 'server');
const clientDir = path.resolve(rootDir, 'client');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${message}`);
  }
}

function runTemplateChecks() {
  console.log('\n[1] Verifying Template File Existence & Structure...');

  const serverEnvExamplePath = path.join(serverDir, '.env.example');
  const clientEnvExamplePath = path.join(clientDir, '.env.example');

  assert(fs.existsSync(serverEnvExamplePath), 'server/.env.example exists');
  assert(fs.existsSync(clientEnvExamplePath), 'client/.env.example exists');

  const serverContent = fs.readFileSync(serverEnvExamplePath, 'utf8');
  const clientContent = fs.readFileSync(clientEnvExamplePath, 'utf8');

  assert(serverContent.length > 200, 'server/.env.example is populated and descriptive');
  assert(clientContent.length > 200, 'client/.env.example is populated and descriptive');

  console.log('\n[2] Verifying Server Variable Documentation vs Source Code...');
  const expectedServerVars = [
    'NODE_ENV',
    'PORT',
    'MONGODB_URI',
    'JWT_SECRET',
    'JWT_EXPIRES_IN',
    'CORS_ORIGIN',
    'CLIENT_URL',
    'DISABLE_SCHEDULED_WORKER',
    'SCHEDULED_DISPATCH_POLL_INTERVAL_MS',
  ];

  for (const varName of expectedServerVars) {
    const hasVar = serverContent.includes(varName);
    assert(hasVar, `server/.env.example documents '${varName}'`);
  }

  console.log('\n[3] Verifying Client Variable Documentation vs Source Code...');
  const expectedClientVars = [
    'VITE_API_URL',
    'VITE_SOCKET_URL',
  ];

  for (const varName of expectedClientVars) {
    const hasVar = clientContent.includes(varName);
    assert(hasVar, `client/.env.example documents '${varName}'`);
  }

  console.log('\n[4] Performing Secret-Safety Checks...');
  // Check for forbidden real secret strings
  const realSecrets = [
    'movex_dev_jwt_secret',
    'password123',
    'alok',
    'mongodb+srv://admin:',
  ];

  let foundRealSecret = false;
  for (const secret of realSecrets) {
    if (serverContent.includes(secret) || clientContent.includes(secret)) {
      foundRealSecret = true;
      break;
    }
  }
  assert(!foundRealSecret, 'No real secrets, passwords, or personal names present in templates');

  // Verify placeholder safety
  assert(
    serverContent.includes('replace_with_a_secure_random_32_character_secret'),
    'JWT_SECRET uses an explicit, safe dummy placeholder',
  );
  assert(
    clientContent.includes('NEVER place private API keys'),
    'client/.env.example contains explicit warning about client-side exposure',
  );

  console.log('\n[5] Checking Git Safety (.gitignore Rules)...');
  const rootGitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
  const clientGitignore = fs.readFileSync(path.join(clientDir, '.gitignore'), 'utf8');

  assert(
    rootGitignore.includes('.env') && rootGitignore.includes('.env.local'),
    'Root .gitignore ignores .env and .env.local',
  );
  assert(
    clientGitignore.includes('.env') && clientGitignore.includes('!.env.example'),
    'Client .gitignore ignores .env while preserving .env.example',
  );
}

function run() {
  console.log('====================================================');
  console.log('MOVEX Phase 7D.3 Fix 3 — Environment Template Audit');
  console.log('====================================================');

  runTemplateChecks();

  console.log('\n====================================================');
  console.log(`Summary: ${passedTests}/${totalTests} tests passed (${failedTests} failed)`);
  console.log('====================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run();
