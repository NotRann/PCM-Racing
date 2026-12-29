/** Full-page message for errors the app cannot recover from. */
export function showFatalError(root: HTMLElement, title: string, advice: string, error: unknown) {
  const screen = document.createElement('section');
  screen.className = 'fatal';
  screen.setAttribute('role', 'alert');
  const box = document.createElement('div');
  const heading = document.createElement('h1');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = advice;
  const detail = document.createElement('pre');
  detail.textContent = error instanceof Error ? error.message : String(error);
  box.append(heading, text, detail);
  screen.append(box);
  root.replaceChildren(screen);
}
