/** 3D-visning af tavlen (indlæses først, når den bruges). */
import { useEffect, useRef, useState } from 'react';
import type { BoardDesign, Project } from '../model/types';
import { darkDrawing, useEditor } from '../store/editorStore';
import { BoardScene, type Board3DOptions, type ComponentMode } from './Board3D';

declare global {
  interface Window {
    __strlBoard3d?: BoardScene;
  }
}

export default function BoardView3D({ board, project }: { board: BoardDesign; project: Project }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const dark = useEditor(darkDrawing);
  const [opt, setOpt] = useState<Board3DOptions>({ components: 'normal', ducts: true, walls: true });

  useEffect(() => {
    const scene = new BoardScene(canvasRef.current!);
    sceneRef.current = scene;
    window.__strlBoard3d = scene;
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => scene.resize(el.clientWidth, el.clientHeight));
    ro.observe(el);
    scene.resize(el.clientWidth, el.clientHeight);
    return () => {
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
      if (window.__strlBoard3d === scene) delete window.__strlBoard3d;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.build(board, project, opt);
  }, [board, project, opt]);

  useEffect(() => {
    sceneRef.current?.setDark(dark);
  }, [dark]);

  const comp = (c: ComponentMode, label: string) => (
    <button className={opt.components === c ? 'on' : ''} onClick={() => setOpt({ ...opt, components: c })} data-comp={c}>
      {label}
    </button>
  );
  return (
    <div className="bd-3d" ref={wrapRef} data-testid="board-3d">
      <canvas ref={canvasRef} />
      <div className="bd-3d-bar">
        <span className="seg">
          {comp('normal', 'Komponenter')}
          {comp('gennemsigtig', 'Gennemsigtige')}
          {comp('skjult', 'Skjult')}
        </span>
        <label className="check">
          <input type="checkbox" checked={opt.walls} onChange={(e) => setOpt({ ...opt, walls: e.target.checked })} />
          <span>Sider</span>
        </label>
        {board.ducts && (
          <label className="check">
            <input type="checkbox" checked={opt.ducts} onChange={(e) => setOpt({ ...opt, ducts: e.target.checked })} />
            <span>Kanaler</span>
          </label>
        )}
        <span className="seg">
          <button onClick={() => sceneRef.current?.viewFrom('front')}>Forfra</button>
          <button onClick={() => sceneRef.current?.viewFrom('side')}>Fra siden</button>
          <button onClick={() => sceneRef.current?.viewFrom('top')}>Oppefra</button>
        </span>
      </div>
      <p className="bd-3d-hint">Venstre træk: drej · højre træk: panorér · hjul: zoom. Ret tavlen i 2D.</p>
    </div>
  );
}
