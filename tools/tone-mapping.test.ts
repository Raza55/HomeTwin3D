import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import { installShaderFixes } from '../src/babylon/ShaderFixes';

// The patches match Babylon's source text: an update that changes it must fail here, not on screen.
test('both shader languages get the limited, offset free neutral tone mapping', () => {
  installShaderFixes();
  for (const store of [ShaderStore.IncludesShadersStore, ShaderStore.IncludesShadersStoreWGSL]) {
    const source = store.imageProcessingFunctions;
    assert.match(source, /PBRNeutralToneMapping\(clamp\((result\.)?rgb,/);
    assert.doesNotMatch(source, /-=offset/);
    assert.doesNotMatch(source, /PBRNeutralToneMapping\((result\.)?rgb\)/);
  }
});
