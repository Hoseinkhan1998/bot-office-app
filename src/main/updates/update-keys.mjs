/**
 * The public keys that a new version must be signed with. `node scripts/update-key.mjs` makes a pair, keeps the private half outside
 * of the project and prints the line that belongs here.
 *
 * To change the key: list the new one as a second line, publish a version signed with the OLD key, and use the new key from then on.
 * An app knows only the keys it was built with, so a key that is taken out too early locks everybody out who skipped a version.
 */
export const UPDATE_KEYS = [
  // PUT THE PUBLIC KEY HERE. Without one the app never looks for updates, and a release is not built.
];
