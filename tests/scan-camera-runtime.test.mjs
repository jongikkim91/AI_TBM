import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const htmlUrl = new URL('../aicctv웹페이지.html', import.meta.url);

class TestClassList {
  constructor(initial = '') {
    this.names = new Set(initial.split(/\s+/).filter(Boolean));
  }

  add(...names) {
    names.forEach((name) => this.names.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.names.delete(name));
  }

  contains(name) {
    return this.names.has(name);
  }

  toArray() {
    return [...this.names];
  }
}

class TestElement {
  constructor(tagName, className = '') {
    this.tagName = tagName.toUpperCase();
    this.classList = new TestClassList(className);
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.listeners = new Map();
    this.textContent = '';
    this.srcObject = null;
  }

  get className() {
    return this.classList.toArray().join(' ');
  }

  set className(value) {
    this.classList = new TestClassList(value);
  }

  appendChild(child) {
    child.parentElement?.removeChild(child);
    this.children.push(child);
    child.parentElement = this;
    return child;
  }

  insertBefore(child, reference) {
    child.parentElement?.removeChild(child);
    const index = this.children.indexOf(reference);
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    child.parentElement = this;
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    child.parentElement = null;
  }

  replaceChildren(...children) {
    this.children.forEach((child) => { child.parentElement = null; });
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  remove() {
    this.parentElement?.removeChild(this);
  }

  querySelector(selector) {
    const matches = (element) => selector.startsWith('.')
      ? element.classList.contains(selector.slice(1))
      : element.tagName.toLowerCase() === selector.toLowerCase();
    const queue = [...this.children];
    while (queue.length) {
      const element = queue.shift();
      if (matches(element)) return element;
      queue.push(...element.children);
    }
    return null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) ?? []) listener(event);
  }
}

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const makeStream = () => {
  const track = { stopped: 0, stop() { this.stopped += 1; } };
  return { track, getTracks: () => [track] };
};

const cameraScriptFrom = (html) => {
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
  const script = scripts.find((candidate) => candidate.includes('window.startScanCamera=startScanCamera;'));
  assert.ok(script, 'camera lifecycle script should be present in the production HTML');
  return script;
};

async function makeRuntime({ getUserMedia, playVideo = async () => {} } = {}) {
  const html = await readFile(htmlUrl, 'utf8');
  const flow = new TestElement('section', 'scan-first-flow');
  const diagnosis = new TestElement('div', 'diagnosis-result diagnosis-pending');
  const scanPanel = new TestElement('article', 'panel scan-panel');
  const diagnosisHeading = new TestElement('div', 'section-head integrated-diagnosis-heading diagnosis-pending');
  const scanButton = new TestElement('button');
  const scanStatus = new TestElement('span');
  const scanMap = new TestElement('div', 'scan-map');
  const cameraView = new TestElement('div', 'scan-camera-view');
  const diagnostics = new TestElement('section');
  const duplicateCameraPanel = new TestElement('article', 'camera-panel');
  scanStatus.textContent = 'READY TO SCAN';
  scanPanel.appendChild(scanMap);
  diagnosis.appendChild(scanPanel);
  diagnosis.appendChild(diagnosisHeading);
  flow.appendChild(diagnosis);
  scanMap.appendChild(cameraView);
  diagnostics.appendChild(duplicateCameraPanel);

  const selectors = new Map([
    ['#scan-first-flow', flow],
    ['#diagnosis-result', diagnosis],
    ['#scan-btn', scanButton],
    ['#scan-status', scanStatus],
    ['#diagnostics .camera-panel', duplicateCameraPanel]
  ]);
  const observers = [];
  const windowListeners = new Map();
  const testWindow = {
    addEventListener(type, listener) {
      const listeners = windowListeners.get(type) ?? [];
      listeners.push(listener);
      windowListeners.set(type, listeners);
    },
    dispatch(type) {
      for (const listener of windowListeners.get(type) ?? []) listener({ type });
    }
  };
  const document = {
    querySelector: (selector) => selectors.get(selector) ?? null,
    createElement(tagName) {
      const element = new TestElement(tagName);
      if (tagName === 'video') {
        element.pause = () => {};
        element.play = () => playVideo(element);
      }
      return element;
    }
  };
  class TestMutationObserver {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() {}
    trigger() { this.callback(); }
  }
  const context = {
    document,
    navigator: { mediaDevices: getUserMedia ? { getUserMedia } : undefined },
    window: testWindow,
    MutationObserver: TestMutationObserver,
    console
  };
  vm.runInNewContext(cameraScriptFrom(html), context, { filename: 'aicctv웹페이지.html#scan-camera' });
  return { html, window: testWindow, observers, flow, diagnosis, diagnosisHeading, scanButton, scanStatus, scanMap, cameraView, duplicateCameraPanel };
}

