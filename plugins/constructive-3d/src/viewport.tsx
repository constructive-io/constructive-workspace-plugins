import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { Button } from '@constructive-io/ui/button';
import {
  Constructive3DPlayer,
  Constructive3DViewControls,
  type ViewState,
} from '@constructive-3d/threejs';
import { RotateCcw } from 'lucide-react';
import { WebGLRenderer } from 'three';

import { compile, describe } from './compile.ts';

export type ViewportProps = {
  /** Constructive3D scene text. A new text rebuilds the scene and keeps the view. */
  text: string;
  label: string;
  className?: string;
  /** Overlaid on the canvas, for legends and readouts. */
  children?: ReactNode;
};

export function Viewport({ text, label, className, children }: ViewportProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<WebGLRenderer>(null);
  const controls = useRef<Constructive3DViewControls>(null);
  const view = useRef<ViewState>(undefined);
  const compiled = useMemo(() => compile(text), [text]);
  const [failure, setFailure] = useState('');

  useEffect(
    () => () => {
      renderer.current?.dispose();
      renderer.current = null;
    },
    []
  );

  useEffect(() => {
    const element = canvas.current;
    if (!element || !compiled.scene) return;
    let player: Constructive3DPlayer | undefined;
    let observer: ResizeObserver | undefined;
    try {
      renderer.current ??= new WebGLRenderer({
        canvas: element,
        antialias: true,
        alpha: true,
      });
      renderer.current.setClearColor(0x000000, 0);
      const r = renderer.current;
      player = new Constructive3DPlayer(compiled.scene, {
        canvas: element,
        renderer: r,
      });
      const current = new Constructive3DViewControls(player, element, {
        fly: false,
      });
      controls.current = current;
      const draw = () => {
        const { width, height } = element.getBoundingClientRect();
        const ratio = window.devicePixelRatio || 1;
        r.setSize(
          Math.max(1, Math.round(width * ratio)),
          Math.max(1, Math.round(height * ratio)),
          false
        );
        const frame = player?.renderFrame(0);
        setFailure(
          frame && 'diagnostics' in frame ? describe(frame.diagnostics) : ''
        );
      };
      draw();
      if (view.current) current.setView(view.current);
      observer = new ResizeObserver(draw);
      observer.observe(element);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    }
    return () => {
      observer?.disconnect();
      if (controls.current) {
        view.current = controls.current.getView();
        controls.current.dispose();
        controls.current = null;
      }
      player?.dispose();
    };
  }, [compiled]);

  const error = compiled.error ?? failure;
  return (
    <div
      className={[
        'relative isolate min-h-0 flex-1 overflow-hidden bg-gradient-to-b from-muted/60 to-transparent',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        tabIndex={0}
        className="absolute inset-0 size-full touch-none outline-none"
      />
      {children}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Reset view"
        title="Reset view"
        className="absolute top-2 right-2 z-20 text-muted-foreground hover:text-foreground"
        onClick={() => {
          view.current = undefined;
          controls.current?.reset();
        }}
      >
        <RotateCcw />
      </Button>
      {error && (
        <p
          role="alert"
          className="absolute inset-x-3 bottom-3 rounded-md bg-destructive/10 px-3 py-2 font-mono text-xs whitespace-pre-wrap text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
