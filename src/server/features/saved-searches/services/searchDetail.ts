/** "Page 2, by traffic desc, filtered": what tells one domain tab entry from its siblings. */
export function describeDomainPage(input: {
  page: number;
  sortMode: string;
  sortOrder: string;
  filters: Record<string, unknown>;
  search?: string;
}): string {
  const filtered =
    Boolean(input.search) ||
    Object.values(input.filters).some((v) => v !== undefined && v !== "");
  return `Page ${input.page}, by ${input.sortMode} ${input.sortOrder}${filtered ? ", filtered" : ""}`;
}
