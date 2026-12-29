// Removes textures that Doppel replaces with its own materials (clothing), before compression.
// Usage: node strip.mjs in.glb out.glb
import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO();
const d = await io.read(process.argv[2]);
for (const m of d.getRoot().listMaterials())
  if (m.getName().includes('casualsuit')) m.setBaseColorTexture(null).setNormalTexture(null);
await io.write(process.argv[3], d);
