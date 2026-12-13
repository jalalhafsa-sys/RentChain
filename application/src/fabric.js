'use strict';

// Connexions Fabric Gateway : une par rôle (Agence = Org1, Client = Org2).
// Les écritures passent par submitTransaction (endossement Org1 ET Org2 géré
// par le peer Gateway, puis attente du commit), les lectures par evaluateTransaction.

const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');
const config = require('./config');

const decoder = new TextDecoder();
const connections = new Map(); // rôle -> { client, gateway, contract }

async function firstFile(dir) {
  const files = await fs.readdir(dir);
  if (files.length === 0) throw new Error(`aucun fichier dans ${dir}`);
  return fs.readFile(path.join(dir, files[0]));
}

async function open(role) {
  const org = config.roles[role];
  if (!org) throw new Error(`rôle inconnu : ${role}`);

  const tlsRootCert = await fs.readFile(org.tlsCertPath);
  const client = new grpc.Client(org.peerEndpoint, grpc.credentials.createSsl(tlsRootCert), {
    'grpc.ssl_target_name_override': org.peerHostAlias,
  });

  const credentials = await firstFile(org.certDir);
  const privateKey = crypto.createPrivateKey(await firstFile(org.keyDir));

  const gateway = connect({
    client,
    identity: { mspId: org.mspId, credentials },
    signer: signers.newPrivateKeySigner(privateKey),
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + 10_000 }),
    endorseOptions: () => ({ deadline: Date.now() + 30_000 }),
    submitOptions: () => ({ deadline: Date.now() + 10_000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60_000 }),
  });
  const contract = gateway.getNetwork(config.channel).getContract(config.chaincode);
  return { client, gateway, contract };
}

async function contractFor(role) {
  if (!connections.has(role)) {
    connections.set(role, open(role).catch((err) => {
      connections.delete(role); // nouvelle tentative au prochain appel
      throw err;
    }));
  }
  return (await connections.get(role)).contract;
}

function parse(bytes) {
  const text = decoder.decode(bytes);
  return text ? JSON.parse(text) : null;
}

/** Lecture (n'écrit rien dans le registre). */
async function evaluate(role, fn, ...args) {
  const contract = await contractFor(role);
  return parse(await contract.evaluateTransaction(fn, ...args.map(String)));
}

/** Écriture : endossement, envoi à l'orderer et attente du commit. */
async function submit(role, fn, ...args) {
  const contract = await contractFor(role);
  return parse(await contract.submitTransaction(fn, ...args.map(String)));
}

function close() {
  for (const pending of connections.values()) {
    pending.then(({ gateway, client }) => { gateway.close(); client.close(); }).catch(() => {});
  }
  connections.clear();
}

// ---------- Erreurs ----------

/**
 * Convertit une erreur Fabric en { status, message } lisible.
 * Le message métier du chaincode (en français) est extrait de
 * « chaincode response 500, <message> ».
 */
function describeError(err) {
  const texts = [err && err.message, ...((err && err.details) || []).map((d) => d.message)]
    .filter(Boolean);
  for (const t of texts) {
    const m = /chaincode response \d+, ([\s\S]*)$/.exec(t);
    if (m) return { status: 400, message: m[1].trim() };
  }
  const raw = texts.join(' | ');
  if (err && err.code === 'ENOENT') {
    return { status: 503, message: 'Certificats Fabric introuvables : le réseau est-il démarré (network/start.sh) ?' };
  }
  if (err && (err.code === 14 || /UNAVAILABLE|ECONNREFUSED/.test(raw))) {
    return { status: 503, message: 'Réseau Fabric injoignable : vérifiez que les peers sont démarrés.' };
  }
  if (/MVCC_READ_CONFLICT|PHANTOM_READ_CONFLICT/.test(raw)) {
    return { status: 409, message: 'Conflit : une autre transaction a modifié les mêmes données. Réessayez.' };
  }
  if (err && err.code === 4) {
    return { status: 504, message: 'Le réseau Fabric n\'a pas répondu à temps.' };
  }
  return { status: 500, message: raw || 'Erreur inattendue du réseau Fabric.' };
}

module.exports = { evaluate, submit, close, describeError };
