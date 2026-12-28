import { toast } from "./dom.js";

// Resolve only registered actions. Arguments are data, never executable strings.
export function bindActions(actions) {
  for (const event of ["click", "input", "change"]) {
    document.addEventListener(event, (e) => {
      const node = e.target.closest(`[data-${event}]`);
      if (!node) return;
      const name = node.dataset[event];
      if (!Object.hasOwn(actions, name)) throw Error(`Unknown action: ${name}`);
      const { arg, second, third } = node.dataset;
      const args = [arg, second, third].filter((value) => value !== undefined);
      if (event !== "click") args.push(node);
      try {
        actions[name](...args);
      } catch (error) {
        console.error(error);
        toast(error.message);
      }
    });
  }
}
