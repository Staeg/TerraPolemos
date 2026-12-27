export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
export const button = (text: string, onclick: () => void, className = '') =>
  el('button', { type: 'button', textContent: text, onclick, className });
export const byId = (id: string) => document.getElementById(id)!;
