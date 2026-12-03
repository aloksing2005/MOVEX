/**
 * MOVEX — Authentication & Authorization Test Suite (Phase 2)
 *
 * Runs completely in-memory using Node 22 native test runner:
 * node --test server/tests/auth.test.js
 *
 * Verifies:
 *  - Registration validation rules (name, email, Indian mobile, password complexity)
 *  - Public role immutability (forcing role: 'passenger')
 *  - Login credential checks & deactivation guards
 *  - Token signing & safe user representations
 *  - Auth middleware token parsing, expiration, signature verification & role guards
 */

import { test, describe, before } from 'node:test';
import assert from 'node:assert';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'movex_test_jwt_secret_for_harness_32ch';

let jwt;
let mongoose;
let config;
let AppError;
let authService;
let protect;
let requireRole;
let User;

before(async () => {
  jwt = (await import('jsonwebtoken')).default;
  mongoose = (await import('mongoose')).default;
  ({ config } = await import('../src/config/env.js'));
  ({ AppError } = await import('../src/utils/AppError.js'));
  authService = await import('../src/services/authService.js');
  ({ protect, requireRole } = await import('../src/middleware/authMiddleware.js'));
  User = (await import('../src/models/User.js')).default;
});

describe('1. Registration Input Validation & Business Rules', () => {
  test('1.1 Rejects missing mandatory fields', async () => {
    const invalidPayloads = [
      {},
      { name: 'Alok' },
      { name: 'Alok', email: 'alok@movex.test' },
      { name: 'Alok', email: 'alok@movex.test', phone: '9876543210' },
    ];

    for (const payload of invalidPayloads) {
      await assert.rejects(
        async () => authService.registerUser(payload),
        (err) => err instanceof AppError && err.statusCode === 400
      );
    }
  });

  test('1.2 Rejects name with less than 2 characters', async () => {
    await assert.rejects(
      async () =>
        authService.registerUser({
          name: 'A',
          email: 'valid@movex.test',
          phone: '9876543210',
          password: 'Password123',
        }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('at least 2 characters')
    );
  });

  test('1.3 Rejects malformed email addresses', async () => {
    const invalidEmails = ['plainaddress', '@missingusername.com', 'user@.com', 'user@domain'];
    for (const email of invalidEmails) {
      await assert.rejects(
        async () =>
          authService.registerUser({
            name: 'Valid Name',
            email,
            phone: '9876543210',
            password: 'Password123',
          }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('valid email address')
      );
    }
  });

  test('1.4 Rejects invalid Indian mobile numbers and accepts valid ones', async () => {
    const invalidPhones = ['1234567890', '5987654321', '987654321', '98765432100', 'abcdefghij'];
    for (const phone of invalidPhones) {
      await assert.rejects(
        async () =>
          authService.registerUser({
            name: 'Valid Name',
            email: 'user@movex.test',
            phone,
            password: 'Password123',
          }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('10-digit Indian mobile number')
      );
    }

    const validPhones = ['6123456789', '7890123456', '8901234567', '9876543210'];
    const origFindOne = User.findOne;
    const origCreate = User.create;

    try {
      User.findOne = () => Promise.resolve(null);
      for (const phone of validPhones) {
        let createdRole = null;
        User.create = (doc) => {
          createdRole = doc.role;
          return Promise.resolve({
            _id: new mongoose.Types.ObjectId(),
            ...doc,
            toSafeObject: () => ({ id: '1', name: doc.name, email: doc.email, phone: doc.phone, role: doc.role }),
          });
        };

        const res = await authService.registerUser({
          name: 'Valid User',
          email: `test_${phone}@movex.test`,
          phone,
          password: 'Password123',
        });

        assert.strictEqual(res.user.phone, phone);
        assert.strictEqual(createdRole, 'passenger');
      }
    } finally {
      User.findOne = origFindOne;
      User.create = origCreate;
    }
  });

  test('1.5 Enforces password length and complexity requirements', async () => {
    // Too short (< 8 chars)
    await assert.rejects(
      async () =>
        authService.registerUser({
          name: 'Valid Name',
          email: 'valid@movex.test',
          phone: '9876543210',
          password: 'Pass1',
        }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('at least 8 characters')
    );

    // Only letters (no digits)
    await assert.rejects(
      async () =>
        authService.registerUser({
          name: 'Valid Name',
          email: 'valid@movex.test',
          phone: '9876543210',
          password: 'PasswordOnly',
        }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('at least one letter and one number')
    );

    // Only numbers (no letters)
    await assert.rejects(
      async () =>
        authService.registerUser({
          name: 'Valid Name',
          email: 'valid@movex.test',
          phone: '9876543210',
          password: '1234567890',
        }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('at least one letter and one number')
    );

    // Password mismatch with confirmPassword
    await assert.rejects(
      async () =>
        authService.registerUser({
          name: 'Valid Name',
          email: 'valid@movex.test',
          phone: '9876543210',
          password: 'Password123',
          confirmPassword: 'DifferentPassword123',
        }),
      (err) => err instanceof AppError && err.statusCode === 400 && err.message.includes('Passwords do not match')
    );
  });

  test('1.6 Prevents duplicate email registrations with HTTP 409', async () => {
    const origFindOne = User.findOne;
    User.findOne = () => Promise.resolve({ _id: new mongoose.Types.ObjectId(), email: 'existing@movex.test' });

    try {
      await assert.rejects(
        async () =>
          authService.registerUser({
            name: 'Duplicate User',
            email: 'existing@movex.test',
            phone: '9876543210',
            password: 'Password123',
          }),
        (err) => err instanceof AppError && err.statusCode === 409 && err.message.includes('already exists')
      );
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('1.7 Strict role immutability: public registration always forces role = passenger', async () => {
    const origFindOne = User.findOne;
    const origCreate = User.create;

    let capturedCreatePayload = null;
    User.findOne = () => Promise.resolve(null);
    User.create = (doc) => {
      capturedCreatePayload = doc;
      return Promise.resolve({
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        toSafeObject: () => ({ id: '1', ...doc }),
      });
    };

    try {
      // Attempting privilege escalation by passing role: 'admin'
      const res = await authService.registerUser({
        name: 'Escalation Attempt',
        email: 'attacker@movex.test',
        phone: '9876543210',
        password: 'Password123',
        role: 'admin',
      });

      assert.strictEqual(capturedCreatePayload.role, 'passenger');
      assert.strictEqual(res.user.role, 'passenger');
    } finally {
      User.findOne = origFindOne;
      User.create = origCreate;
    }
  });
});

describe('2. Login Credential Verification & Security Boundaries', () => {
  test('2.1 Rejects empty or missing login credentials with HTTP 400', async () => {
    await assert.rejects(
      async () => authService.loginUser({}),
      (err) => err instanceof AppError && err.statusCode === 400
    );
    await assert.rejects(
      async () => authService.loginUser({ email: 'user@movex.test' }),
      (err) => err instanceof AppError && err.statusCode === 400
    );
  });

  test('2.2 Generic error for non-existent user (anti-enumeration)', async () => {
    const origFindOne = User.findOne;
    User.findOne = () => ({
      select: () => Promise.resolve(null),
    });

    try {
      await assert.rejects(
        async () => authService.loginUser({ email: 'unknown@movex.test', password: 'Password123' }),
        (err) => err instanceof AppError && err.statusCode === 401 && err.message === 'Invalid email or password.'
      );
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('2.3 Generic error for wrong password (anti-enumeration)', async () => {
    const origFindOne = User.findOne;
    const mockUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'user@movex.test',
      comparePassword: () => Promise.resolve(false),
    };

    User.findOne = () => ({
      select: () => Promise.resolve(mockUser),
    });

    try {
      await assert.rejects(
        async () => authService.loginUser({ email: 'user@movex.test', password: 'WrongPassword123' }),
        (err) => err instanceof AppError && err.statusCode === 401 && err.message === 'Invalid email or password.'
      );
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('2.4 Blocks deactivated accounts with HTTP 403', async () => {
    const origFindOne = User.findOne;
    const mockUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'deactivated@movex.test',
      isActive: false,
      comparePassword: () => Promise.resolve(true),
    };

    User.findOne = () => ({
      select: () => Promise.resolve(mockUser),
    });

    try {
      await assert.rejects(
        async () => authService.loginUser({ email: 'deactivated@movex.test', password: 'Password123' }),
        (err) => err instanceof AppError && err.statusCode === 403 && err.message.includes('deactivated')
      );
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('2.5 Successful login returns signed JWT and safe user object', async () => {
    const origFindOne = User.findOne;
    const mockUserId = new mongoose.Types.ObjectId();
    const mockUser = {
      _id: mockUserId,
      name: 'Valid Passenger',
      email: 'passenger@movex.test',
      phone: '9876543210',
      role: 'passenger',
      isActive: true,
      comparePassword: () => Promise.resolve(true),
      toSafeObject: () => ({
        id: mockUserId,
        name: 'Valid Passenger',
        email: 'passenger@movex.test',
        phone: '9876543210',
        role: 'passenger',
        isActive: true,
      }),
    };

    User.findOne = () => ({
      select: () => Promise.resolve(mockUser),
    });

    try {
      const res = await authService.loginUser({ email: 'passenger@movex.test', password: 'Password123' });
      assert.ok(res.token, 'Token returned');
      assert.strictEqual(res.user.id.toString(), mockUserId.toString());
      assert.strictEqual(res.user.role, 'passenger');
      assert.strictEqual(res.user.password, undefined);

      // Verify token signature and contents
      const decoded = jwt.verify(res.token, config.jwtSecret);
      assert.strictEqual(decoded.id.toString(), mockUserId.toString());
      assert.strictEqual(decoded.role, 'passenger');
    } finally {
      User.findOne = origFindOne;
    }
  });
});

describe('3. Auth Middleware & Route Security Guards', () => {
  test('3.1 protect rejects missing Authorization header with ERR_AUTH_REQUIRED (HTTP 401)', async () => {
    let caughtErr = null;
    await protect({ headers: {} }, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 401);
    assert.strictEqual(caughtErr.code, 'ERR_AUTH_REQUIRED');
  });

  test('3.2 protect rejects non-Bearer token format with ERR_AUTH_REQUIRED (HTTP 401)', async () => {
    let caughtErr = null;
    await protect({ headers: { authorization: 'Basic dXNlcjpwYXNz' } }, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 401);
    assert.strictEqual(caughtErr.code, 'ERR_AUTH_REQUIRED');
  });

  test('3.3 protect rejects malformed or tampered token with ERR_INVALID_TOKEN (HTTP 401)', async () => {
    let caughtErr = null;
    await protect({ headers: { authorization: 'Bearer invalid.tampered.token' } }, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 401);
    assert.strictEqual(caughtErr.code, 'ERR_INVALID_TOKEN');
  });

  test('3.4 protect rejects expired token with ERR_TOKEN_EXPIRED (HTTP 401)', async () => {
    const expiredToken = jwt.sign({ id: 'user_123', role: 'passenger' }, config.jwtSecret, { expiresIn: '-1s' });

    let caughtErr = null;
    await protect({ headers: { authorization: `Bearer ${expiredToken}` } }, {}, (err) => {
      caughtErr = err;
    });

    assert.ok(caughtErr instanceof AppError);
    assert.strictEqual(caughtErr.statusCode, 401);
    assert.strictEqual(caughtErr.code, 'ERR_TOKEN_EXPIRED');
  });

  test('3.5 protect sets req.user for valid token', async () => {
    const validToken = jwt.sign({ id: 'user_456', role: 'driver' }, config.jwtSecret, { expiresIn: '1h' });

    const mockReq = { headers: { authorization: `Bearer ${validToken}` } };
    let calledNext = false;
    await protect(mockReq, {}, (err) => {
      assert.ifError(err);
      calledNext = true;
    });

    assert.ok(calledNext);
    assert.strictEqual(mockReq.user.id, 'user_456');
    assert.strictEqual(mockReq.user.role, 'driver');
  });

  test('3.6 requireRole allows authorized role and rejects unauthorized role with ERR_FORBIDDEN_ROLE (HTTP 403)', () => {
    const adminGuard = requireRole('admin');

    // Passenger attempting admin action -> rejected
    let passErr = null;
    adminGuard({ user: { id: 'u1', role: 'passenger' } }, {}, (err) => {
      passErr = err;
    });
    assert.ok(passErr instanceof AppError);
    assert.strictEqual(passErr.statusCode, 403);
    assert.strictEqual(passErr.code, 'ERR_FORBIDDEN_ROLE');

    // Driver attempting admin action -> rejected
    let driverErr = null;
    adminGuard({ user: { id: 'u2', role: 'driver' } }, {}, (err) => {
      driverErr = err;
    });
    assert.ok(driverErr instanceof AppError);
    assert.strictEqual(driverErr.statusCode, 403);
    assert.strictEqual(driverErr.code, 'ERR_FORBIDDEN_ROLE');

    // Admin attempting admin action -> allowed
    let adminPassed = false;
    adminGuard({ user: { id: 'u3', role: 'admin' } }, {}, (err) => {
      assert.ifError(err);
      adminPassed = true;
    });
    assert.ok(adminPassed);
  });
});

describe('4. Authorized Admin Email Restriction & Shorthand Normalization', () => {
  test('4.1 Normalizes aloksingh10082005@gmail shorthand and allows authorized admin login', async () => {
    const origFindOne = User.findOne;
    const mockAdminId = new mongoose.Types.ObjectId();
    let queriedEmail = null;

    const mockAdmin = {
      _id: mockAdminId,
      name: 'Alok Singh',
      email: 'aloksingh10082005@gmail.com',
      phone: '9876543210',
      role: 'admin',
      isActive: true,
      comparePassword: () => Promise.resolve(true),
      toSafeObject: () => ({
        id: mockAdminId,
        name: 'Alok Singh',
        email: 'aloksingh10082005@gmail.com',
        phone: '9876543210',
        role: 'admin',
        isActive: true,
      }),
    };

    User.findOne = (query) => {
      queriedEmail = query.email;
      return {
        select: () => Promise.resolve(mockAdmin),
      };
    };

    try {
      const res = await authService.loginUser({
        email: 'aloksingh10082005@gmail',
        password: 'TestPassword123',
      });
      assert.strictEqual(queriedEmail, 'aloksingh10082005@gmail.com');
      assert.strictEqual(res.user.role, 'admin');
      assert.strictEqual(res.user.email, 'aloksingh10082005@gmail.com');
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('4.2 Rejects unauthorized admin accounts with ERR_ADMIN_EMAIL_RESTRICTED (HTTP 403)', async () => {
    const origFindOne = User.findOne;
    const mockUnauthorizedAdmin = {
      _id: new mongoose.Types.ObjectId(),
      name: 'Unauthorized Admin',
      email: 'otheradmin@movex.test',
      phone: '9876543210',
      role: 'admin',
      isActive: true,
      comparePassword: () => Promise.resolve(true),
    };

    User.findOne = () => ({
      select: () => Promise.resolve(mockUnauthorizedAdmin),
    });

    try {
      await assert.rejects(
        async () =>
          authService.loginUser({
            email: 'otheradmin@movex.test',
            password: 'TestPassword123',
          }),
        (err) =>
          err instanceof AppError &&
          err.statusCode === 403 &&
          err.code === 'ERR_ADMIN_EMAIL_RESTRICTED'
      );
    } finally {
      User.findOne = origFindOne;
    }
  });
});

describe('5. Forgot Password & Password Reset Flow', () => {
  test('5.1 requestPasswordReset rejects authorized admin email with ERR_ADMIN_RESET_FORBIDDEN (HTTP 403)', async () => {
    await assert.rejects(
      async () => authService.requestPasswordReset({ email: 'aloksingh10082005@gmail' }),
      (err) =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.code === 'ERR_ADMIN_RESET_FORBIDDEN'
    );
  });

  test('5.2 requestPasswordReset returns generic anti-enumeration response for unknown email', async () => {
    const origFindOne = User.findOne;
    User.findOne = () => ({ select: () => Promise.resolve(null) });
    try {
      const res = await authService.requestPasswordReset({ email: 'missing@movex.test' });
      assert.match(res.message, /if an account matches/i);
      assert.strictEqual(res.demoResetCode, undefined);
    } finally {
      User.findOne = origFindOne;
    }
  });

  test('5.3 requestPasswordReset and resetPassword complete end-to-end for non-admin user', async () => {
    const origFindOne = User.findOne;
    const mockUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'rider@movex.test',
      role: 'passenger',
      isActive: true,
      password: 'OldPassword1',
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      async save() {
        return this;
      },
    };

    User.findOne = () => ({
      select: () => Promise.resolve(mockUser),
    });

    try {
      const reqRes = await authService.requestPasswordReset({ email: 'rider@movex.test' });
      assert.ok(reqRes.demoResetCode, 'Expected 6-digit code in test environment');
      assert.ok(mockUser.passwordResetTokenHash);

      await assert.rejects(
        async () =>
          authService.resetPassword({
            email: 'rider@movex.test',
            resetCode: '000000',
            newPassword: 'NewPassword2',
            confirmPassword: 'NewPassword2',
          }),
        (err) => err instanceof AppError && err.statusCode === 400 && err.code === 'ERR_INVALID_RESET_CODE'
      );

      const resetRes = await authService.resetPassword({
        email: 'rider@movex.test',
        resetCode: reqRes.demoResetCode,
        newPassword: 'NewPassword2',
        confirmPassword: 'NewPassword2',
      });
      assert.match(resetRes.message, /updated successfully/i);
      assert.strictEqual(mockUser.password, 'NewPassword2');
      assert.strictEqual(mockUser.passwordResetTokenHash, null);
      assert.strictEqual(mockUser.passwordResetExpiresAt, null);
    } finally {
      User.findOne = origFindOne;
    }
  });
});
