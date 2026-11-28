import React, { useEffect, useRef } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { API } from "./api";
export function Terminal({ api, root }: { api: API; root: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const terminal = new XTerminal({
      fontSize: 12,
      scrollback: 2000,
      allowProposedApi: false,
      theme: {
        background: "#11151d",
        foreground: "#d7dfeb",
        cursor: "#a99aff",
      },
      convertEol: true,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host.current!);
    fit.fit();
    // Refuse OSC 52 clipboard writes from process output.
    terminal.parser.registerOscHandler(52, () => true);
    const ws = api.socket();
    let id = "";
    let disposed = false;
    ws.onopen = () =>
      ws.send(JSON.stringify({ type: "auth", token: api.token }));
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === "ready")
        ws.send(
          JSON.stringify({
            type: "terminal.open",
            root,
            cols: terminal.cols,
            rows: terminal.rows,
          }),
        );
      if (m.type === "terminal.opened") id = m.id;
      if (m.type === "terminal.data") terminal.write(m.data);
      if (m.type === "terminal.exit") terminal.writeln("\r\n[Terminal exited]");
      if (m.type === "error") terminal.writeln(`\r\n${m.error}`);
    };
    ws.onclose = () => {
      if (!disposed) terminal.writeln("\r\n[Disconnected — terminal stopped]");
    };
    ws.onerror = () => {};
    const input = terminal.onData((data) => {
      if (id && ws.readyState === 1)
        ws.send(JSON.stringify({ type: "terminal.input", id, data }));
    });
    const resize = new ResizeObserver(() => {
      fit.fit();
      if (id && ws.readyState === 1)
        ws.send(
          JSON.stringify({
            type: "terminal.resize",
            id,
            cols: terminal.cols,
            rows: terminal.rows,
          }),
        );
    });
    resize.observe(host.current!);
    return () => {
      disposed = true;
      resize.disconnect();
      input.dispose();
      ws.close();
      terminal.dispose();
    };
  }, [api, root]);
  return <div className="terminal-host" ref={host} />;
}
