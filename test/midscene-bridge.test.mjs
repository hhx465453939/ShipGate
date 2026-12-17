import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { scratch as tmp } from './tmpdir.mjs';
import {
  BRIDGE_SOURCES,
  buildMidsceneChildEnv,
  detectActiveAgentHint,
  inferMidsceneModelFamily,
  resolveMidsceneModelConfig,
  sanitizeBridgeResult,
} from '../src/lib/midscene-bridge.mjs';

const KEY = 'demo-key-value';

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function piHome(provider = 'demo', api = 'openai-completions', extraModels = []) {
  const home = tmp('sg-bridge-pi-');
  write(
    path.join(home, '.pi', 'agent', 'settings.json'),
    JSON.stringify({ defaultProvider: provider, defaultModel: 'deepseek-v4.1-flash' }),
  );
  write(
    path.join(home, '.pi', 'agent', 'models.json'),
    JSON.stringify({
      providers: {
        [provider]: {
          api,
          baseUrl: 'https://gateway.example/v1',
          apiKey: KEY,
          models: [
            { id: 'deepseek-v4.1-flash', input: ['text', 'image'] },
            { id: 'text-only-model', input: ['text'] },
            ...extraModels,
          ],
        },
      },
    }),
  );
  return home;
}

test('inferMidsceneModelFamily：按 Midscene 官方家族规则推导并剥离路由前缀', () => {
  assert.equal(inferMidsceneModelFamily('auto/deepseek-v4.1-flash'), 'deepseek');
  assert.equal(inferMidsceneModelFamily('qwen3.7-plus'), 'qwen3');
  assert.equal(inferMidsceneModelFamily('qwen4-max'), 'qwen4');
  assert.equal(inferMidsceneModelFamily('doubao-seed-2-1-turbo'), 'doubao-seed');
  assert.equal(inferMidsceneModelFamily('gemini-3.5-flash'), 'gemini');
  assert.equal(inferMidsceneModelFamily('gpt-6-sol'), 'gpt-6');
  assert.equal(inferMidsceneModelFamily('kimi-k3'), 'kimi3');
  assert.equal(inferMidsceneModelFamily('mimo-v2.6-flash'), 'xiaomi-mimo');
  assert.equal(inferMidsceneModelFamily('glm-5v-turbo'), 'glm-v');
  assert.equal(inferMidsceneModelFamily('custom-multimodal-1'), null);
});

test('midscene-env：显式 MIDSCENE_MODEL_* 优先级最高，覆盖本地智能体配置', () => {
  const home = piHome();
  const env = {
    MIDSCENE_MODEL_API_KEY: KEY,
    MIDSCENE_MODEL_NAME: 'auto/deepseek-v4.1-flash',
    MIDSCENE_MODEL_BASE_URL: 'https://gateway.example/v1',
  };
  const res = resolveMidsceneModelConfig({ env, home });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'midscene-env');
  assert.equal(res.modelFamily, 'deepseek');
  assert.equal(res.hasApiKey, true);
  assert.equal(res.candidatesTried[0], 'midscene-env');
});

test('shipgate-config：cfg.engines.midsceneModel 显式配置（含 apiKeyEnv 间接读环境变量）', () => {
  const home = tmp('sg-bridge-cfg-');
  const cfg = {
    engines: {
      midsceneModel: {
        baseUrl: 'https://gateway.example/v1',
        model: 'auto/deepseek-v4.1-flash',
        apiKeyEnv: 'DEMO_GW_KEY',
      },
    },
  };
  const res = resolveMidsceneModelConfig({ cfg, env: { DEMO_GW_KEY: KEY }, home });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'shipgate-config');
  assert.equal(res.modelName, 'auto/deepseek-v4.1-flash');
  assert.equal(res.modelFamily, 'deepseek');
  assert.equal(res.baseUrlHost, 'gateway.example');
  assert.equal(res.hasApiKey, true);
});

