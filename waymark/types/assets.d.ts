/**
 * Font files are imported by exact path (see app/_layout.tsx) so Metro bundles
 * only the weights the app renders. Metro resolves those to numeric asset
 * handles; TypeScript needs telling.
 *
 * This lives here rather than in expo-env.d.ts because that file is generated
 * and gitignored — the declaration would vanish on a fresh clone.
 */
declare module '*.ttf' {
  const asset: number;
  export default asset;
}
