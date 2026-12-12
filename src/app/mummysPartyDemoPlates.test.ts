import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import fireDoorYaml from '../../content/manor/fire-door.story.yaml?raw';
import { StoryYamlSchema } from '../schema/story-yaml';
import { applyMummysPartyDemoPlates, demoPlateManifest } from './mummysPartyDemoPlates';
import { stageMummysParty } from './mummysPartyStaging';
import { LocalEngine } from '../engine/local/LocalEngine';
import { assessmentDemoPlateHashes, demoHitRects, semanticOnlyDemoObjects } from './mummysPartyDemoHitRects';

const source = StoryYamlSchema.parse(parse(fireDoorYaml));
const demo = applyMummysPartyDemoPlates(source);

describe('owner-approved immediate demo plates', () => {
  it('serves the exact 67 selected ZIP JPG bytes without adding cast, overlays or staged pieces', () => {
    const plates = demoPlateManifest.plates as Record<string, { zipEntry: string; sha256: string; width: number; height: number }>;
    expect(JSON.parse(readFileSync(resolve('public/mummys-party/layouts/manifest.json'), 'utf8'))).toEqual(demoPlateManifest);
    expect(Object.keys(plates)).toHaveLength(67);
    const zoeSection1 = ['zoe_s1_02', 'zoe_s2_03', 'zoe_s2_03_after', 'zoe_s2_04', 'zoe_s2_04_after', 'zoe_s2_05', 'zoe_s2_05_after', 'zoe_s2_06', 'zoe_s3_07_after', 'zoe_s3_08', 'zoe_s3_09', 'zoe_s3_10_after', 'zoe_end'];
    for (const sceneId of zoeSection1) expect(Object.keys(plates), sceneId).toContain(sceneId);
    // Every authored Max scene is now plated: the six from #91 plus this section's 23.
    const maxScenes = source.scenes.filter((scene) => scene.id.startsWith('max_')).map((scene) => scene.id);
    expect(maxScenes).toHaveLength(29);
    for (const sceneId of maxScenes) expect(Object.keys(plates), sceneId).toContain(sceneId);
    for (const [sceneId, pin] of Object.entries(plates)) {
      const scene = demo.scenes.find((item) => item.id === sceneId);
      expect(scene, sceneId).toBeDefined();
      expect(scene!.media.image).toBe(`/mummys-party/layouts/${sceneId}.jpg`);
      expect(scene!.cast).toEqual([]);
      expect(scene!.overlays).toEqual([]);
      expect(stageMummysParty(scene!).layers).toEqual([]);
      expect(pin.zipEntry).toBe(`layouts/${sceneId}.jpg`);
      expect([pin.width, pin.height]).toEqual([1376, 768]);
      const bytes = readFileSync(resolve('public/mummys-party/layouts', `${sceneId}.jpg`));
      expect(createHash('sha256').update(bytes).digest('hex').toUpperCase(), sceneId).toBe(pin.sha256);
    }
  });

  it('binds 23 accepted assessment answer links to 21 exact-JPG boxes and two semantic-only choices', () => {
    const scenes = ['q1_where', 'q1_find', 'q1_verify', 'q2_where', 'q2_verify', 'q3_where', 'q3_find', 'q3_verify'];
    const acceptedLinks: Record<string, string[]> = {
      q1_where: ['cat', 'witch', 'poster'],
      q1_find: ['rdoors', 'rpaper', 'rplugs'],
      q1_verify: ['frog', 'slime', 'papers'],
      q2_where: ['cat', 'witch', 'ff'],
      q2_verify: ['till', 'store', 'well'],
      q3_where: ['cat', 'witch', 'room'],
      q3_find: ['ceiling', 'floor'],
      q3_verify: ['ralarm', 'rsmoke', 'rhide'],
    };
    expect(scenes.reduce((count, id) => count + Object.keys(demoHitRects[id] ?? {}).length, 0)).toBe(21);
    expect(scenes.reduce((count, id) => count + (demo.scenes.find((scene) => scene.id === id)?.branches.length ?? 0), 0)).toBe(23);
    expect(semanticOnlyDemoObjects).toEqual({ q1_verify: ['frog'], q3_where: ['room'] });
    for (const id of scenes) {
      const scene = demo.scenes.find((item) => item.id === id)!;
      const sourceScene = source.scenes.find((item) => item.id === id)!;
      expect(scene.branches.map((branch) => branch.object_id).sort()).toEqual(acceptedLinks[id]!.sort());
      expect(scene.media.image).toBe(`/mummys-party/layouts/${id}.jpg`);
      expect(demoPlateManifest.plates[id as keyof typeof demoPlateManifest.plates]?.sha256).toBe(assessmentDemoPlateHashes[id]);
      for (const branch of scene.branches) {
        const objectId = branch.object_id!;
        expect(Object.hasOwn(demoHitRects[id] ?? {}, objectId) || (semanticOnlyDemoObjects[id] ?? []).includes(objectId), `${id}/${objectId}`).toBe(true);
        const object = scene.objects?.find((item) => item.id === objectId);
        if (Object.hasOwn(demoHitRects[id] ?? {}, objectId)) expect(object?.geometry?.bounds).toEqual(demoHitRects[id]![objectId]);
        else expect(object?.geometry?.bounds).toEqual(sourceScene.objects?.find((item) => item.id === objectId)?.geometry?.bounds);
      }
    }
    expect(demo.scenes.find((scene) => scene.id === 'q2_where')?.objects?.find((object) => object.id === 'ff')?.geometry?.bounds).toEqual([0.903, 0.378, 0.068, 0.236]);
    expect(demo.scenes.find((scene) => scene.id === 'q3_verify')?.objects?.map((object) => object.id)).toEqual(['ralarm', 'rsmoke', 'rhide']);
  });

  it('keeps opening video and unselected scenes separate, and aligns authored poster targets to the selected JPG', () => {
    expect(demo.scenes.find((scene) => scene.id === 'opening_video')?.media.video).toBe(source.scenes.find((scene) => scene.id === 'opening_video')?.media.video);
    // closing_video is a durable control: Story's source manifest marks both video scenes reference stills only, never scene-image plates.
    expect(demo.scenes.find((scene) => scene.id === 'closing_video')?.media.image).toBe(source.scenes.find((scene) => scene.id === 'closing_video')?.media.image);
    const where = demo.scenes.find((scene) => scene.id === 'q1_where')!;
    expect(where.objects?.find((object) => object.id === 'poster')?.geometry?.bounds).toEqual([0.074, 0.19, 0.113, 0.497]);
    expect(where.objects?.find((object) => object.id === 'cat')?.geometry?.bounds).toEqual([0.438, 0.72, 0.128, 0.252]);
    expect(where.objects?.find((object) => object.id === 'witch')?.geometry?.bounds).toEqual([0.626, 0.44, 0.195, 0.517]);
    expect(where.branches.map((branch) => branch.object_id)).toEqual(['poster', 'cat', 'witch']);
    const find = demo.scenes.find((scene) => scene.id === 'q1_find')!;
    expect(find.objects?.map((object) => object.id)).toEqual(['rdoors', 'rpaper', 'rplugs']);
    expect(find.objects?.find((object) => object.id === 'rpaper')?.geometry?.bounds).toEqual([0.417, 0.342, 0.168, 0.104]);
  });

  it('routes the first wrong Poo-tions answer to the plated where-to-look scene', async () => {
    const engine = new LocalEngine(demo, ['choices', 'hotspots', 'sequence', 'inspect'], stageMummysParty);
    let step = await engine.startSession({ activityId: demo.lesson!.id, players: [{ type: 'Profile', profileId: 'demo_zoe' }], startNodeId: 'assessment' });
    if (step.node.id === 'assessment_intro') {
      step = await engine.respond(step.sessionId, { answerRequestId: 'intro', version: step.version, nodeId: step.node.id, answer: { kind: 'continue' } });
    }
    expect(step.node.id).toBe('q1');
    step = await engine.respond(step.sessionId, { answerRequestId: 'wrong-frog', version: step.version, nodeId: step.node.id, answer: { kind: 'choice', choiceId: 'q1_b' } });
    expect(step.node.id).toBe('q1_where');
    expect(step.node.media.imageUrl).toBe('/mummys-party/layouts/q1_where.jpg');
  });
});
