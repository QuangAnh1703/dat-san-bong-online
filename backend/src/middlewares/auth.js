'use strict';
const jwt = require('jsonwebtoken');
const { AppError } = require('../lib/errors');

/**
 * JWT Middleware - Parse and validate access tokens
 * Attaches req.user with decoded token data
 */

function verifyAccessToken(req, res, next) {
  const authHeader = req.headers.authorization;
  // Chi doc scheme Bearer: webhook ngan hang dung "Authorization: Apikey ..." tren cung header
  const [scheme, token] = (authHeader || '').split(' ');
  if (!/^Bearer$/i.test(scheme)) return next();

  // No token - user is anonymous (may be OK for public endpoints)
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET || 'dev-secret');
    req.user = {
      id: decoded.sub,
      role: decoded.role,
      iat: decoded.iat,
      exp: decoded.exp,
    };
    next();
  } catch (err) {
    // Token het han / sai: coi nhu khach de route cong khai van tra du lieu; route can dang nhap
    // bao dung ma loi nay qua authRequiredError() (frontend dua vao TOKEN_EXPIRED de refresh)
    if (err.name === 'TokenExpiredError') {
      req.authError = new AppError('TOKEN_EXPIRED', { message: 'Access token expired' });
      return next();
    }
    if (err.name === 'JsonWebTokenError') {
      req.authError = new AppError('INVALID_TOKEN', { message: 'Invalid access token' });
      return next();
    }
    next(err);
  }
}

// Loi tra ve khi route bat buoc dang nhap ma khong co req.user
function authRequiredError(req, message = 'Authentication required') {
  return req.authError || new AppError('UNAUTHORIZED', { message });
}

function requireAuthenticated(req, res, next) {
  if (!req.user) return next(authRequiredError(req));
  next();
}

module.exports = { verifyAccessToken, requireAuthenticated, authRequiredError };
