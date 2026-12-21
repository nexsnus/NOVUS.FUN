import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import { Parser } from "expr-eval";
import "./style.css";

const SERVER = import.meta.env.VITE_SERVER_URL || "http://localhost:3001";
const socket = io(SERVER, { autoConnect: true });
const parser = new Parser();
const XMIN = -10, XMAX = 10, YMIN = -8, YMAX = 8;

function GameCanvas({ expression, target, lastShot }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const px = x => (x - XMIN) / (XMAX - XMIN) * w;
    const py = y => h - (y - YMIN) / (YMAX - YMIN) * h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#101827";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(148,163,184,.13)";
    ctx.lineWidth = 1;
    for (let x = XMIN; x <= XMAX; x++) {
      ctx.beginPath(); ctx.moveTo(px(x), 0); ctx.lineTo(px(x), h); ctx.stroke();
    }
    for (let y = YMIN; y <= YMAX; y++) {
      ctx.beginPath(); ctx.moveTo(0, py(y)); ctx.lineTo(w, py(y)); ctx.stroke();
    }
    ctx.strokeStyle = "#718096";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px(0), 0); ctx.lineTo(px(0), h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, py(0)); ctx.lineTo(w, py(0)); ctx.stroke();

    const drawCurve = (expr, color, width) => {
      if (!expr) return;
      try {
        const ast = parser.parse(expr);
        if (ast.variables().some(v => v !== "x")) return;
        ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width;
        let pen = false;
        for (let x = XMIN; x <= XMAX; x += 0.025) {
          const y = ast.evaluate({ x });
          if (!Number.isFinite(y) || Math.abs(y) > 100 || y < YMIN - 3 || y > YMAX + 3) { pen = false; continue; }
          if (!pen) { ctx.moveTo(px(x), py(y)); pen = true; }
          else ctx.lineTo(px(x), py(y));
        }
        ctx.stroke();
      } catch {}
    };

    if (lastShot?.expression) drawCurve(lastShot.expression, "#64748b", 2);
    drawCurve(expression, "#60e6bd", 3);

    if (target) {
      ctx.beginPath(); ctx.arc(px(target.x), py(target.y), 8, 0, Math.PI * 2);
      ctx.fillStyle = "#fbbf24"; ctx.fill();
      ctx.strokeStyle = "#fff4c2"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#f8fafc"; ctx.font = "13px sans-serif";
      ctx.fillText("Ziel", px(target.x) + 12, py(target.y) - 10);
    }
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px sans-serif";
    ctx.fillText("x", w - 18, py(0) - 8); ctx.fillText("y", px(0) + 8, 16);
  }, [expression, target, lastShot]);
  return <canvas ref={canvasRef} width="900" height="520" />;
}

