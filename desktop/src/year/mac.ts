import { mount } from "./view";
import type { Annual } from "./data";
declare const webkit: {
  messageHandlers: {
    annual: { postMessage: (message: unknown) => Promise<string> };
  };
};
declare const assets: string[];
Object.assign(window, {
  startAnnual(data: Annual, pet: number) {
    const post = (message: unknown) =>
      webkit.messageHandlers.annual.postMessage(message);
    mount(
      document.body.appendChild(document.createElement("div")),
      Promise.resolve(data),
      pet,
      () => void post("close"),
      (url, save, name) => post({ url, save, name }),
      assets,
    );
  },
});
