// A fault while drawing costs only the part it is in: the rest of the window, and all work, go on.
import { Component, type ReactNode } from 'react';
import { useOffice } from '../store';
import { useText } from '../text';
import { openBrowser } from '../web';
import { Dialog, IconButton } from './parts';

type What = 'chat' | 'chats' | 'window' | 'browser' | 'course';
interface Props { what: What; /** Another one of these is another thing, and is tried by itself. */ of?: string; width?: number; children: ReactNode }

export class Safe extends Component<Props, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  override componentDidUpdate(before: Props): void { if (this.state.failed && before.of !== this.props.of) this.again(); }
  private readonly again = (): void => this.setState({ failed: false });
  override render(): ReactNode {
    return this.state.failed ? <Missing what={this.props.what} width={this.props.width} again={this.again} /> : this.props.children;
  }
}

function Missing({ what, width, again }: { what: What; width?: number | undefined; again: () => void }) {
  const text = useText();
  const said = <><p>{text.missing[what]}</p><button type="button" onClick={again}>{text.retry}</button></>;
  if (what === 'course') return <div className="missing-part" role="alert">{said}</div>;
  if (what === 'window') return <Dialog title="Bot Office" onClose={() => useOffice.setState({ window: null })}><div className="missing" role="alert">{said}</div></Dialog>;
  if (what === 'chats') return <nav className="chats" aria-label={text.chats}><div className="missing" role="alert">{said}</div></nav>;
  // closed, the office shows by itself what waits for the CEO
  const close = (): void => { if (what === 'chat') useOffice.setState({ chat: 'closed' }); else openBrowser(false); };
  return (
    <section className={what} style={{ width: width || undefined }}>
      <header className="missing-top"><span className="grow" /><IconButton icon="close" data-do="close" label={text.close} onClick={close} /></header>
      <div className="missing" role="alert">{said}</div>
    </section>
  );
}
