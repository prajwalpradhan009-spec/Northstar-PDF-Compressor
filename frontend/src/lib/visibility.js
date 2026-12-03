const callbacks = new Map();
let observer;

function forget(element) {
  callbacks.delete(element);
  observer?.unobserve(element);
  if (!callbacks.size) {
    observer?.disconnect();
    observer = undefined;
  }
}

// One observer serves both editorial entrances and route content. Retire each
// target on its first intersection, even when a tall panel only grazes the viewport.
export function observeOnce(element, show) {
  if (typeof IntersectionObserver === 'undefined') {
    show();
    return () => {};
  }
  observer ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        callbacks.get(target)?.();
        forget(target);
      }
    }
  });
  callbacks.set(element, show);
  observer.observe(element);
  return () => forget(element);
}
