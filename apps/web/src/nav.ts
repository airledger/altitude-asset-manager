/** Goes to a page of the app, by its hash address. */
export const go = (hash: string) => {
  window.location.hash = hash;
};
