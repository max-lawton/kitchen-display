/**
 * Removes items from the end until the container no longer overflows, so nothing is cut in half.
 * onRemove(count) runs after each removal, for example to update a "3 more" line.
 */
export function fitItems(container, items, onRemove) {
  const left = [...items];
  let removed = 0;
  while (left.length > 1 && container.scrollHeight > container.clientHeight + 1) {
    left.pop().remove();
    removed += 1;
    onRemove?.(removed);
  }
}
