import { Image } from 'expo-image';
import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { PanResponder, Pressable, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { space } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/** Pen colours: white, coral, black, yellow and green. */
const COLOURS = ['#FFFFFF', '#F2454B', '#111114', '#FFD60A', '#30D158'];
const PEN = 6;

type Mode = 'none' | 'draw' | 'text';
interface Stroke {
  colour: string;
  d: string;
}
interface Label {
  text: string;
  colour: string;
  x: number;
  y: number;
}

export interface MarkupHandle {
  /** The photo with your drawing and text on it, as a new JPEG; null when nothing was added. */
  capture: () => Promise<string | null>;
}

/**
 * Draw and add text on a photo before sending it (ADR 0057). The photo fills a frame the shape of
 * the photo itself, so what's captured is just the photo with your marks, as a new JPEG.
 */
export function PhotoMarkup({ uri, width, height, maxWidth, maxHeight, ref }: { uri: string; width?: number; height?: number; maxWidth: number; maxHeight: number; ref?: Ref<MarkupHandle> }) {
  const [mode, setMode] = useState<Mode>('none');
  const [colour, setColour] = useState(COLOURS[1]!);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [live, setLive] = useState<Stroke | null>(null);
  const [label, setLabel] = useState<Label | null>(null);
  const [typing, setTyping] = useState('');
  const canvas = useRef<ComponentRef<typeof View>>(null);

  // The frame: the photo's own shape, as large as fits.
  const ratio = width && height ? width / height : 3 / 4;
  const frameW = Math.min(maxWidth, maxHeight * ratio);
  const frameH = frameW / ratio;

  useImperativeHandle(ref, () => ({
    capture: async () => {
      if (!strokes.length && !label) return null;
      const { captureRef } = await import('react-native-view-shot');
      return captureRef(canvas.current as unknown as Parameters<typeof captureRef>[0], { format: 'jpg', quality: 0.9, result: 'tmpfile' });
    },
  }));

  // The tool and colour, for the touch handlers (kept in step after each render).
  const modeRef = useRef<Mode>(mode);
  const colourRef = useRef(colour);
  const lastDrag = useRef({ dx: 0, dy: 0 });
  useLayoutEffect(() => {
    modeRef.current = mode;
    colourRef.current = colour;
  });

  // Drawing: each touch-and-drag becomes one stroke.
  // eslint-disable-next-line react-hooks/refs -- the handlers read the refs only during a gesture, never while rendering
  const [draw] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => modeRef.current === 'draw',
      onMoveShouldSetPanResponder: () => modeRef.current === 'draw',
      onPanResponderGrant: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        setLive({ colour: colourRef.current, d: `M${x.toFixed(1)},${y.toFixed(1)}` });
      },
      onPanResponderMove: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        setLive((s) => (s ? { ...s, d: `${s.d} L${x.toFixed(1)},${y.toFixed(1)}` } : s));
      },
      onPanResponderRelease: () => {
        setLive((s) => {
          if (s) setStrokes((all) => [...all, s]);
          return null;
        });
      },
    }),
  );
  // The text label can be dragged into place.
  // eslint-disable-next-line react-hooks/refs -- as above
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_e, g) => {
        const dx = g.dx - lastDrag.current.dx;
        const dy = g.dy - lastDrag.current.dy;
        lastDrag.current = { dx: g.dx, dy: g.dy };
        setLabel((l) => (l ? { ...l, x: l.x + dx, y: l.y + dy } : l));
      },
      onPanResponderRelease: () => {
        lastDrag.current = { dx: 0, dy: 0 };
      },
    }),
  );

  const tool = (m: Mode) => {
    haptic.tap();
    if (m === 'text') {
      setTyping(label?.text ?? '');
      setMode('text');
      return;
    }
    setMode((cur) => (cur === m ? 'none' : m));
  };
  const finishText = () => {
    const t = typing.trim();
    setLabel(t ? { text: t, colour, x: label?.x ?? frameW / 2 - 60, y: label?.y ?? frameH / 3 } : null);
    setMode('none');
  };

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {/* The tools: draw, text, undo, then colours while drawing or typing. */}
      <View style={{ position: 'absolute', top: 0, right: space.md, zIndex: 5, alignItems: 'center', gap: space.sm }}>
        <ToolButton icon="scribble" label="Draw" on={mode === 'draw'} onPress={() => tool('draw')} />
        <ToolButton icon="textFormat" label="Add text" on={mode === 'text'} onPress={() => tool('text')} />
        {strokes.length || label ? (
          <ToolButton
            icon="undo"
            label="Undo"
            onPress={() => {
              haptic.tap();
              if (strokes.length) setStrokes((s) => s.slice(0, -1));
              else setLabel(null);
            }}
          />
        ) : null}
        {mode !== 'none'
          ? COLOURS.map((k) => (
              <Pressable
                key={k}
                onPress={() => {
                  haptic.tap();
                  setColour(k);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${k}`}
                accessibilityState={{ selected: colour === k }}
                style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: k, borderWidth: colour === k ? 3 : 1.5, borderColor: '#FFFFFF' }}
              />
            ))
          : null}
      </View>

      <View ref={canvas} collapsable={false} style={{ width: frameW, height: frameH, overflow: 'hidden', backgroundColor: '#000000' }} {...draw.panHandlers}>
        <Image source={{ uri }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" />
        <Svg width={frameW} height={frameH} style={{ position: 'absolute', inset: 0 }} pointerEvents="none">
          {[...strokes, ...(live ? [live] : [])].map((s, i) => (
            <Path key={i} d={s.d} stroke={s.colour} strokeWidth={PEN} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
        {label && mode !== 'text' ? (
          <View {...drag.panHandlers} style={{ position: 'absolute', left: label.x, top: label.y, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: label.colour === '#FFFFFF' ? 'rgba(0,0,0,0.45)' : 'transparent' }}>
            <Text weight="800" style={{ fontSize: 28, color: label.colour, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6 }}>
              {label.text}
            </Text>
          </View>
        ) : null}
      </View>

      {mode === 'text' ? (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: space.xl }}>
          <TextInput
            value={typing}
            onChangeText={setTyping}
            autoFocus
            multiline
            maxLength={80}
            placeholder="Type something"
            placeholderTextColor="rgba(255,255,255,0.6)"
            onBlur={finishText}
            accessibilityLabel="Text on the photo"
            style={{ alignSelf: 'stretch', fontSize: 28, fontWeight: '800', color: colour, textAlign: 'center' }}
          />
          <Pressable onPress={finishText} hitSlop={4} accessibilityRole="button" accessibilityLabel="Done" style={{ marginTop: space.lg, paddingHorizontal: 20, height: 40, borderRadius: 20, justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
            <Text variant="subheadline" weight="800" style={{ color: '#111114' }}>
              Done
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function ToolButton({ icon, label, on, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? '#FFFFFF' : 'rgba(18,18,22,0.55)',
        borderWidth: on ? 0 : 1,
        borderColor: 'rgba(255,255,255,0.35)',
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Icon name={icon} size={18} color={on ? '#111114' : '#FFFFFF'} />
    </Pressable>
  );
}
