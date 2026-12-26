/** JSON-RPC with one server; framing is the transport's business. */
export function createClient(
  send: (message: string) => void,
  notified: (method: string, params: unknown) => void,
) {
  const pending = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >();
  let lastId = 0;
  let closed = false;
  const write = (message: object) => send(JSON.stringify({ jsonrpc: "2.0", ...message }));

  function answer(id: unknown, method: string, params: unknown): void {
    if (method === "workspace/configuration") {
      const { items } = params as { items: unknown[] };
      write({ id, result: items.map(() => null) });
    } else if (
      method === "window/workDoneProgress/create" ||
      method === "client/registerCapability" ||
      method === "client/unregisterCapability"
    ) {
      write({ id, result: null });
    } else {
      write({ id, error: { code: -32601, message: method } });
    }
  }

  return {
    request<T>(method: string, params: unknown): Promise<T> {
      if (closed) return Promise.reject(new Error("the server has stopped"));
      const id = ++lastId;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve: resolve as (result: unknown) => void, reject });
        write({ id, method, params });
      });
    },
    notify(method: string, params: unknown): void {
      if (!closed) write({ method, params });
    },
    receive(body: string): void {
      let message;
      try {
        message = JSON.parse(body);
      } catch {
        return;
      }
      const { id, method, params, result, error } = message ?? {};
      if (typeof method === "string") {
        if (id === undefined) notified(method, params);
        else answer(id, method, params);
        return;
      }
      const request = pending.get(id);
      pending.delete(id);
      if (error) request?.reject(new Error(String(error.message)));
      else request?.resolve(result);
    },
    close(): void {
      closed = true;
      for (const { reject } of pending.values()) reject(new Error("the server has stopped"));
      pending.clear();
    },
  };
}
