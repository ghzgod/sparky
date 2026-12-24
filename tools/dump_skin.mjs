// The rest place of every bone, and which bones each point of the coat follows: node tools/dump_skin.mjs IN.glb OUT.json
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder } from 'meshoptimizer/decoder'; import { writeFileSync } from 'node:fs';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]), root = doc.getRoot(), joints = root.listSkins()[0].listJoints(), names = joints.map((j) => j.getName());
const p = root.listMeshes().flatMap((m) => m.listPrimitives()).find((q) => q.getMaterial().getName() === 'coat'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), on = [], how = [];
for (let i = 0; i < J.getCount(); i++) { on.push(J.getElement(i, [])); how.push(W.getElement(i, []).map((x) => +x.toFixed(4))); }
writeFileSync(process.argv[3], JSON.stringify({ names, rest: Object.fromEntries(joints.map((j) => [j.getName(), j.getWorldTranslation()])), on, how }));
