/** Navigate between the website pages (hash routes). */
export const goTo = (path: string) => {
  location.hash = path
}