function computedDisplay(html, classes) {
  let winner = { important: false, specificity: -1, order: -1, value: 'block' };
  let order = 0;
  const classSet = new Set(classes);
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((match) => match[1]).join('\n');
  for (const rule of styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const display = rule[2].match(/(?:^|;)\s*display\s*:\s*([^;!}]+?)\s*(!important)?\s*(?:;|$)/i);
    if (!display) continue;
    for (const rawSelector of rule[1].split(',')) {
      const selector = rawSelector.trim();
      const simple = selector.match(/^(?:div)?((?:\.[\w-]+)+)$/i);
      if (!simple) continue;
      const requiredClasses = [...simple[1].matchAll(/\.([\w-]+)/g)].map((match) => match[1]);
      if (!requiredClasses.every((name) => classSet.has(name))) continue;
      const candidate = {
        important: Boolean(display[2]),
        specificity: requiredClasses.length,
        order: order++,
        value: display[1].trim()
      };
      if (
        Number(candidate.important) > Number(winner.important)
        || (candidate.important === winner.important && candidate.specificity > winner.specificity)
        || (candidate.important === winner.important && candidate.specificity === winner.specificity && candidate.order > winner.order)
      ) winner = candidate;
    }
  }
  return winner.value;
}

test('integrated diagnosis heading computes hidden before completion and after rescan', async () => {
  const runtime = await makeRuntime({ getUserMedia: async () => { throw new Error('camera unavailable'); } });

  assert.equal(computedDisplay(runtime.html, runtime.diagnosisHeading.classList.toArray()), 'none');

  runtime.scanStatus.textContent = 'SCAN COMPLETE · 4 RISKS';
  runtime.observers[0].trigger();
  assert.equal(computedDisplay(runtime.html, runtime.diagnosisHeading.classList.toArray()), 'flex');

  runtime.scanButton.dispatchEvent({ type: 'click' });
  assert.equal(computedDisplay(runtime.html, runtime.diagnosisHeading.classList.toArray()), 'none');
});

test('getUserMedia rejection shows the non-live field-photo fallback', async () => {
  const runtime = await makeRuntime({ getUserMedia: async () => { throw new Error('permission denied'); } });

  await runtime.window.startScanCamera();

  assert.equal(runtime.cameraView.querySelector('img')?.src, 'ladle-yard-demo.png');
  assert.equal(runtime.cameraView.querySelector('.scan-camera-label')?.textContent, '카메라 연결 실패 · 현장 예시 화면');
  assert.equal(runtime.scanMap.getAttribute('aria-label'), '카메라 연결 실패 · 현장 예시 화면');
});

test('video playback failure stops and detaches the stream before showing fallback', async () => {
  const stream = makeStream();
  const runtime = await makeRuntime({
    getUserMedia: async () => stream,
    playVideo: async () => { throw new Error('autoplay blocked'); }
  });

  await runtime.window.startScanCamera();

  assert.equal(stream.track.stopped, 1);
  assert.equal(runtime.cameraView.querySelector('video'), null);
  assert.equal(runtime.cameraView.querySelector('img')?.src, 'ladle-yard-demo.png');
});

test('pagehide stops an active camera stream', async () => {
  const stream = makeStream();
  const runtime = await makeRuntime({ getUserMedia: async () => stream });
  await runtime.window.startScanCamera();
  const video = runtime.cameraView.querySelector('video');

  runtime.window.dispatch('pagehide');

  assert.equal(stream.track.stopped, 1);
  assert.equal(video.srcObject, null);
});

test('pagehide invalidates a pending camera request and stops its late stream', async () => {
  const media = deferred();
  const stream = makeStream();
  const runtime = await makeRuntime({ getUserMedia: () => media.promise });
  const request = runtime.window.startScanCamera();

  runtime.window.dispatch('pagehide');
  media.resolve(stream);
  await request;

  assert.equal(stream.track.stopped, 1);
  assert.equal(runtime.cameraView.querySelector('video'), null);
});

test('a stale successful request cannot override the newest stream and is stopped', async () => {
  const firstMedia = deferred();
  const secondMedia = deferred();
  const firstStream = makeStream();
  const secondStream = makeStream();
  let requestCount = 0;
  const runtime = await makeRuntime({ getUserMedia: () => (++requestCount === 1 ? firstMedia.promise : secondMedia.promise) });
  const firstRequest = runtime.window.startScanCamera();
  const secondRequest = runtime.window.startScanCamera();

  secondMedia.resolve(secondStream);
  await secondRequest;
  firstMedia.resolve(firstStream);
  await firstRequest;

  assert.equal(firstStream.track.stopped, 1);
  assert.equal(secondStream.track.stopped, 0);
  assert.equal(runtime.cameraView.querySelector('video')?.srcObject, secondStream);
});

test('a stale rejected request cannot replace the newest live stream with fallback', async () => {
  const firstMedia = deferred();
  const secondStream = makeStream();
  let requestCount = 0;
  const runtime = await makeRuntime({ getUserMedia: () => (++requestCount === 1 ? firstMedia.promise : Promise.resolve(secondStream)) });
  const firstRequest = runtime.window.startScanCamera();
  await runtime.window.startScanCamera();

  firstMedia.reject(new Error('stale denial'));
  await firstRequest;

  assert.equal(secondStream.track.stopped, 0);
  assert.equal(runtime.cameraView.querySelector('video')?.srcObject, secondStream);
  assert.equal(runtime.cameraView.querySelector('img'), null);
});
