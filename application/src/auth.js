'use strict';

// Authentification : comptes de config/users.json (mots de passe hachés bcrypt),
// session côté serveur (express-session, cookie httpOnly).
// Le rôle et l'identité Fabric de chaque requête viennent UNIQUEMENT de la session.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const config = require('./config');

const USERS_FILE = process.env.USERS_FILE || path.resolve(__dirname, '..', 'config', 'users.json');

function loadUsers() {
  const { users } = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  for (const u of users) {
    if (!u.username || !/^\$2[aby]\$\d{2}\$/.test(u.passwordHash || '')) {
      throw new Error(`Compte invalide dans ${USERS_FILE} : hash bcrypt manquant pour « ${u.username} ».`);
    }
    if (!config.roles[u.role]) throw new Error(`Rôle inconnu pour « ${u.username} » : ${u.role}`);
    if (u.role === 'client' && !u.clientId) throw new Error(`clientId manquant pour « ${u.username} ».`);
  }
  return users;
}

const USERS = loadUsers();

// Hash factice : la vérification prend le même temps, que le compte existe ou non.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

/** Renvoie le compte si l'identifiant et le mot de passe sont corrects, sinon null. */
async function verify(username, password) {
  const user = USERS.find((u) => u.username === String(username || '').trim().toLowerCase());
  const ok = await bcrypt.compare(String(password || ''), user ? user.passwordHash : DUMMY_HASH);
  return ok && user ? user : null;
}

/** Données publiques du compte, stockées dans la session et renvoyées au navigateur. */
function publicUser(u) {
  const org = config.roles[u.role];
  return {
    username: u.username,
    role: u.role,
    nom: u.nom,
    ville: u.ville || null,
    clientId: u.role === 'client' ? u.clientId : null,
    mspId: org.mspId,
  };
}

function sessionMiddleware() {
  // Sans SESSION_SECRET, un secret aléatoire est tiré au démarrage :
  // les sessions sont alors perdues à chaque redémarrage de l'API.
  const secret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  return session({
    name: 'rentchain.sid',
    secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 8 * 60 * 60 * 1000, // 8 h d'inactivité
    },
  });
}

/** Refuse toute requête sans session (401). */
function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'Authentification requise : connectez-vous.' });
}

/** Réserve une route à un rôle (403 sinon). */
function requireRole(role) {
  return (req, res, next) => {
    if (req.session.user.role === role) return next();
    return res.status(403).json({ error: 'Accès refusé : cette opération est réservée à l\'agence.' });
  };
}

module.exports = { verify, publicUser, sessionMiddleware, requireAuth, requireRole };