test('process-env：支持 OPENAI_* 组合与 DEEPSEEK_API_KEY 默认值', () => {
  const home = tmp('sg-bridge-env-');
  const openai = resolveMidsceneModelConfig({
    env: {
      OPENAI_API_KEY: KEY,
      OPENAI_BASE_URL: 'https://gateway.example/v1',
      OPENAI_MODEL: 'gpt-5-mini',
    },
    home,
  });
  assert.equal(openai.ok, true);
  assert.equal(openai.source, 'process-env');
  assert.equal(openai.modelName, 'gpt-5-mini');
  assert.equal(openai.modelFamily, 'gpt-5');

  const deepseek = resolveMidsceneModelConfig({ env: { DEEPSEEK_API_KEY: KEY }, home });
  assert.equal(deepseek.ok, true);
  assert.equal(deepseek.source, 'process-env');
  assert.equal(deepseek.modelName, 'deepseek-flash');
  assert.equal(deepseek.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(deepseek.modelFamily, 'deepseek');
});

test('pi：解析 settings.json + models.json，image 输入判定 visionCapable，跳过 anthropic-messages', () => {
  const home = piHome();
  const res = resolveMidsceneModelConfig({ env: {}, home, source: 'pi' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'pi');
  assert.equal(res.provider, 'demo');
  assert.equal(res.modelName, 'deepseek-v4.1-flash');
  assert.equal(res.modelFamily, 'deepseek');
  assert.equal(res.visionCapable, true);
  assert.equal(res.hasApiKey, true);
  assert.equal(res.origin, '~/.pi/agent/models.json');

  const anthropicHome = piHome('demo', 'anthropic-messages');
  const skipped = resolveMidsceneModelConfig({ env: {}, home: anthropicHome, source: 'pi' });
  assert.equal(skipped.ok, false);
});

test('dsh：解析 settings.yaml + .credentials.yaml refs，优先选含 image 输入的模型', () => {
  const home = tmp('sg-bridge-dsh-');
  write(
    path.join(home, '.dsh', 'settings.yaml'),
    [
      'llm-pi-ai:',
      '  providers:',
      '    demo:',
      '      baseURL: https://gateway.example/v1',
      '      apiKeyEnv: DEMO_DSH_KEY',
      '      api: openai-completions',
      '      models:',
      '        - id: text-only',
      '          input: [text]',
      '        - id: deepseek-v4.1-flash',
      '          input: [text, image]',
      '',
    ].join('\n'),
  );
  write(path.join(home, '.dsh', '.credentials.yaml'), ['refs:', '  DEMO_DSH_KEY: ' + KEY, ''].join('\n'));
  const res = resolveMidsceneModelConfig({ env: {}, home, source: 'dsh' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'dsh');
  assert.equal(res.provider, 'demo');
  assert.equal(res.modelName, 'deepseek-v4.1-flash');
  assert.equal(res.modelFamily, 'deepseek');
  assert.equal(res.visionCapable, true);
  assert.equal(res.hasApiKey, true);
});

test('opencode：解析 opencode.json 的 model 与 provider options', () => {
  const home = tmp('sg-bridge-oc-');
  write(
    path.join(home, '.config', 'opencode', 'opencode.json'),
    JSON.stringify({
      model: 'gw/auto/deepseek-v4.1-flash',
      provider: {
        gw: { options: { baseURL: 'https://gateway.example/v1', apiKey: KEY } },
      },
    }),
  );
  const res = resolveMidsceneModelConfig({ env: {}, home, source: 'opencode' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'opencode');
  assert.equal(res.provider, 'gw');
  assert.equal(res.modelName, 'auto/deepseek-v4.1-flash');
  assert.equal(res.modelFamily, 'deepseek');
  assert.equal(res.hasApiKey, true);
});

test('codex：wire_api=responses 仅对 gpt-5/gpt-6 生效，DeepSeek 不注入 responses', () => {
  const home = tmp('sg-bridge-codex-');
  write(
    path.join(home, '.codex', 'config.toml'),
    [
      'model = "deepseek-v4.1-flash"',
      'model_provider = "demo"',
      '',
      '[model_providers.demo]',
      'name = "Demo Gateway"',
      'base_url = "https://gateway.example/v1"',
      'wire_api = "responses"',
      'env_key = "DEMO_CODEX_KEY"',
      '',
    ].join('\n'),
  );
  write(path.join(home, '.codex', 'auth.json'), JSON.stringify({ OPENAI_API_KEY: KEY }));
  const deepseek = resolveMidsceneModelConfig({ env: {}, home, source: 'codex' });
  assert.equal(deepseek.ok, true);
  assert.equal(deepseek.modelName, 'deepseek-v4.1-flash');
  assert.equal(deepseek.modelFamily, 'deepseek');
  assert.equal(deepseek.protocol, null);

  write(
    path.join(home, '.codex', 'config.toml'),
    [
      'model = "gpt-6-sol"',
      'model_provider = "demo"',
      '',
      '[model_providers.demo]',
      'base_url = "https://gateway.example/v1"',
      'wire_api = "responses"',
      'env_key = "DEMO_CODEX_KEY"',
      '',
    ].join('\n'),
  );
  const gpt = resolveMidsceneModelConfig({ env: {}, home, source: 'codex' });
  assert.equal(gpt.ok, true);
  assert.equal(gpt.modelFamily, 'gpt-6');
  assert.equal(gpt.protocol, 'openai-responses');
});

test('kimi：解析 config.toml 的 default_model → models → providers', () => {
  const home = tmp('sg-bridge-kimi-');
  write(
    path.join(home, '.kimi-code', 'config.toml'),
    [
      'default_model = "kimi-main"',
      '',
      '[models."kimi-main"]',
      'provider = "demo"',
      'model = "kimi-k3"',
      '',
      '[providers.demo]',
      'base_url = "https://gateway.example/v1"',
      'api_key = "' + KEY + '"',
      '',
    ].join('\n'),
  );
  const res = resolveMidsceneModelConfig({ env: {}, home, source: 'kimi' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'kimi');
  assert.equal(res.provider, 'demo');
  assert.equal(res.modelName, 'kimi-k3');
  assert.equal(res.modelFamily, 'kimi3');
  assert.equal(res.baseUrl, 'https://gateway.example/v1');
  assert.equal(res.hasApiKey, true);
});

test('claude：官方 api.anthropic.com 跳过；自定义网关自动补 /v1 并标记 compatNote', () => {
  const officialHome = tmp('sg-bridge-claude-official-');
  write(
    path.join(officialHome, '.claude', 'settings.json'),
    JSON.stringify({
      env: { ANTHROPIC_BASE_URL: 'https://api.anthropic.com', ANTHROPIC_AUTH_TOKEN: KEY },
      model: 'claude-sonnet',
    }),
  );
  const skipped = resolveMidsceneModelConfig({ env: {}, home: officialHome, source: 'claude' });
  assert.equal(skipped.ok, false);

  const customHome = tmp('sg-bridge-claude-custom-');
  write(
    path.join(customHome, '.claude', 'settings.json'),
    JSON.stringify({
      env: {
        ANTHROPIC_BASE_URL: 'https://gateway.example',
        ANTHROPIC_AUTH_TOKEN: KEY,
        ANTHROPIC_DEFAULT_SONNET_MODEL: 'auto/deepseek-v4.1-flash',
      },
    }),
  );
  const res = resolveMidsceneModelConfig({ env: {}, home: customHome, source: 'claude' });
  assert.equal(res.ok, true);
  assert.equal(res.baseUrl, 'https://gateway.example/v1');
  assert.equal(res.compatNote, 'openai-compat-from-claude-gateway');
  assert.equal(res.modelName, 'auto/deepseek-v4.1-flash');
  assert.equal(res.modelFamily, 'deepseek');
});

test('活跃智能体优先：同时存在 pi 与 codex 配置时，CODEX_HOME 使 auto 优先命中 codex', () => {
  const home = piHome();
  write(
    path.join(home, '.codex', 'config.toml'),
    [
      'model = "gpt-5-mini"',
      'model_provider = "demo"',
      '',
      '[model_providers.demo]',
      'base_url = "https://gateway.example/v1"',
      'wire_api = "chat"',
      'env_key = "DEMO_CODEX_KEY"',
      '',
    ].join('\n'),
  );
  write(path.join(home, '.codex', 'auth.json'), JSON.stringify({ OPENAI_API_KEY: KEY }));
  const env = { CODEX_HOME: '~/.codex' };
  assert.equal(detectActiveAgentHint(env), 'codex');
  const res = resolveMidsceneModelConfig({ env, home });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'codex');
  assert.ok(res.candidatesTried.includes('codex'));
  assert.equal(res.candidatesTried.includes('pi'), false, 'codex 命中后不再尝试 pi');
  assert.ok(BRIDGE_SOURCES.includes('claude'));
});

test('零泄密：sanitize 剥离 _apiKey，buildMidsceneChildEnv 注入 MIDSCENE_MODEL_* 与 Chrome 路径', () => {
  const home = piHome();
  const res = resolveMidsceneModelConfig({ env: {}, home, source: 'pi' });
  assert.equal(res.ok, true);
  const clean = sanitizeBridgeResult(res);
  assert.equal('_apiKey' in clean, false);
  assert.equal('apiKey' in clean, false);
  assert.ok(!JSON.stringify(clean).includes(KEY));
  assert.equal(clean.hasApiKey, true);

  const child = buildMidsceneChildEnv({
    baseEnv: {},
    bridge: res,
    browser: { found: true, path: '/opt/browsers/chrome' },
  });
  assert.equal(child.MIDSCENE_MODEL_API_KEY, KEY);
  assert.equal(child.MIDSCENE_MODEL_BASE_URL, 'https://gateway.example/v1');
  assert.equal(child.MIDSCENE_MODEL_NAME, 'deepseek-v4.1-flash');
  assert.equal(child.MIDSCENE_MODEL_FAMILY, 'deepseek');
  assert.equal(child.MIDSCENE_CHROME_PATH, '/opt/browsers/chrome');

  const unknown = resolveMidsceneModelConfig({
    env: {
      OPENAI_API_KEY: KEY,
      OPENAI_BASE_URL: 'https://gateway.example/v1',
      OPENAI_MODEL: 'custom-multimodal-1',
    },
    home: tmp('sg-bridge-unknown-'),
    source: 'process-env',
  });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.modelFamily, null);
  const unknownChild = buildMidsceneChildEnv({
    baseEnv: { MIDSCENE_MODEL_FAMILY: 'stale' },
    bridge: unknown,
  });
  assert.equal('MIDSCENE_MODEL_FAMILY' in unknownChild, false);
});
