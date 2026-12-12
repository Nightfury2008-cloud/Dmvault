import { parseFragment } from 'parse5';
import { ImportParseError } from './errors';
import {
  MAX_HTML_MESSAGES,
  MAX_HTML_TAG_TOKENS,
  MAX_MESSAGE_CHARS,
  MAX_TEXT_FILE_BYTES,
} from './limits';
import type { Conversation, Message } from '../domain/models';

interface HtmlAttribute {
  name: string;
  value: string;
}

interface HtmlElementNode {
  nodeName: string;
  tagName: string;
  attrs: HtmlAttribute[];
  childNodes: HtmlNode[];
}

interface HtmlTextNode {
  nodeName: '#text';
  value: string;
}

type HtmlNode = HtmlElementNode | HtmlTextNode;

function isElementNode(node: HtmlNode): node is HtmlElementNode {
  return typeof (node as HtmlElementNode).tagName === 'string';
}

function isTextNode(node: HtmlNode): node is HtmlTextNode {
  return node.nodeName === '#text';
}

function attributeValue(attrs: HtmlAttribute[] | undefined, name: string): string | undefined {
  return attrs?.find((attr) => attr.name === name)?.value;
}

function classValue(attrs: HtmlAttribute[] | undefined): string {
  return attributeValue(attrs, 'class') ?? '';
}

function hasClassToken(attrs: HtmlAttribute[] | undefined, token: string): boolean {
  return classValue(attrs).split(/\s+/).includes(token);
}

function isMessageElement(node: HtmlElementNode): boolean {
  return hasClassToken(node.attrs, 'message');
}

function isTimestampElement(node: HtmlElementNode): boolean {
  return hasClassToken(node.attrs, 'timestamp');
}

function parseHtmlTree(html: string): HtmlNode[] {
  const fragment = parseFragment(html) as unknown as { childNodes: HtmlNode[] };
  return fragment.childNodes;
}

function extractContent(element: HtmlElementNode): string {
  let text = '';
  const walk = (nodes: HtmlNode[]) => {
    for (const node of nodes) {
      if (isTextNode(node)) {
        text += node.value;
      } else if (isElementNode(node)) {
        // Exclude script and style content.
        if (node.tagName === 'script' || node.tagName === 'style') {
          continue;
        }
        // Exclude timestamp sub-elements from the message content.
        if (isTimestampElement(node)) {
          continue;
        }
        walk(node.childNodes);
      }
    }
  };
  walk(element.childNodes);
  return text.replace(/\s+/g, ' ').trim();
}

function extractTimestamp(element: HtmlElementNode): number | undefined {
  // datetime attribute on the message element itself.
  const datetime = attributeValue(element.attrs, 'datetime');
  if (datetime !== undefined) {
    const parsed = Date.parse(datetime);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  // Look for a descendant element with a class containing "timestamp".
  const findTimestamp = (nodes: HtmlNode[]): number | undefined => {
    for (const node of nodes) {
      if (isTextNode(node)) {
        continue;
      }
      if (isElementNode(node)) {
        if (isTimestampElement(node)) {
          const text = extractContent(node);
          const parsed = Date.parse(text);
          return Number.isNaN(parsed) ? undefined : parsed;
        }
        const result = findTimestamp(node.childNodes);
        if (result !== undefined) {
          return result;
        }
      }
    }
    return undefined;
  };
  return findTimestamp(element.childNodes);
}

function extractMessageBlocks(nodes: HtmlNode[]): Array<{ inner: string; timestamp?: number }> {
  const blocks: Array<{ inner: string; timestamp?: number }> = [];
  const visit = (nodes: HtmlNode[]) => {
    for (const node of nodes) {
      if (isElementNode(node)) {
        if (isMessageElement(node)) {
          blocks.push({ inner: extractContent(node), timestamp: extractTimestamp(node) });
          // Treat the outermost message element as the message. Do not descend
          // into it, otherwise nested message elements would be emitted again
          // and their text would appear twice.
          continue;
        }
        visit(node.childNodes);
      }
    }
  };
  visit(nodes);
  return blocks;
}

function classTokensFromAttributes(attrs: string): string[] {
  const match = attrs.match(/(?:^|\s)class\s*=\s*(?:"([^"]*)"|'([^']*)')/);
  const value = match?.[1] ?? match?.[2] ?? '';
  return value.split(/\s+/).filter(Boolean);
}

function findUnclosedMessageStartTags(html: string): string[] {
  const startTagRe = /<(\w+)([^>]*)>/g;
  const unclosed: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = startTagRe.exec(html)) !== null) {
    const tagName = match[1];
    const attrs = match[2] ?? '';
    if (!classTokensFromAttributes(attrs).includes('message')) {
      continue;
    }
    if (html.indexOf(`</${tagName}>`, match.index) === -1) {
      unclosed.push(tagName);
    }
  }
  return unclosed;
}

function countTagTokens(text: string): number {
  const matches = text.match(/<[a-zA-Z!/]/g);
  return matches?.length ?? 0;
}

export interface ParseHtmlOptions {
  /**
   * Prefix for the synthetic message and sender ids generated for this
   * source file. Namespacing prevents two HTML files in the same
   * conversation from producing colliding ids, which would otherwise drop
   * messages as duplicates and silently merge unrelated senders.
   */
  idNamespace?: string;
}

export function parseHtmlText(text: string, options: ParseHtmlOptions = {}): Conversation {
  if (text.length > MAX_TEXT_FILE_BYTES) {
    throw new ImportParseError(
      `Invalid HTML export: the file is too large (${text.length} characters > ${MAX_TEXT_FILE_BYTES}).`
    );
  }
  if (countTagTokens(text) > MAX_HTML_TAG_TOKENS) {
    throw new ImportParseError(`Invalid HTML export: too many tags (> ${MAX_HTML_TAG_TOKENS}).`);
  }

  const tree = parseHtmlTree(text);
  const blocks = extractMessageBlocks(tree);
  if (blocks.length === 0) {
    throw new ImportParseError(
      'Unrecognized HTML structure: no elements with a class containing "message" were found.'
    );
  }
  if (blocks.length > MAX_HTML_MESSAGES) {
    throw new ImportParseError(
      `Invalid HTML export: too many message blocks (> ${MAX_HTML_MESSAGES}).`
    );
  }

  const unclosedTags = findUnclosedMessageStartTags(text);
  const importWarnings =
    unclosedTags.length > 0
      ? [
          {
            code: 'UNCLOSED_MESSAGE_BLOCK',
            message: `Unclosed message block(s) with tag <${unclosedTags.join('><')}>: the block is still parsed, but may be incomplete.`,
          },
        ]
      : [];

  const idPrefix = options.idNamespace !== undefined ? `${options.idNamespace}:` : '';

  const messages: Message[] = blocks.map((block, index) => {
    if (block.inner.trim() === '') {
      throw new ImportParseError(
        `Invalid HTML export: message block at position ${index} has no content.`
      );
    }
    if (block.inner.length > MAX_MESSAGE_CHARS) {
      throw new ImportParseError(
        `Invalid HTML export: message block at position ${index} exceeds the ${MAX_MESSAGE_CHARS} character content limit.`
      );
    }
    return {
      id: `${idPrefix}msg-${index + 1}`,
      ...(block.timestamp !== undefined ? { timestamp: block.timestamp } : {}),
      senderId: `${idPrefix}sender-${index + 1}`,
      content: block.inner,
    };
  });

  return {
    id: 'conv-imported',
    messages,
    participants: messages.map((message) => ({ id: message.senderId })),
    attachments: [],
    importWarnings,
  };
}
