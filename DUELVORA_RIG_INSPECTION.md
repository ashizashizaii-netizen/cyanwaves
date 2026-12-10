# Duelvora base-body rig inspection (2026-12-10)

Source inspected: uploaded `Universal Animation Library[Standard].7z`, specifically `Unreal-Godot/UAL1_Standard.glb`.

- GLB contains **1 mesh**, named `Mannequin`.
- **1 skin**, with **65 joints**.
- **43 animations**.
- **67 nodes** in total.
- Joint chain begins `root → pelvis → spine_01 → spine_02 → spine_03 → neck_01 → Head`.
- Left arm starts `clavicle_l → upperarm_l → lowerarm_l → hand_l`, with finger joints.

## Important implementation finding

The existing `arena-fighter.js` character is assembled from Babylon.js procedural shapes and TransformNode pivots. **It is not already bound to this 65-joint GLB skeleton.** Merely changing the surface appearance of the existing character will not preserve all 43 pack animations. The new body needs a skinned mesh bound to the GLB skin (or an explicitly validated retargeting bridge).

## Body-only implementation acceptance criteria

1. Preserve the original skeleton, inverse bind matrices, bone names and rest pose.
2. Build an anatomically improved, neutral base-body mesh, including face, arms, fingers, legs and feet; no permanent shirt or trousers baked into the body.
3. Rebind or transfer vertex skin weights and validate shoulder, elbow, wrist, hip, knee, ankle and finger deformation.
4. Keep body geometry separate from future clothing, hair and accessory meshes.
5. Test the actual pack animations before switching the production character; compare frame rate on mobile.

## Safety

- Main branch remains unchanged.
- Backup branch: `backup/duelvora-character-before-body-rework-2026-12-10`.
- Working branch: `feature/duelvora-base-body-2026-12-10`.
- No new realistic character has been created or deployed yet.
