let nextKey = 1;

/** A new key for a line being typed (it has no id until it's saved). */
export const draftKey = () => nextKey++;
