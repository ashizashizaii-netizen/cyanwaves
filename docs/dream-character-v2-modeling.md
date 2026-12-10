# Dream Character V2 — Modeling specification (2026-12-10)

## Current asset audit
Source: `assets/Dream_Character.glb` on main.
- glTF meshes: 1 (`Mannequin`)
- Nodes: 67
- Skins: 1
- Animation clips: 43
- Existing materials: `M_Main`, `M_Joints`
- The available mesh is a mannequin prototype, not a finished realistic human.

## Visual target
Reference artwork supplied in chat: youthful adult male, athletic proportions, natural dark swept hair, detailed eyes/brows, defined but natural nose/lips/ears, subtle facial asymmetry, realistic hand/finger/foot forms. Dark/red game outfit in artwork is only a later clothing reference, **not** part of base-body development.

## Implementation gates
1. Make a separate V2 source asset. Preserve `Dream_Character.glb` as a working live fallback.
2. Build anatomically plausible head (eye sockets, separate eyes/eyelids, nose, lips, ears, eyebrows), hair cards/meshes, neck and realistic torso/limb/hand/foot geometry.
3. Use physically based skin materials with subtle color variation; avoid glossy plastic and avoid representing a recolored mannequin as photorealistic.
4. Transfer and validate skin weights to the existing humanoid skeleton. Preserve existing animation names and count unless explicitly revised.
5. Test Idle, Walk, Run, Jump, Attack, Sit, Death at multiple camera angles; inspect shoulder/hip/elbow/knee/face intersections.
6. Keep body and future clothing as separable meshes; do not bake permanent clothing into base body.
7. Export `assets/Dream_Character_V2.glb` and verify mesh/material/skin/animation counts and GLB validity; preview separately before switching the profile's asset path.
8. Keep browser/mobile performance acceptable, using LOD and compressed textures if needed. Target polygon counts are budgets to test, not verified achieved values.

## Current status
**Specification and asset audit only.** No realistic replacement body, head, hair or textures have been constructed or deployed. Live profile continues to use the original mannequin GLB.