function App() {
  const [page, setPage] = useState("home");
  const [name, setName] = useState("Spieler");
  const [codeInput, setCodeInput] = useState("");
  const [room, setRoom] = useState(null);
  const [expression, setExpression] = useState("0.08*x^2");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    const onState = state => setRoom(state);
    socket.on("room-state", onState);
    return () => socket.off("room-state", onState);
  }, []);

  const isMyTurn = room?.started && room.players[room.turnIndex]?.id === socket.id;
  const preview = useMemo(() => {
    try {
      const ast = parser.parse(expression);
      if (ast.variables().some(v => v !== "x")) throw new Error("Nur x ist als Variable erlaubt.");
      ast.evaluate({ x: 1 });
      setPreviewError("");
      return true;
    } catch (e) {
      setPreviewError(e.message || "Ungültiger Ausdruck");
      return false;
    }
  }, [expression]);

  const createRoom = () => {
    socket.emit("create-room", { name }, result => {
      if (result?.ok) { setRoom(result.room); setMessage("Raum erstellt. Teile den Code mit anderen!"); }
      else setMessage(result?.error || "Raum konnte nicht erstellt werden.");
    });
  };
  const joinRoom = () => {
    socket.emit("join-room", { name, code: codeInput }, result => {
      if (result?.ok) { setRoom(result.room); setMessage("Du bist beigetreten."); }
      else setMessage(result?.error || "Beitritt fehlgeschlagen.");
    });
  };
  const start = () => socket.emit("start-game", { code: room.code });
  const submit = () => {
    if (!preview || !isMyTurn || busy) return;
    setBusy(true);
    socket.emit("submit-curve", { code: room.code, expression }, result => {
      setBusy(false);
      if (result?.ok) setMessage(`Kurve eingereicht: ${result.points} Punkte (Abstand ${result.distance}).`);
      else setMessage(result?.error || "Eingabe fehlgeschlagen.");
    });
  };

  return <main className="shell">
    {page === "home" ? <div className="home-page">
      <header className="home-header">
        <div className="brand-mark">✳</div>
        <div><div className="eyebrow">EINE SAMMLUNG KLEINER IDEEN</div><h1>NOVUS<span>.FUN</span></h1></div>
        <div className="home-nav">BROWSER-GAMES <span>·</span> EXPERIMENTE <span>·</span> KURIOSITÄTEN</div>
      </header>
      <section className="home-hero">
        <div className="hero-copy"><p className="eyebrow">WILLKOMMEN IM INTERNET-SPIELPLATZ</p><h2>Kleine Spiele.<br/><em>Große Ideen.</em></h2><p>Ein Ort für kreative Browser-Spiele und kleine Experimente. Einfach öffnen und losspielen – ganz ohne Download.</p><div className="hero-meta"><span className="live-dot"/> <span>1 SPIEL BEREIT</span><span className="meta-divider">/</span><span>NEUE IDEEN IN ARBEIT</span></div></div>
        <div className="hero-art" aria-label="Abstrakte Kurvenillustration"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/><div className="art-star">✳</div><div className="art-label">IDEEN IN<br/>BEWEGUNG</div></div>
      </section>
      <section className="games-section"><div className="section-heading"><div><p className="eyebrow">DIE SAMMLUNG</p><h3>Was möchtest du spielen?</h3></div><span className="game-count">01 / 01 SPIELE</span></div>
        <div className="game-grid">
          <button className="game-card featured-card" onClick={() => setPage("game")}>
            <div className="card-art curve-art"><span className="card-number">01</span><svg viewBox="0 0 420 190" role="img" aria-label="Mathematische Kurven"><path d="M0 95 H420 M210 0 V190"/><path className="curve-a" d="M0 160 C75 155 85 25 210 25 S345 155 420 160"/><path className="curve-b" d="M0 30 Q110 190 210 95 T420 155"/><circle cx="300" cy="55" r="6"/></svg><span className="art-tag">MATHE × MULTIPLAYER</span></div>
            <div className="card-info"><div><h4>Graph Clash</h4><p>Zeichne die Kurve, die das Ziel schlägt.</p></div><span className="card-arrow">↗</span></div>
            <div className="card-bottom"><span><i className="ready-dot"/> JETZT SPIELBAR</span><span>2–4 SPIELER</span></div>
          </button>
          <div className="game-card coming-card"><div className="coming-art"><span className="card-number">02</span><div className="shape-stack"><b>?</b><b>✳</b><b>◌</b></div><span className="art-tag">EIN KLEINES EXPERIMENT</span></div><div className="card-info"><div><h4>Something Strange</h4><p>Eine neue Idee ist unterwegs.</p></div><span className="lock-mark">✦</span></div><div className="card-bottom"><span>IN VORBEREITUNG</span><span>BALD</span></div></div>
          <div className="game-card coming-card third-card"><div className="coming-art third-art"><span className="card-number">03</span><div className="mini-sun">☼</div><span className="art-tag">MEHR ZUM ENTDECKEN</span></div><div className="card-info"><div><h4>Next up</h4><p>Der nächste Spielplatz entsteht.</p></div><span className="lock-mark">✦</span></div><div className="card-bottom"><span>IN VORBEREITUNG</span><span>BALD</span></div></div>
        </div>
      </section>
      <footer className="home-footer"><span>NOVUS.FUN © 2026</span><span>GEMACHT FÜR NEUGIERIGE MENSCHEN</span><span>KEIN DOWNLOAD. NUR SPIELEN.</span></footer>
    </div> : <><header>
      <div className="brand-mark">∿</div>
      <div><div className="eyebrow">MATHE-MULTIPLAYER</div><h1>Graph Clash</h1></div>
      <div className="online"><span /> LIVE ROOMS</div>
    </header>

    {!room ? <section className="lobby panel">
      <div className="intro">
        <p className="eyebrow">FINDE DEINE KURVE</p>
        <h2>Mathe wird zum<br/><em>Wettbewerb.</em></h2>
        <p>Erstelle eine Runde oder tritt mit einem Raumcode bei. Wer zeichnet die Kurve, die dem Ziel am nächsten kommt?</p>
      </div>
      <div className="lobby-controls">
        <label>DEIN NAME<input value={name} maxLength="18" onChange={e => setName(e.target.value)} /></label>
        <button className="primary" onClick={createRoom}>Raum erstellen <span>↗</span></button>
        <div className="or">ODER MIT CODE BEITRETEN</div>
        <div className="join-row"><input placeholder="RAUMCODE" value={codeInput} maxLength="4" onChange={e => setCodeInput(e.target.value.toUpperCase())}/><button onClick={joinRoom}>Beitreten</button></div>
        {message && <p className="message">{message}</p>}
      </div>
    </section> : <>
      <section className="game-top">
        <div><p className="eyebrow">SPIELRAUM</p><div className="room-code">{room.code}</div></div>
        <div className="round">RUNDE <strong>{room.round}</strong></div>
        <div className="status">{room.status}</div>
      </section>
      <section className="game-layout">
        <div className="panel board-panel">
          <div className="board-heading"><div><p className="eyebrow">KOORDINATENSYSTEM</p><h2>Finde die passende Kurve</h2></div><div className="target-key"><span/> Zielpunkt</div></div>
          <GameCanvas expression={expression} target={room.target} lastShot={room.lastShot}/>
          <div className="axis-note">x: −10 bis 10 <span>·</span> y: −8 bis 8</div>
        </div>
        <aside className="side">
          <div className="panel turn-panel">
            <p className="eyebrow">AM ZUG</p>
            <h3>{room.players[room.turnIndex]?.name || "—"}</h3>
            <p>{isMyTurn ? "Du bist dran – gib deine Funktion ein." : "Warte, bis du an der Reihe bist."}</p>
            <label className="function-label">y = f(x)<input value={expression} disabled={!isMyTurn} onChange={e => setExpression(e.target.value)} spellCheck="false"/></label>
            <div className="examples"><button disabled={!isMyTurn} onClick={() => setExpression("0.08*x^2")}>Parabel</button><button disabled={!isMyTurn} onClick={() => setExpression("2*sin(x)")}>Welle</button><button disabled={!isMyTurn} onClick={() => setExpression("0.5*x+1")}>Gerade</button></div>
            {previewError && <p className="error">{previewError}</p>}
            <button className="primary submit" disabled={!isMyTurn || !preview || busy} onClick={submit}>{busy ? "Wird gesendet…" : "Kurve einreichen ↗"}</button>
            {message && <p className="message">{message}</p>}
          </div>
          <div className="panel players-panel">
            <p className="eyebrow">RANGLISTE</p>
            {room.players.map((p, i) => <div className={`player ${room.turnIndex === i ? "active" : ""}`} key={p.id}><div className="avatar">{p.name.slice(0,1).toUpperCase()}</div><span>{p.name}{p.id === socket.id ? " (Du)" : ""}</span><strong>{p.score}</strong></div>)}
            {!room.started && <button className="primary start" disabled={room.players.length < 2 || room.players[0]?.id !== socket.id} onClick={start}>{room.players.length < 2 ? "Warte auf Mitspieler…" : "Spiel starten"}</button>}
          </div>
          {room.lastShot && <div className="last-shot">Letzte Kurve: <strong>{room.lastShot.player}</strong> · {room.lastShot.points} Punkte</div>}
        </aside>
      </section>
    </>}
    <footer><button className="back-home" onClick={() => { setRoom(null); setMessage(""); setPage("home"); }}>← ZUR STARTSEITE</button><span>GRAPH CLASH · 2–4 SPIELER</span></footer></>}
  </main>;
}

createRoot(document.getElementById("root")).render(<App />);
