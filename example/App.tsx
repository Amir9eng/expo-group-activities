import { startActivity, useGroupSession } from 'expo-group-activities';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { draw, merge, toPath, type Message, type Point, type Stroke } from './board';

const COLORS = ['#4f46e5', '#e11d48', '#059669', '#d97706', '#0891b2', '#7c3aed'];

export default function App() {
  const size = useWindowDimensions().width - 40;
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [fingers, setFingers] = useState<Record<string, Point | null>>({});
  const [delay, setDelay] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const board = useRef<Stroke[]>([]);
  board.current = strokes;

  const { session, participants, isEligible } = useGroupSession<Message>({
    onMessage(message, from, current) {
      if (message.kind === 'draw') setStrokes((all) => draw(all, message));
      if (message.kind === 'finger') setFingers((all) => ({ ...all, [from]: message.at }));
      if (message.kind === 'board') setStrokes((all) => merge(all, message.strokes));
      if (message.kind === 'clear') setStrokes([]);
      if (message.kind === 'ping')
        current.send({ ...message, kind: 'pong' }, { to: [from] }).catch(show);
      if (message.kind === 'pong') setDelay((Date.now() - message.sentAt) / 2); // there and back, so half
    },
    onParticipantsChange({ joined, left }, current) {
      setFingers((all) =>
        Object.fromEntries(Object.entries(all).filter(([id]) => !left.includes(id)))
      );
      // Everyone sends their board to newcomers, who do the same. That's more than needed, but it always ends up the
      // same on every phone, even if people join at the same moment. `merge` doesn't mind repeats.
      const newcomers = joined.filter((id) => id !== current.localParticipant);
      if (newcomers.length && board.current.length) {
        current.send({ kind: 'board', strokes: board.current }, { to: newcomers }).catch(show);
      }
    },
  });
  const show = (e: { code?: string; message: string }) => setNote(`${e.code}: ${e.message}`);

  const others = participants.length - 1;
  useEffect(() => {
    setFingers({});
    setDelay(null);
    if (!session || others < 1) return;
    const timer = setInterval(() => {
      session.send({ kind: 'ping', sentAt: Date.now() }).catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [session, others]);

  const colorOf = (id: string) => COLORS[Math.max(0, participants.indexOf(id)) % COLORS.length];
  const color = session ? colorOf(session.localParticipant) : COLORS[0];

  // The responder is created once, so it reads the newest values from here.
  const now = useRef({ session, color, size });
  now.current = { session, color, size };

  const responder = useMemo(() => {
    let id = '';
    let points: Point[] = [];
    let sent = 0;
    let lastSend = 0;

    const flush = () => {
      if (sent === points.length) return;
      const message: Message = {
        kind: 'draw',
        id,
        color: now.current.color,
        from: sent,
        points: points.slice(sent),
      };
      sent = points.length;
      lastSend = Date.now();
      now.current.session?.send(message).catch(show);
    };
    const add = (x: number, y: number) => {
      const { size, color, session } = now.current;
      const point: Point = [+(x / size).toFixed(4), +(y / size).toFixed(4)];
      points.push(point);
      const from = points.length - 1;
      const stroke = id;
      setStrokes((all) => draw(all, { kind: 'draw', id: stroke, color, from, points: [point] }));
      if (Date.now() - lastSend > 40) {
        flush(); // about 25 messages a second is smooth enough, and kind to the network
        session?.send({ kind: 'finger', at: point }, { reliable: false }).catch(() => {});
      }
    };
    const finish = () => {
      flush();
      now.current.session?.send({ kind: 'finger', at: null }).catch(() => {});
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: e }) => {
        id = `${now.current.session?.localParticipant ?? 'me'}-${Date.now()}`;
        points = [];
        sent = 0;
        lastSend = 0;
        add(e.locationX, e.locationY);
      },
      onPanResponderMove: ({ nativeEvent: e }) => add(e.locationX, e.locationY),
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  const share = async () => {
    setNote('');
    try {
      const result = await startActivity({
        type: 'drawing',
        title: 'Draw together',
        subtitle: 'A board you all draw on',
        category: 'create',
      });
      if (result === 'alone') setNote('Drawing on your own');
    } catch (e) {
      show(e as Error);
    }
  };

  const clear = () => {
    setStrokes([]);
    session?.send({ kind: 'clear' }).catch(show);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Draw together</Text>
        <Pressable testID="clear" onPress={clear} hitSlop={12}>
          <Text style={styles.red}>Clear</Text>
        </Pressable>
      </View>

      <View style={styles.people}>
        {session ? (
          participants.map((id) => (
            <View key={id} style={[styles.person, { backgroundColor: colorOf(id) }]}>
              <Text style={styles.personText}>
                {id === session.localParticipant ? 'You' : 'Friend'}
              </Text>
            </View>
          ))
        ) : (
          <Text style={styles.muted} testID="status">
            {isEligible ? 'You are in a call: share the board' : 'Pick someone to draw with'}
          </Text>
        )}
        {delay != null && <Text style={styles.muted}>{Math.round(delay)} ms apart</Text>}
      </View>

      <View
        style={[styles.board, { width: size, height: size }]}
        testID="board"
        {...responder.panHandlers}>
        <Svg width={size} height={size} pointerEvents="none">
          {strokes.map((stroke) => (
            <Path
              key={stroke.id}
              d={toPath(stroke, size)}
              stroke={stroke.color}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
          {Object.entries(fingers).map(
            ([id, at]) =>
              at && (
                <Circle
                  key={id}
                  cx={at[0] * size}
                  cy={at[1] * size}
                  r={14}
                  fill={colorOf(id)}
                  opacity={0.3}
                />
              )
          )}
        </Svg>
      </View>

      {session ? (
        <View style={styles.row}>
          <Button testID="leave" title="Leave" onPress={() => session.leave().catch(show)} quiet />
          <Button
            testID="end"
            title="End for everyone"
            onPress={() => session.end().catch(show)}
            quiet
          />
        </View>
      ) : (
        <View style={styles.row}>
          <Button testID="share" title="Share with SharePlay" onPress={share} />
        </View>
      )}
      <Text style={styles.muted} testID="note">
        {note}
      </Text>
    </View>
  );
}

type ButtonProps = { title: string; onPress: () => void; testID: string; quiet?: boolean };

function Button({ title, onPress, testID, quiet }: ButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={[styles.button, quiet && styles.buttonQuiet]}>
      <Text style={[styles.buttonText, quiet && styles.buttonTextQuiet]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f3f7', padding: 20, paddingTop: 72, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 32, fontWeight: '700', color: '#0f172a' },
  red: { fontSize: 17, fontWeight: '600', color: '#dc2626' },
  muted: { fontSize: 15, color: '#64748b' },
  people: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  person: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  personText: { color: 'white', fontWeight: '600' },
  board: { borderRadius: 24, backgroundColor: 'white', overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flexGrow: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    backgroundColor: '#4f46e5',
  },
  buttonQuiet: { backgroundColor: '#e2e8f0' },
  buttonText: { color: 'white', fontSize: 17, fontWeight: '600' },
  buttonTextQuiet: { color: '#334155' },
});
