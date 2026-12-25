export const $ = (query, from = document) => from.querySelector(query);
export const $$ = (query, from = document) => [...from.querySelectorAll(query)];

export const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};

export const svg = (tag, attributes, ...children) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
};

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const narrow = matchMedia('(max-width: 640px)');

/** Calls `run` the first time an element is on the screen. */
export function onceSeen(element, run, threshold = 0.5) {
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      run();
    },
    { threshold },
  );
  observer.observe(element);
}

/** Tabs: a click or an arrow key chooses one, and `show` gets its number. */
export function tabs(list, show) {
  const buttons = $$('[role="tab"]', list);
  const choose = (index) => {
    buttons.forEach((button, i) => {
      button.ariaSelected = String(i === index);
      button.tabIndex = i === index ? 0 : -1;
    });
    show(index);
  };
  buttons.forEach((button, i) => button.addEventListener('click', () => choose(i)));
  list.addEventListener('keydown', ({ key }) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key];
    if (step === undefined) return;
    const now = buttons.findIndex((button) => button.tabIndex === 0);
    const next = (now + step + buttons.length) % buttons.length;
    choose(next);
    buttons[next].focus();
  });
  return choose;
}

/** Copies what `text` gives, and says so on the button for a moment. */
export function copies(button, text) {
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(text());
    button.classList.add('done');
    setTimeout(() => button.classList.remove('done'), 1600);
  });
}
