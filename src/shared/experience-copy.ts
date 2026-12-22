type Prompt = {
  noun: string;
  quick: string;
  add: string;
  again: string;
  heading?: string;
  detail?: { field: 'version' | 'location' | 'order'; label: string };
};

// Only infer from an explicit type or a familiar collection name. Never parse a private note or title.
export function experienceCopy(type = '', listName = ''): Prompt {
  for (const value of [type, listName]) {
    const name = value.trim().toLowerCase();
    if (/^(books?|novels?|audiobooks?|reading)$/.test(name))
      return {
        noun: 'reading',
        quick: 'Finished',
        add: 'Add a reading',
        again: 'Read again',
        heading: 'How was the book?',
        detail: { field: 'version', label: 'Format' },
      };
    if (/^(movies?|films?|cinema)$/.test(name))
      return {
        noun: 'viewing',
        quick: 'Watched',
        add: 'Add a viewing',
        again: 'Watched again',
        heading: 'How was the film?',
        detail: { field: 'location', label: 'Where you watched' },
      };
    if (/^(restaurants?|caf[eé]s?|bakery|bakeries|coffee|food|dining|bars?)$/.test(name))
      return {
        noun: 'visit',
        quick: 'Visited',
        add: 'Add a visit',
        again: 'Visited again',
        detail: { field: 'order', label: 'What you ordered' },
      };
    if (/^(products?|fragrances?|perfumes?|skincare|haircare|makeup|clothing|gear)$/.test(name))
      return {
        noun: 'use',
        quick: 'Tried',
        add: 'Add a use',
        again: 'Used again',
        detail: { field: 'version', label: 'Version' },
      };
    if (/^(trails?|hikes?|hiking)$/.test(name))
      return {
        noun: 'hike',
        quick: 'Hiked',
        add: 'Add a hike',
        again: 'Hiked again',
        detail: { field: 'location', label: 'Route' },
      };
    if (/^(activities|activity|experiences?)$/.test(name))
      return {
        noun: 'entry',
        quick: 'Tried',
        add: 'Add an entry',
        again: 'Did it again',
        detail: { field: 'location', label: 'Where' },
      };
    if (/^(places?|travel)$/.test(name))
      return {
        noun: 'visit',
        quick: 'Visited',
        add: 'Add a visit',
        again: 'Visited again',
        detail: { field: 'location', label: 'Location' },
      };
  }
  return { noun: 'entry', quick: 'Just tried', add: 'Add an entry', again: 'Add experience' };
}
