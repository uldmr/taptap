// The contract between the extension and the local bridge (mcp/server.mjs).
//
// Plain HTTP, no dependency on either side: the extension long-polls `GET /poll`
// and answers with `POST /result`, so the service worker is woken by a request it
// made itself and never needs a socket to stay alive. Everything is bound to
// 127.0.0.1 and nothing leaves the machine.

export const BRIDGE_PORT = 9370;
export const BRIDGE_HOST = '127.0.0.1';

/** How long one poll is held open. Shorter than Chrome's 30s service-worker idle window. */
export const POLL_WAIT_MS = 25000;

/** Commands the bridge can send to the extension. */
export const CMD = {
  annotate: 'annotate',
  status: 'status',
  stop: 'stop',
};

/** Events the extension pushes to the bridge. */
export const EVENT = {
  submitted: 'submitted',
  state: 'state',
};

/** A submission is the whole point: the prompt plus the data an agent can act on. */
export function isSubmit(body) {
  return body?.type === EVENT.submitted && typeof body.prompt === 'string' && body.prompt.trim().length > 0;
}
