// Spotify gives a list of artists, which is stored joined up as "One, Two".
// ponytail: a name with a comma in it ("Tyler, The Creator") splits in two, but
// always the same way, so matching still works. Store the list if that ever matters.
export function splitArtists(artists: string): string[] {
  return artists.split(", ");
}
