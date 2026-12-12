import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConversationViewer } from '../../src/components/conversation-viewer';
import { syntheticConversation } from '../../src/lib/fixtures/synthetic';

function renderViewer(options?: { initialIncludeAttachments?: boolean }): string {
  return renderToStaticMarkup(
    createElement(ConversationViewer, {
      conversation: syntheticConversation,
      ...(options?.initialIncludeAttachments !== undefined
        ? { initialIncludeAttachments: options.initialIncludeAttachments }
        : {}),
    })
  );
}

describe('sharing preview attachment notices', () => {
  it('does not show the recipient filename warning by default', () => {
    const html = renderViewer();
    expect(html).not.toContain('file names are visible to recipients');
  });

  it('warns in the snapshot preview that file names are visible when attachment sharing is enabled', () => {
    const html = renderViewer({ initialIncludeAttachments: true });
    expect(html).toContain('file names are visible to recipients');
  });

  it('explains that attachment sharing is metadata only and excludes file contents', () => {
    const html = renderViewer();
    expect(html).toMatch(/metadata only/i);
    expect(html).toContain('Actual attachment contents are never included');
  });

  it('states that actual attachment contents are never included when the warning is shown', () => {
    const html = renderViewer({ initialIncludeAttachments: true });
    expect(html).toContain('actual attachment contents are never included');
    expect(html).toMatch(/metadata only/i);
  });
});
