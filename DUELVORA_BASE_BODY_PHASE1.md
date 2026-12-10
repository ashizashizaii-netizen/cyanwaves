# Duelvora base body rework — phase 1

## Preservation
- Original main snapshot: backup/duelvora-character-before-body-rework-2026-12-10
- Do not replace the live character until a rigged preview passes tests.
- Keep existing gameplay, emotes, store, and team identification unchanged.

## Existing implementation
- arena-fighter.js currently builds a procedural Babylon.js fighter from lofted meshes, spheres, tubes and TransformNode pivots.
- Its shoulder/elbow/wrist and hip pivots are not proof of compatibility with the animation pack's 65-joint skeleton.
- Universal Animation Library[Standard].zip exists at repository root.

## Phase 1: unclothed neutral base mesh
1. Inspect UAL1_Standard.glb skeleton and rest pose, including bone names, hierarchy and coordinate axes.
2. Produce a neutral, anatomically proportioned body mesh with improved head, face, hands, fingers, feet and joints.
3. Bind the mesh to the original animation skeleton using appropriate weights; keep its hierarchy and bind pose compatible.
4. Maintain a clean separation between body geometry and future shirt/pants/shoes/hair/accessory slots.
5. Test idle, walk, run, Dance and Standing Talk; check joint deformation, clipping, orientation, mobile performance.
6. Only then wire the new model into the game behind a reversible toggle.

## Out of scope for phase 1
- Clothing assets and clothing store items.
- Changes to the original animation clips or bone names.
- Publishing a new default character without visual verification.
