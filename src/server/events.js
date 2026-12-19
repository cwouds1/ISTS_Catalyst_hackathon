// Live updates: one Server-Sent-Events stream per open page. Events only say "something changed";
// the page then re-fetches its own (privacy-filtered) state, so no private data travels in events.
const clients = new Map(); // userId -> Set of responses

export function addClient(userId, res) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);
  res.on("close", () => { clients.get(userId)?.delete(res); if (!clients.get(userId)?.size) clients.delete(userId); });
}
const send = (res) => res.write(`data: {"type":"refresh"}\n\n`);
export function notifyUsers(ids) { for (const id of new Set(ids)) clients.get(id)?.forEach(send); }
export function notifyAll() { clients.forEach((set) => set.forEach(send)); }
setInterval(() => clients.forEach((set) => set.forEach((res) => res.write(": ping\n\n"))), 25_000).unref();
