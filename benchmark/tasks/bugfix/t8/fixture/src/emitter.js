export function createEmitter() {
  const listeners = new Map();
  function add(event, fn, once) {
    const list = listeners.get(event) ?? [];
    const entry = { fn, once };
    list.push(entry);
    listeners.set(event, list);
    return () => {
      const index = list.indexOf(entry);
      if (index >= 0) list.splice(index, 1);
    };
  }
  return {
    on(event, fn) { return add(event, fn, false); },
    once(event, fn) { return add(event, fn, true); },
    emit(event, ...args) {
      const list = listeners.get(event) ?? [];
      for (const entry of [...list]) {
        entry.fn(...args);
        if (entry.once) {
          const index = list.indexOf(entry);
          if (index >= 0) list.splice(index, 1);
        }
      }
    },
  };
}
