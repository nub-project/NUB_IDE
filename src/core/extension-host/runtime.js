// Runs in the worker ahead of the extension's `main`, in one script: the CSP allows no eval, and
// nothing can be loaded into a worker afterwards.
(function (scope) {
  const post = scope.postMessage.bind(scope);
  const listen = scope.addEventListener.bind(scope);

  // The CSP lets a page reach the backend, and a nested worker would get these back. A raw
  // `postMessage` could answer the pings for a loop that floods the editor.
  for (const name of [
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "WebTransport",
    "importScripts",
    "Worker",
    "SharedWorker",
    "BroadcastChannel",
    "indexedDB",
    "caches",
    "navigator",
    "postMessage",
  ]) {
    for (let at = scope; at; at = Object.getPrototypeOf(at)) delete at[name];
    Object.defineProperty(scope, name, { value: undefined });
  }

  const commands = new Map();
  const saveListeners = [];
  const calls = new Map();
  let lastCall = 0;

  const failed = (error) =>
    post({ type: "failed", message: String((error && error.message) || error) });

  function call(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++lastCall;
      calls.set(id, { resolve, reject });
      post({ type: "call", id, method, params });
    });
  }

  async function run(action) {
    try {
      await action();
    } catch (error) {
      failed(error);
    }
  }

  listen("message", ({ data }) => {
    if (data.type === "ping") post({ type: "pong" });
    else if (data.type === "execute") {
      const command = commands.get(data.command);
      if (command) run(command);
      else failed(`The command "${data.command}" was not registered.`);
    } else if (data.type === "save") {
      for (const listener of saveListeners) run(() => listener(data.document));
    } else if (data.type === "result") {
      const waiting = calls.get(data.id);
      calls.delete(data.id);
      if (data.error === undefined) waiting?.resolve(data.value);
      else waiting?.reject(new Error(data.error));
    }
  });
  listen("unhandledrejection", (event) => {
    event.preventDefault();
    failed(event.reason);
  });

  scope.nub = Object.freeze({
    commands: Object.freeze({
      register: (id, action) => void commands.set(id, action),
    }),
    window: Object.freeze({
      showMessage: (text) => void call("message", { text }).catch(failed),
      showQuickPick: (items, options) => call("pick", { items, placeholder: options?.placeholder }),
      setStatusBarItem: (item) => void call("status", { item }).catch(failed),
    }),
    editor: Object.freeze({
      async getActive() {
        const found = await call("editor", {});
        if (!found) return undefined;
        const { document, version, ...editor } = found;
        return Object.freeze({
          ...editor,
          edit: (edits) => call("edit", { document, version, edits }),
        });
      },
      onDidSave: (listener) => void saveListeners.push(listener),
    }),
    settings: Object.freeze({
      get: (key) => call("setting", { key }),
    }),
  });

  scope.nubReady = () => {
    delete scope.nubReady;
    post({ type: "ready" });
  };
})(self);
