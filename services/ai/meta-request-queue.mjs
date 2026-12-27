// One native bot conversation per socket, shared by text and media clients.
// Responses are not reliably correlated across different message types, so
// unrelated requests must not have live waiters on the same socket together.
const chains = new WeakMap();
export function serializeMetaRequest(sock, task) {
  if (!sock || typeof task !== 'function') throw new TypeError('socket and task required');
  const previous=chains.get(sock)||Promise.resolve();
  const result=previous.then(task,task);
  chains.set(sock,result.catch(()=>{}));
  return result;
}
