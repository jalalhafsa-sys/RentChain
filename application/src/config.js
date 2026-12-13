'use strict';

const path = require('path');

// Dossier du test-network (certificats générés par network/start.sh).
const TEST_NETWORK = process.env.FABRIC_TEST_NETWORK
  || path.resolve(__dirname, '..', '..', 'network', 'fabric-samples', 'test-network');

const ORGS = path.join(TEST_NETWORK, 'organizations', 'peerOrganizations');

function orgConfig(n, port) {
  const domain = `org${n}.example.com`;
  const base = path.join(ORGS, domain);
  return {
    mspId: `Org${n}MSP`,
    peerEndpoint: `localhost:${port}`,
    peerHostAlias: `peer0.${domain}`,
    tlsCertPath: path.join(base, 'peers', `peer0.${domain}`, 'tls', 'ca.crt'),
    certDir: path.join(base, 'users', `User1@${domain}`, 'msp', 'signcerts'),
    keyDir: path.join(base, 'users', `User1@${domain}`, 'msp', 'keystore'),
  };
}

module.exports = {
  port: Number(process.env.PORT || 3000),
  channel: process.env.CHANNEL_NAME || 'rentchain',
  chaincode: process.env.CHAINCODE_NAME || 'rentchain',
  testNetwork: TEST_NETWORK,
  // Rôle applicatif -> organisation Fabric.
  roles: {
    agence: orgConfig(1, 7051),
    client: orgConfig(2, 9051),
  },
};
