import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
class Boundary extends React.Component<
  { children: React.ReactNode },
  { error: string }
> {
  state = { error: "" };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? (
      <main
        style={{
          padding: 40,
          color: "#eee",
          background: "#151922",
          fontFamily: "system-ui",
        }}
      >
        <h1>WrkCord paused</h1>
        <p>{this.state.error}</p>
        <p>
          Your persisted drafts remain in recovery storage. Reload this
          workspace to retry.
        </p>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <App />
  </Boundary>,
);
