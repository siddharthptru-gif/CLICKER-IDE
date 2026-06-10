import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** Label shown in the fallback UI ("Editor", "Chat", "Terminal", ...). */
  scope: string;
  /** Optional callback so the parent can clear streams / runs on crash. */
  onReset?: () => void;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Per-region error boundary so a thrown render or effect inside one feature
 * (chat stream, agent log, terminal, editor) doesn't blank the whole app.
 *
 * The fallback gives the user a way to recover the section without restarting
 * — a refresh button that resets local state and remounts the children.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      window.clicker?.telemetry?.track('renderer.error', {
        scope: this.props.scope,
        message: error.message.slice(0, 200),
      });
    } catch {
      /* telemetry is opt-in; never let it cascade */
    }
    // Surface to devtools so we don't lose the trace.
    // eslint-disable-next-line no-console
    console.error(`[ErrorBoundary:${this.props.scope}]`, error, info);
  }

  handleReset = (): void => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="errorboundary">
          <div className="errorboundary__title">{this.props.scope} crashed</div>
          <pre className="errorboundary__msg">{this.state.error.message}</pre>
          <button className="errorboundary__btn" onClick={this.handleReset}>
            Recover
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
