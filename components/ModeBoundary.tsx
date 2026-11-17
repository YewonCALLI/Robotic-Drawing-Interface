'use client';
import { Component, type ReactNode } from 'react';

/**
 * Keeps one mode's rendering error inside that mode: the rest of the studio (other modes,
 * pairing, Apply) keeps working. Give it `key={mode}` so switching modes resets it.
 */
export class ModeBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(`[mode: ${this.props.name}]`, error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-4 text-center">
        <p className="m-0 text-ui text-ink">{this.props.name} hit an error.</p>
        <p className="m-0 text-note text-sub">{this.state.error.message}</p>
      </div>
    );
  }
}
