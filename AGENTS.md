<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Graphics architecture
- Keep graphics in `src/game/environment.ts`, `surfaces.ts`, and `assets.ts`, separate from shared collision, host simulation and networking, so visual iteration cannot change authority or gameplay rules.
- Load hosted GLBs through the shared GLTFLoader with the bundled Meshopt decoder, clone skeletons per operator, and normalize once; this avoids remote decoder dependencies and cross-instance mutation.
- Preserve weapon/optic coordinates while replacing authored meshes, so ADS and hitscan retain their existing alignment.
- Cache source assets; instance repeated scenery and grass, and dispose engine-owned geometry/materials on exit, so repeated matches do not leak graphics resources.
- Use the existing dev-only `window.__engine` for live game checks and `[data-scene-ready]` after environment/weapon assets draw, so tests exercise the actual engine rather than fresh module copies.
