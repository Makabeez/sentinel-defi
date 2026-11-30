// getTransaction that accepts every transaction version. web3.js 1.x throws on
// version-1 transactions ("Transaction version (1) is not supported"), which
// now appear on mainnet, so request the raw JSON and read only what we need.

async function getTxRaw(connection, signature) {
  const res = await connection._rpcRequest('getTransaction', [
    signature,
    { encoding: 'json', maxSupportedTransactionVersion: 1, commitment: 'confirmed' },
  ]);
  if (res.error) throw new Error(res.error.message || 'getTransaction failed');
  return res.result;
}

function accountKeysOf(tx) {
  if (!tx) return [];
  const msg = tx.transaction?.message || {};
  return [
    ...(msg.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey)),
    ...(tx.meta?.loadedAddresses?.writable || []),
    ...(tx.meta?.loadedAddresses?.readonly || []),
  ];
}

module.exports = { getTxRaw, accountKeysOf };
