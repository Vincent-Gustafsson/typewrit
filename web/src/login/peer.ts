import * as monaco from 'monaco-editor';

export type Peer = { name: string; color: string };

// Text inserted right after an anchor that's already in the demo source
const scenes = [
  { after: 'Lab 2: Step response', text: ', take two' },
  { after: 'rad/s.', text: ' It settles in \\textbf{0.4 s}, which is nice.' },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A scripted collaborator typing into the demo editor. Returns a function that stops it. */
export function runPeer(editor: monaco.editor.IStandaloneCodeEditor, peer: Peer) {
  const model = editor.getModel()!;
  const cursor = editor.createDecorationsCollection();
  let stopped = false;
  let ours = false;
  let visitorAt = 0;
  const listener = model.onDidChangeContent(() => { if (!ours) visitorAt = Date.now(); });

  const show = (offset: number, selection?: number) => {
    const at = model.getPositionAt(offset);
    const decorations: monaco.editor.IModelDeltaDecoration[] = [
      { range: monaco.Range.fromPositions(at), options: { beforeContentClassName: 'peer-cursor' } },
    ];
    if (selection !== undefined) {
      decorations.push({ range: monaco.Range.fromPositions(model.getPositionAt(selection), at), options: { className: 'peer-selection' } });
    }
    cursor.set(decorations);
  };
  const edit = (from: number, to: number, text: string) => {
    ours = true;
    model.pushEditOperations([], [{ range: monaco.Range.fromPositions(model.getPositionAt(from), model.getPositionAt(to)), text }], () => null);
    ours = false;
  };
  const anchor = (after: string) => {
    const i = model.getValue().indexOf(after);
    return i < 0 ? undefined : model.getOffsetAt(model.getPositionAt(i + after.length));
  };
  // Waits, and longer while the visitor is typing
  const pause = async (ms: number) => {
    await sleep(ms);
    while (!stopped && Date.now() - visitorAt < 2500) await sleep(500);
  };

  (async () => {
    await pause(1800);
    while (!stopped) {
      const typed: { after: string; text: string }[] = [];
      for (const scene of scenes) {
        let start = anchor(scene.after);
        if (start === undefined) continue;
        show(start);
        await pause(700);
        for (let i = 1; i <= scene.text.length && !stopped; i++) {
          start = anchor(scene.after);
          if (start === undefined) break;
          edit(start + i - 1, start + i - 1, scene.text[i - 1]);
          show(start + i);
          await pause(45 + Math.random() * 90);
        }
        typed.push(scene);
        await pause(2200);
      }
      await pause(2500);
      for (const scene of typed.reverse()) {
        const start = anchor(scene.after);
        if (stopped || start === undefined) continue;
        const end = start + scene.text.length;
        if (model.getValue().slice(start, end) !== scene.text) continue;
        show(end, start);
        await pause(900);
        edit(start, end, '');
        show(start);
        await pause(900);
      }
      await pause(1500);
    }
  })();

  return () => {
    stopped = true;
    listener.dispose();
    cursor.clear();
  };
}
