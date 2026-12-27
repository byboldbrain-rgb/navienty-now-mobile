export type OptionGroup = {
  type: 'single' | 'multiple';
  title: string;
  hint?: string;
  done?: string;
  badge?: string;
  min: number;
  max: number;
  options: { id: string; label: string; extra?: number; tag?: string }[];
};

export function groupPicks(group: OptionGroup, ids: string[]) {
  return group.options.filter(option => ids.includes(option.id));
}

export function toggleOption(group: OptionGroup, ids: string[], id: string) {
  if (!group.options.some(option => option.id === id)) return ids;
  const selected = groupPicks(group, ids);
  if (ids.includes(id)) {
    if (group.type === 'single' && group.min === 1) return ids;
    return ids.filter(value => value !== id);
  }
  if (group.type === 'single') {
    return [...ids.filter(value => !selected.some(option => option.id === value)), id];
  }
  return selected.length >= group.max ? ids : [...ids, id];
}

export function optionSlug(groups: OptionGroup[], ids: string[]) {
  for (const group of groups) {
    const count = groupPicks(group, ids).length;
    if (count < group.min || count > group.max) return null;
  }
  return 'opts-' + ([...ids].sort().join('-') || '0');
}
