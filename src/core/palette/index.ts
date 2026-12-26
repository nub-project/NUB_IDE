/** The item with `id` first, the rest in their order; unchanged when there is no such item. */
export function putFirst<T extends { id: string }>(items: T[], id: string | undefined): T[] {
  const first = items.find((item) => item.id === id);
  return first ? [first, ...items.filter((item) => item !== first)] : items;
}
