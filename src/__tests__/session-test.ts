import type { NativeSession } from '../ExpoGroupActivitiesModule';

type Handler = (event: any) => void;
const mockHandlers: Record<string, Set<Handler>> = {};
const mockNative = {
  addListener: (name: string, handler: Handler) => {
    (mockHandlers[name] ??= new Set()).add(handler);
    return { remove: () => mockHandlers[name].delete(handler) };
  },
  getSession: jest.fn(async () => null),
  isEligible: jest.fn(async () => true),
  startActivity: jest.fn(async () => 'started'),
  join: jest.fn(async () => {}),
  leave: jest.fn(async () => {}),
  end: jest.fn(async () => {}),
  send: jest.fn(async () => {}),
};
jest.mock('../ExpoGroupActivitiesModule', () => ({
  __esModule: true,
  get default() {
    return mockNative;
  },
}));

const api: typeof import('../index') = require('../index');
const emit = (name: string, event: unknown) =>
  [...(mockHandlers[name] ?? [])].forEach((h) => h(event));

const info = (id: string): NativeSession => ({
  id,
  activity: {
    type: 'draw',
    title: 'Draw',
    subtitle: null,
    category: 'create',
    fallbackUrl: null,
    data: '{"room":7}',
  },
  state: 'waiting',
  participants: ['me'],
  localParticipant: 'me',
  isInitiator: true,
});

function open(id: string) {
  let session: any;
  emit('onSession', info(id));
  api.addSessionListener((s) => (session = s)).remove();
  return session as import('../index').GroupSession;
}

test('fills in the defaults of an activity', async () => {
  await api.startActivity({ type: 'draw', title: 'Draw', data: { room: 7 } });
  expect(mockNative.startActivity).toHaveBeenCalledWith({
    type: 'draw',
    title: 'Draw',
    subtitle: null,
    category: 'generic',
    fallbackUrl: null,
    data: '{"room":7}',
  });
});

test('a listener added late still gets the current session, once', () => {
  const session = open('late');
  expect(session.activity.data).toEqual({ room: 7 });
  const listener = jest.fn();
  api.addSessionListener(listener);
  emit('onSession', info('late'));
  expect(listener).toHaveBeenCalledTimes(1);
});

test('messages only reach their own session', () => {
  const session = open('a');
  const got = jest.fn();
  session.addMessageListener(got);
  emit('onMessage', { sessionId: 'other', message: '1', from: 'x' });
  emit('onMessage', { sessionId: 'a', message: '{"x":1}', from: 'friend' });
  expect(got.mock.calls).toEqual([[{ x: 1 }, 'friend']]);
});

test('tracks who is there, and tells who just arrived', () => {
  const session = open('b');
  const got = jest.fn();
  session.addParticipantsListener(got);
  emit('onParticipantsChange', {
    sessionId: 'b',
    participants: ['me', 'you'],
    joined: ['you'],
    left: [],
  });
  expect(session.participants).toEqual(['me', 'you']);
  expect(got).toHaveBeenCalledWith({ participants: ['me', 'you'], joined: ['you'], left: [] });
});

test('sends JSON, to everyone or to some, and refuses what JSON cannot hold', async () => {
  const session = open('c');
  await session.send({ x: 1 });
  expect(mockNative.send).toHaveBeenLastCalledWith('c', '{"x":1}', { to: null, reliable: true });
  await session.send(null, { to: ['you'], reliable: false });
  expect(mockNative.send).toHaveBeenLastCalledWith('c', 'null', { to: ['you'], reliable: false });
  await expect(session.send(undefined as any)).rejects.toMatchObject({
    code: 'ERR_INVALID_MESSAGE',
  });
});

test('after the end: one event, no more messages, and new listeners get nothing', () => {
  const session = open('d');
  const state = jest.fn();
  const message = jest.fn();
  session.addStateListener(state);
  session.addMessageListener(message);
  emit('onStateChange', { sessionId: 'd', state: 'ended', reason: 'bye' });
  emit('onStateChange', { sessionId: 'd', state: 'ended', reason: null });
  emit('onMessage', { sessionId: 'd', message: '1', from: 'x' });
  expect(state.mock.calls).toEqual([['ended', 'bye']]);
  expect(message).not.toHaveBeenCalled();
  const late = jest.fn();
  api.addSessionListener(late);
  expect(late).not.toHaveBeenCalled();
});
